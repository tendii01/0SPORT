import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { generateAiCoachReview } from '@/lib/ai/gemini';
import { GUEST_SESSION_COOKIE, isGuestModeEnabled } from '@/lib/mock-auth';
import { evaluateDailyDecision } from '@/lib/rules-engine/evaluate';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  getClientIp,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type {
  DailyCheckin,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

export const maxDuration = 30;
// 固定在東京／新加坡／美東節點執行，避開不支援 Gemini API 的香港節點 (hkg1)
export const preferredRegion = ['hnd1', 'sin1', 'iad1'];

const AI_REVIEW_MAX_BYTES = 64 * 1024; // 64 KB 上限，防惡意塞爆 Token
const AI_BURST_LIMIT = 3; // 每分鐘最多 3 次
const AI_BURST_WINDOW_MS = 60_000;
const AI_HOURLY_LIMIT = 15; // 每小時最多 15 次
const AI_HOURLY_WINDOW_MS = 60 * 60_000;

interface AiReviewRequestBody {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity?: WorkoutIntensity;
  clientToday?: string;
}

export async function POST(request: Request) {
  // 1. 同源防護（阻擋外部網站跨站呼叫）
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json(
      { error: '不允許跨站請求' },
      { status: 403 }
    );
  }

  // 2. 強制驗證登入身分（防未登入者盜刷 Gemini API 額度）
  let actorId = `ip:${getClientIp(request)}`;

  if (isServerSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      actorId = `user:${user.id}`;
    } else {
      const cookieStore = await cookies();
      const allowGuest =
        isGuestModeEnabled() &&
        cookieStore.get(GUEST_SESSION_COOKIE)?.value === '1';

      if (!allowGuest) {
        return NextResponse.json(
          { error: '請先登入帳號後再使用 AI 專屬教練復盤' },
          { status: 401 }
        );
      }
      actorId = `guest:${getClientIp(request)}`;
    }
  }

  // 3. 雙層頻率限流（每分鐘突發上限 ＋ 每小時總量上限）
  const burst = checkRateLimit(
    `ai_burst:${actorId}`,
    AI_BURST_LIMIT,
    AI_BURST_WINDOW_MS
  );
  if (!burst.allowed) {
    return NextResponse.json(
      {
        error: `AI 復盤請求過於頻繁，請稍候 ${burst.retryAfterSec} 秒後再試`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(burst.retryAfterSec) },
      }
    );
  }

  const hourly = checkRateLimit(
    `ai_hourly:${actorId}`,
    AI_HOURLY_LIMIT,
    AI_HOURLY_WINDOW_MS
  );
  if (!hourly.allowed) {
    return NextResponse.json(
      {
        error: '本小時 AI 復盤次數已達保護上限，請稍後再試（避免異常消耗額度）',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(hourly.retryAfterSec) },
      }
    );
  }

  // 4. 限制請求大小並安全解析 JSON
  const parsedBody = await parseJsonWithLimit<AiReviewRequestBody>(
    request,
    AI_REVIEW_MAX_BYTES
  );
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.error },
      { status: parsedBody.status }
    );
  }

  const body = parsedBody.data;
  if (!body?.profile || !body.profile.personaId) {
    return NextResponse.json({ error: '缺少使用者檔案資訊' }, { status: 400 });
  }

  // 5. 截斷過長文字與紀錄筆數，防止 Token 注入膨脹
  const safeCheckin: DailyCheckin | null = body.todayCheckin
    ? {
        ...body.todayCheckin,
        readinessNote: clampString(body.todayCheckin.readinessNote, 300) ?? undefined,
      }
    : null;

  const safeWorkouts: WorkoutLog[] = Array.isArray(body.recentWorkouts)
    ? body.recentWorkouts.slice(0, 30).map((w) => ({
        ...w,
        notes: clampString(w.notes, 300) ?? undefined,
      }))
    : [];

  // 第一層：永遠先在伺服器端執行確定性安全紅線規則引擎
  const decision = evaluateDailyDecision({
    profile: body.profile,
    todayCheckin: safeCheckin,
    recentWorkouts: safeWorkouts,
    plannedIntensity: body.plannedIntensity,
  });

  // 第二層：將不可妥協的紅線上限注入 Gemini 復盤引擎（無金鑰或異常時自動切換安全規則教練）
  const { review, debugStatus } = await generateAiCoachReview({
    profile: body.profile,
    todayCheckin: safeCheckin,
    recentWorkouts: safeWorkouts,
    decision,
    clientToday: body.clientToday,
  });

  const res = NextResponse.json({ decision, review });
  res.headers.set('X-AI-Status', debugStatus);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
