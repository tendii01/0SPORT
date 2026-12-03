import { NextResponse } from 'next/server';
import { generateAiCoachReview } from '@/lib/ai/gemini';
import { evaluateDailyDecision } from '@/lib/rules-engine/evaluate';
import type {
  DailyCheckin,
  UserProfile,
  WorkoutIntensity,
  WorkoutLog,
} from '@/types';

export const maxDuration = 30;
// 固定在東京／新加坡／美東節點執行，避開不支援 Gemini API 的香港節點 (hkg1)
export const preferredRegion = ['hnd1', 'sin1', 'iad1'];

interface AiReviewRequestBody {
  profile: UserProfile;
  todayCheckin: DailyCheckin | null;
  recentWorkouts: WorkoutLog[];
  plannedIntensity?: WorkoutIntensity;
  clientToday?: string;
}

export async function POST(request: Request) {
  let body: AiReviewRequestBody;
  try {
    body = (await request.json()) as AiReviewRequestBody;
  } catch {
    return NextResponse.json({ error: '無效的 JSON 請求格式' }, { status: 400 });
  }

  if (!body?.profile || !body.profile.personaId) {
    return NextResponse.json({ error: '缺少使用者檔案資訊' }, { status: 400 });
  }

  // 第一層：永遠先在伺服器端執行確定性安全紅線規則引擎
  const decision = evaluateDailyDecision({
    profile: body.profile,
    todayCheckin: body.todayCheckin ?? null,
    recentWorkouts: Array.isArray(body.recentWorkouts)
      ? body.recentWorkouts
      : [],
    plannedIntensity: body.plannedIntensity,
  });

  // 第二層：將不可妥協的紅線上限注入 Gemini 復盤引擎（無金鑰或異常時自動切換安全規則教練）
  const { review, debugStatus } = await generateAiCoachReview({
    profile: body.profile,
    todayCheckin: body.todayCheckin ?? null,
    recentWorkouts: Array.isArray(body.recentWorkouts)
      ? body.recentWorkouts
      : [],
    decision,
    clientToday: body.clientToday,
  });

  const res = NextResponse.json({ decision, review });
  res.headers.set('X-AI-Status', debugStatus);
  return res;
}
