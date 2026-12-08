import { NextResponse } from 'next/server';
import { checkRateLimit, clampString } from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { RaceCatalogEntry, RaceCategory } from '@/types';

interface RaceCatalogRow {
  id: string;
  official_url: string | null;
  name: string;
  race_date: string | null;
  start_time: string | null;
  category: RaceCategory;
  distance_km: number | string | null;
  venue_name: string | null;
  venue_address: string | null;
  parking_info: string | null;
  logistics_notes: string | null;
  source: 'ai_parse' | 'user_verified';
  usage_count: number;
  updated_at: string;
}

function mapCatalogRow(row: RaceCatalogRow): RaceCatalogEntry {
  return {
    id: row.id,
    officialUrl: row.official_url,
    name: row.name,
    raceDate: row.race_date,
    startTime: row.start_time,
    category: row.category,
    distanceKm:
      row.distance_km !== null && row.distance_km !== undefined
        ? Number(row.distance_km)
        : null,
    venueName: row.venue_name,
    venueAddress: row.venue_address,
    parkingInfo: row.parking_info,
    logisticsNotes: row.logistics_notes,
    source: row.source,
    usageCount: row.usage_count ?? 1,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: Request) {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json({ entries: [], schemaReady: false });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: '請先登入帳號' }, { status: 401 });
  }

  const rate = checkRateLimit(`races:catalog:${user.id}`, 60, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '搜尋過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery = clampString(searchParams.get('q'), 60);

  let query = supabase
    .from('race_catalog')
    .select(
      'id, official_url, name, race_date, start_time, category, distance_km, venue_name, venue_address, parking_info, logistics_notes, source, usage_count, updated_at'
    )
    .order('usage_count', { ascending: false })
    .order('race_date', { ascending: false })
    .limit(12);

  if (rawQuery) {
    // 過濾 PostgREST 特殊符號，避免查詢語法錯誤
    const safeLike = rawQuery.replace(/[,%()]/g, '').trim();
    if (safeLike) {
      query = query.or(
        `name.ilike.%${safeLike}%,venue_name.ilike.%${safeLike}%,venue_address.ilike.%${safeLike}%`
      );
    }
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === '42P01') {
      return NextResponse.json({ entries: [], schemaReady: false });
    }
    return NextResponse.json(
      { error: '查詢共用賽事資料庫失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const entries = ((data ?? []) as RaceCatalogRow[]).map(mapCatalogRow);
  return NextResponse.json({ entries, schemaReady: true });
}
