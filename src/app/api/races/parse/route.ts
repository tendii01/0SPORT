import { NextResponse } from 'next/server';
import {
  extractReadableTextFromHtml,
  parseRaceInfoWithGemini,
} from '@/lib/races/parser';
import { isSafePublicFetchUrl } from '@/lib/races/races';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

export const maxDuration = 30;
export const preferredRegion = ['hnd1', 'sin1', 'iad1'];

const MAX_BODY_BYTES = 64 * 1024;
const MAX_FETCH_HTML_BYTES = 500 * 1024;

interface ParseRaceBody {
  url?: string;
  rawText?: string;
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
    return NextResponse.json(
      { error: '請先登入帳號後再使用 AI 智慧整理賽事資訊' },
      { status: 401 }
    );
  }

  const burst = checkRateLimit(`races:parse:burst:${user.id}`, 6, 60_000);
  if (!burst.allowed) {
    return NextResponse.json(
      { error: `AI 整理請求過於頻繁，請 ${burst.retryAfterSec} 秒後再試` },
      { status: 429, headers: { 'Retry-After': String(burst.retryAfterSec) } }
    );
  }

  const hourly = checkRateLimit(
    `races:parse:hourly:${user.id}`,
    25,
    60 * 60_000
  );
  if (!hourly.allowed) {
    return NextResponse.json(
      { error: '本小時 AI 賽事整理次數已達保護上限，請稍後再試' },
      { status: 429, headers: { 'Retry-After': String(hourly.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<ParseRaceBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const rawUrl = clampString(parsed.data.url, 600);
  const pastedText = clampString(parsed.data.rawText, 24000);

  if (!rawUrl && !pastedText) {
    return NextResponse.json(
      { error: '請貼上賽事官網網址，或直接貼上簡章重點文字' },
      { status: 400 }
    );
  }

  let safeUrl: string | undefined;
  let fetchedText = '';
  let fetchWarning: string | undefined;

  if (rawUrl) {
    const urlCheck = isSafePublicFetchUrl(rawUrl);
    if (!urlCheck.ok || !urlCheck.url) {
      return NextResponse.json(
        { error: urlCheck.reason || '網址格式不正確' },
        { status: 400 }
      );
    }
    safeUrl = urlCheck.url;

    try {
      const res = await fetch(safeUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; RunSenseRaceHelper/1.0; +https://sports.wsm.com.tw)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.5',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (
          contentType.includes('text/') ||
          contentType.includes('html') ||
          contentType.includes('xml') ||
          contentType.includes('json')
        ) {
          // 僅讀取前 500 KB，避免巨型頁面耗盡記憶體
          const reader = res.body?.getReader();
          const chunks: Uint8Array[] = [];
          let totalBytes = 0;
          if (reader) {
            while (totalBytes < MAX_FETCH_HTML_BYTES) {
              const { done, value } = await reader.read();
              if (done || !value) break;
              chunks.push(value);
              totalBytes += value.byteLength;
            }
            try {
              await reader.cancel();
            } catch {
              // ignore cancel error
            }
          }
          const combined = new Uint8Array(totalBytes);
          let offset = 0;
          for (const chunk of chunks) {
            combined.set(chunk, offset);
            offset += chunk.byteLength;
          }
          const html = new TextDecoder('utf-8', { fatal: false }).decode(
            combined
          );
          fetchedText = extractReadableTextFromHtml(html);
        } else {
          fetchWarning =
            '此網址為檔案或圖片格式，建議直接複製簡章文字貼到下方讓 AI 整理。';
        }
      } else {
        fetchWarning =
          '該賽事官網有防爬蟲或需動態載入，建議直接全選複製網頁簡章文字貼在下方欄位！';
      }
    } catch {
      fetchWarning =
        '暫時無法直接讀取該官網內容，建議把簡章文字複製貼在下方欄位，AI 立刻為您整理！';
    }
  }

  const combinedText = [
    pastedText ? `【使用者貼上的簡章文字】\n${pastedText}` : '',
    fetchedText ? `【賽事官網擷取內容】\n${fetchedText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (combinedText.trim().length < 15) {
    return NextResponse.json(
      {
        error:
          fetchWarning ||
          '無法從此網址擷取足夠文字（可能是純圖片或動態網頁），請直接複製官網簡章文字貼到下方讓 AI 整理！',
      },
      { status: 422 }
    );
  }

  const { draft, source } = await parseRaceInfoWithGemini({
    rawText: combinedText,
    officialUrl: safeUrl,
  });

  return NextResponse.json({
    ok: true,
    source,
    draft,
    warning: pastedText ? undefined : fetchWarning,
  });
}
