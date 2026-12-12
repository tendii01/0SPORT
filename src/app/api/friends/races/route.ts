import { NextResponse } from 'next/server';
import { parseExternalAlbums } from '@/lib/races/albums';
import { checkRateLimit } from '@/lib/security/guard';
import { isValidUuid } from '@/lib/social/friends';
import {
  createSignedDriveProxyUrl,
  isGoogleDriveMediaPath,
} from '@/lib/storage/google-drive';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type {
  FriendSharedCompletedRace,
  RaceCategory,
  RaceMediaItem,
} from '@/types';

const RACE_MEDIA_BUCKET = 'race-media';
const SIGNED_URL_TTL_SECONDS = 3600;

interface SharedRaceRpcRow {
  id: string;
  name: string;
  raceDate: string;
  category: RaceCategory;
  distanceKm?: number | string | null;
  finishTimeSeconds?: number | null;
  rankNote?: string | null;
  reflectionNote?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  externalAlbumUrl?: string | null;
  certificatePath?: string | null;
  photoPaths?: unknown;
}

export async function GET(request: Request) {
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

  const rate = checkRateLimit(`friends:races:${user.id}`, 40, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: '查詢過於頻繁，請稍候再試' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const friendId = searchParams.get('friendId');
  if (!isValidUuid(friendId) || friendId === user.id) {
    return NextResponse.json({ error: '無效的夥伴編號' }, { status: 400 });
  }

  const { data, error } = await supabase.rpc(
    'get_friend_shared_completed_races',
    { p_friend_id: friendId }
  );

  if (error) {
    if (error.code === '42883' || error.code === 'PGRST202') {
      return NextResponse.json({
        ok: true,
        allowed: false,
        schemaReady: false,
        races: [],
      });
    }
    return NextResponse.json(
      { error: '讀取夥伴公開賽事失敗，請稍後再試' },
      { status: 500 }
    );
  }

  const rpcResult = (data ?? {}) as {
    ok?: boolean;
    allowed?: boolean;
    races?: SharedRaceRpcRow[];
  };

  if (!rpcResult.ok) {
    return NextResponse.json({ error: '尚未成為運動夥伴' }, { status: 403 });
  }

  if (!rpcResult.allowed || !Array.isArray(rpcResult.races)) {
    return NextResponse.json({
      ok: true,
      allowed: false,
      schemaReady: true,
      races: [],
    });
  }

  // 批次簽發雙重授權後的成績證明與精彩照片短期網址（受 Storage RLS 嚴格保護）
  const allPaths = new Set<string>();
  for (const r of rpcResult.races) {
    if (typeof r.certificatePath === 'string' && r.certificatePath.trim()) {
      allPaths.add(r.certificatePath.trim());
    }
    if (Array.isArray(r.photoPaths)) {
      for (const p of r.photoPaths) {
        if (typeof p === 'string' && p.trim()) {
          allPaths.add(p.trim());
        }
      }
    }
  }

  const signedMap = new Map<string, string>();
  const supabasePaths: string[] = [];
  for (const p of allPaths) {
    if (isGoogleDriveMediaPath(p)) {
      const proxyUrl = createSignedDriveProxyUrl({
        path: p,
        viewerId: user.id,
        ttlSeconds: SIGNED_URL_TTL_SECONDS,
      });
      if (proxyUrl) signedMap.set(p, proxyUrl);
    } else {
      supabasePaths.push(p);
    }
  }
  if (supabasePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from(RACE_MEDIA_BUCKET)
      .createSignedUrls(supabasePaths, SIGNED_URL_TTL_SECONDS);

    if (Array.isArray(signedList)) {
      for (const item of signedList) {
        if (item.path && item.signedUrl) {
          signedMap.set(item.path, item.signedUrl);
        }
      }
    }
  }

  const races: FriendSharedCompletedRace[] = rpcResult.races.map((r) => {
    const rawPhotoPaths = Array.isArray(r.photoPaths)
      ? r.photoPaths.filter((p): p is string => typeof p === 'string')
      : [];

    const photoUrls: RaceMediaItem[] = rawPhotoPaths
      .map((path) => ({
        path,
        signedUrl: signedMap.get(path) ?? '',
      }))
      .filter((item) => Boolean(item.signedUrl));

    return {
      id: r.id,
      name: r.name,
      raceDate: r.raceDate,
      category: r.category,
      distanceKm:
        r.distanceKm !== null && r.distanceKm !== undefined
          ? Number(r.distanceKm)
          : null,
      finishTimeSeconds: r.finishTimeSeconds ?? null,
      rankNote: r.rankNote ?? null,
      reflectionNote: r.reflectionNote ?? null,
      venueName: r.venueName ?? null,
      venueAddress: r.venueAddress ?? null,
      externalAlbums: parseExternalAlbums(r.externalAlbumUrl),
      certificateUrl: r.certificatePath
        ? signedMap.get(r.certificatePath) ?? null
        : null,
      photoUrls,
    };
  });

  return NextResponse.json({
    ok: true,
    allowed: true,
    schemaReady: true,
    races,
  });
}
