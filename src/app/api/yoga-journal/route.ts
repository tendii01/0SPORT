import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import { isValidUuid } from '@/lib/social/friends';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import {
  isValidYogaStyle,
  isValidYogaTimeSlot,
  sanitizeStringTagList,
  sanitizeYogaMediaItems,
} from '@/lib/yoga/journal';
import type {
  YogaJournalEntry,
  YogaJournalStyle,
  YogaPrivateMediaItem,
  YogaTimeSlot,
} from '@/types';

const MAX_BODY_BYTES = 32 * 1024;

interface YogaJournalDbRow {
  id: string;
  user_id: string;
  practice_date: string;
  time_slot: string | null;
  duration_minutes: number;
  style: string;
  title: string;
  location_or_teacher: string | null;
  focus_areas: unknown;
  key_poses: string | null;
  props_used: unknown;
  mood_before: string | null;
  mood_after: string | null;
  body_awareness: string | null;
  notes: string | null;
  media_items: unknown;
  created_at: string;
  updated_at: string;
}

interface YogaJournalBody {
  id?: string;
  practiceDate?: string;
  timeSlot?: string | null;
  durationMinutes?: number | string;
  style?: string;
  title?: string;
  locationOrTeacher?: string | null;
  focusAreas?: unknown;
  keyPoses?: string | null;
  propsUsed?: unknown;
  moodBefore?: string | null;
  moodAfter?: string | null;
  bodyAwareness?: string | null;
  notes?: string | null;
  mediaItems?: YogaPrivateMediaItem[];
}

function mapRowToEntry(row: YogaJournalDbRow): YogaJournalEntry {
  const style: YogaJournalStyle = isValidYogaStyle(row.style)
    ? row.style
    : 'vinyasa';
  const timeSlot: YogaTimeSlot | null = isValidYogaTimeSlot(row.time_slot)
    ? row.time_slot
    : null;

  return {
    id: row.id,
    userId: row.user_id,
    practiceDate: String(row.practice_date).slice(0, 10),
    timeSlot,
    durationMinutes: Number(row.duration_minutes) || 30,
    style,
    title: row.title,
    locationOrTeacher: row.location_or_teacher,
    focusAreas: sanitizeStringTagList(row.focus_areas, 10, 24),
    keyPoses: row.key_poses,
    propsUsed: sanitizeStringTagList(row.props_used, 10, 24),
    moodBefore: row.mood_before,
    moodAfter: row.mood_after,
    bodyAwareness: row.body_awareness,
    notes: row.notes,
    mediaItems: sanitizeYogaMediaItems(row.media_items),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  const googleClientId =
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ||
    null;

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({
      entries: [],
      schemaReady: false,
      googleClientId,
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`yoga:journal:get:${user.id}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '查詢過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { data: rows, error } = await supabase
    .from('yoga_journal_entries')
    .select('*')
    .eq('user_id', user.id)
    .order('practice_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    if (error.code === '42P01') {
      return NextResponse.json({
        entries: [],
        schemaReady: false,
        googleClientId,
      });
    }
    return NextResponse.json(
      { error: '讀取瑜珈私密日記失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const entries = ((rows ?? []) as YogaJournalDbRow[]).map(mapRowToEntry);

  return NextResponse.json({
    entries,
    schemaReady: true,
    googleClientId,
    userEmail: user.email ?? null,
  });
}

export async function POST(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`yoga:journal:save:${user.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '儲存過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<YogaJournalBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const body = parsed.data;
  const title = clampString(body.title, 100);
  if (!title) {
    return NextResponse.json(
      { error: '請輸入本次練習主題或課程名稱' },
      { status: 400 }
    );
  }

  const practiceDate =
    typeof body.practiceDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.practiceDate.trim())
      ? body.practiceDate.trim()
      : null;
  if (!practiceDate) {
    return NextResponse.json({ error: '請選擇有效的練習日期' }, { status: 400 });
  }

  const rawDur = Number(body.durationMinutes);
  const durationMinutes =
    Number.isFinite(rawDur) && rawDur >= 1 && rawDur <= 600
      ? Math.round(rawDur)
      : 30;

  const style: YogaJournalStyle = isValidYogaStyle(body.style)
    ? body.style
    : 'vinyasa';
  const timeSlot: YogaTimeSlot | null = isValidYogaTimeSlot(body.timeSlot)
    ? body.timeSlot
    : null;

  const dbPayload = {
    user_id: user.id,
    practice_date: practiceDate,
    time_slot: timeSlot,
    duration_minutes: durationMinutes,
    style,
    title,
    location_or_teacher: clampString(body.locationOrTeacher, 80),
    focus_areas: sanitizeStringTagList(body.focusAreas, 10, 24),
    key_poses: clampString(body.keyPoses, 300),
    props_used: sanitizeStringTagList(body.propsUsed, 10, 24),
    mood_before: clampString(body.moodBefore, 40),
    mood_after: clampString(body.moodAfter, 40),
    body_awareness: clampString(body.bodyAwareness, 400),
    notes: clampString(body.notes, 2000),
    media_items: sanitizeYogaMediaItems(body.mediaItems),
    updated_at: new Date().toISOString(),
  };

  let savedRow: YogaJournalDbRow | null = null;
  if (body.id && isValidUuid(body.id)) {
    const { data, error } = await supabase
      .from('yoga_journal_entries')
      .update(dbPayload)
      .eq('id', body.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '42P01') {
        return NextResponse.json(
          { error: '瑜珈私密日記資料表尚未建立，請先執行資料庫升級腳本' },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: '更新練習紀錄失敗，請稍後再試' },
        { status: 500 }
      );
    }
    savedRow = data as YogaJournalDbRow;
  } else {
    const { data, error } = await supabase
      .from('yoga_journal_entries')
      .insert(dbPayload)
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '42P01') {
        return NextResponse.json(
          { error: '瑜珈私密日記資料表尚未建立，請先執行資料庫升級腳本' },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: '新增練習紀錄失敗，請稍後再試' },
        { status: 500 }
      );
    }
    savedRow = data as YogaJournalDbRow;
  }

  return NextResponse.json({
    ok: true,
    entry: mapRowToEntry(savedRow),
  });
}

export async function DELETE(request: Request) {
  const originCheck = checkSameOrigin(request);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: '尚未設定帳號與資料同步環境' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`yoga:journal:delete:${user.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '操作過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: '無效的日記編號' }, { status: 400 });
  }

  const { error } = await supabase
    .from('yoga_journal_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json(
      { error: '刪除練習紀錄失敗，請稍後再試' },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
