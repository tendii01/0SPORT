import type { RaceCategory, RaceParseDraft } from '../../types/index.ts';
import {
  getDefaultDistanceForCategory,
  inferCategoryFromDistance,
  isValidRaceCategory,
  sanitizeExternalHttpUrl,
} from './races.ts';

const GEMINI_PARSE_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];

function getGeminiApiKey(): string | null {
  const raw =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_AI_API_KEY?.trim() ||
    '';
  if (!raw || raw.includes('your-gemini-api-key')) return null;
  return raw;
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
}

export interface RaceParseImageInput {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Pure base64 payload (no data: prefix) */
  data: string;
}

/**
 * 偵測目標網頁是否被導向「人機安全驗證」或防爬蟲擋頁（例如伊貝特 sv.e-better.com.tw/verify、Cloudflare Turnstile）
 * 偵測到時絕不將驗證頁文字誤送 AI 或寫入共用賽事資料庫。
 */
export function isHumanVerificationOrBlockedPage(
  html: string,
  finalUrl?: string
): boolean {
  const urlLower = (finalUrl || '').toLowerCase();
  if (
    urlLower.includes('sv.e-better.com.tw/verify') ||
    urlLower.includes('/cdn-cgi/challenge') ||
    urlLower.includes('challenges.cloudflare.com')
  ) {
    return true;
  }

  const headSample = html.slice(0, 12000);
  const lower = headSample.toLowerCase();

  if (
    lower.includes('challenges.cloudflare.com') ||
    lower.includes('cf-turnstile') ||
    lower.includes('cf-chl-bypass') ||
    lower.includes('attention required! | cloudflare') ||
    lower.includes('just a moment...') ||
    lower.includes('verify you are human') ||
    lower.includes('enable javascript and cookies to continue')
  ) {
    return true;
  }

  if (
    headSample.includes('人機驗證') &&
    (headSample.includes('安全驗證') || headSample.includes('為保護您前往'))
  ) {
    return true;
  }

  return false;
}

/**
 * 將賽事官網 HTML 清理為乾淨可讀純文字，保留標題、描述與段落換行
 */
export function extractReadableTextFromHtml(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const metaDescMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  );

  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<(br|p|div|li|tr|h1|h2|h3|h4|h5|section|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  const lines = withoutNoise
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 2);

  const headerParts: string[] = [];
  if (titleMatch?.[1]) {
    headerParts.push(`網頁標題：${titleMatch[1].replace(/\s+/g, ' ').trim()}`);
  }
  if (metaDescMatch?.[1]) {
    headerParts.push(`網頁摘要：${metaDescMatch[1].replace(/\s+/g, ' ').trim()}`);
  }

  const combined = [...headerParts, ...lines].join('\n');
  return combined.slice(0, 16000);
}

/**
 * 規則式保底解析器：當未設定 Gemini 金鑰或 AI 暫時繁忙時，仍能從簡章文字抽出基本欄位
 */
export function parseRaceInfoFallback(
  rawText: string,
  officialUrl?: string
): RaceParseDraft {
  const text = rawText.trim();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. 嘗試抓取西元日期或民國日期
  let raceDate: string | undefined;
  const isoDate = text.match(/(20\d{2})\s*[年/\-.]\s*(\d{1,2})\s*[月/\-.]\s*(\d{1,2})/);
  if (isoDate) {
    const y = Number(isoDate[1]);
    const m = Number(isoDate[2]);
    const d = Number(isoDate[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      raceDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  } else {
    const rocDate = text.match(/民國\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})/);
    if (rocDate) {
      const y = Number(rocDate[1]) + 1911;
      const m = Number(rocDate[2]);
      const d = Number(rocDate[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        raceDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
  }

  // 2. 起跑時間（支援「起跑 06:00」或「06:00 起跑」）
  let startTime: string | undefined;
  const startAfterMatch = text.match(/(?:起跑|鳴槍|出發)[^\n0-9]{0,10}(\d{1,2}:\d{2})/);
  const startBeforeMatch = text.match(/(\d{1,2}:\d{2})\s*(?:起跑|鳴槍|出發)/);
  if (startAfterMatch?.[1]) {
    startTime = `${startAfterMatch[1]} 起跑`;
  } else if (startBeforeMatch?.[1]) {
    startTime = `${startBeforeMatch[1]} 起跑`;
  } else {
    const anyMorningTime = text.match(/\b(0[4-9]:\d{2})\b/);
    if (anyMorningTime?.[1]) {
      startTime = anyMorningTime[1];
    }
  }

  // 3. 距離與組別推測
  let category: RaceCategory = 'half_marathon';
  let distanceKm: number | null = null;
  if (/超馬|超級馬拉松|50\s*[kK]|100\s*[kK]/.test(text)) {
    category = 'ultra_marathon';
    distanceKm = 50;
  } else if (/全馬|全程馬拉松|42\.195|42\s*[kK]/.test(text)) {
    category = 'full_marathon';
    distanceKm = 42.2;
  } else if (/半馬|半程馬拉松|21\.1|21\s*[kK]/.test(text)) {
    category = 'half_marathon';
    distanceKm = 21.1;
  } else if (/越野|山徑|trail/i.test(text)) {
    category = 'trail';
    distanceKm = 20;
  } else if (/10\s*[kK]|10\s*公里/.test(text)) {
    category = '10k';
    distanceKm = 10;
  } else if (/健走/.test(text)) {
    category = 'walk_fun';
    distanceKm = 5;
  } else if (/5\s*[kK]|5\s*公里/.test(text)) {
    category = '5k';
    distanceKm = 5;
  }

  // 4. 賽事名稱（取第一行合理長度文字）
  const titleLine = lines.find(
    (l) =>
      l.length >= 4 &&
      l.length <= 60 &&
      !l.startsWith('http') &&
      !l.startsWith('網頁摘要：')
  );
  const name = titleLine
    ?.replace(/^網頁標題：/, '')
    .split(/[|｜\-–—]/)[0]
    ?.trim()
    .slice(0, 60);

  // 5. 會場與停車關鍵行
  const venueLine = lines.find((l) =>
    /(?:活動會場|起跑地點|集合地點|比賽地點|主會場|地點[:：])/.test(l)
  );
  const parkingLines = lines
    .filter((l) => /(?:停車|接駁|交通|捷運|火車站)/.test(l))
    .slice(0, 4);

  return {
    name: name || undefined,
    raceDate,
    startTime,
    category,
    distanceKm,
    officialUrl: sanitizeExternalHttpUrl(officialUrl) ?? undefined,
    venueName: venueLine
      ?.replace(/^.*?(?:活動會場|起跑地點|集合地點|比賽地點|主會場|地點)[:：\s]*/, '')
      .slice(0, 80),
    parkingInfo: parkingLines.length > 0 ? parkingLines.join('\n').slice(0, 600) : undefined,
  };
}

function sanitizeParsedDraft(
  raw: Record<string, unknown>,
  officialUrl?: string
): RaceParseDraft {
  const cleanStr = (v: unknown, maxLen: number): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    if (!t || t === 'null' || t === '未知' || t === '未提供') return undefined;
    return t.slice(0, maxLen);
  };

  const raceDateRaw = cleanStr(raw.raceDate, 20);
  const raceDate =
    raceDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(raceDateRaw)
      ? raceDateRaw
      : undefined;

  const rawDist =
    raw.distanceKm !== undefined && raw.distanceKm !== null
      ? Number(raw.distanceKm)
      : NaN;
  const distanceKm =
    Number.isFinite(rawDist) && rawDist > 0 && rawDist <= 500
      ? Math.round(rawDist * 100) / 100
      : null;

  const category: RaceCategory = isValidRaceCategory(raw.category)
    ? raw.category
    : distanceKm !== null
    ? inferCategoryFromDistance(distanceKm)
    : 'half_marathon';

  return {
    name: cleanStr(raw.name, 80),
    raceDate,
    startTime: cleanStr(raw.startTime, 60),
    category,
    distanceKm: distanceKm ?? getDefaultDistanceForCategory(category),
    officialUrl:
      sanitizeExternalHttpUrl(raw.officialUrl) ??
      sanitizeExternalHttpUrl(officialUrl) ??
      undefined,
    venueName: cleanStr(raw.venueName, 100),
    venueAddress: cleanStr(raw.venueAddress, 180),
    parkingInfo: cleanStr(raw.parkingInfo, 800),
    logisticsNotes: cleanStr(raw.logisticsNotes, 800),
  };
}

/**
 * 使用 Gemini AI 將各種不同主辦單位的賽事官網／簡章文字／手機截圖，整理成統一標準格式
 */
export async function parseRaceInfoWithGemini(params: {
  rawText: string;
  officialUrl?: string;
  images?: RaceParseImageInput[];
}): Promise<{
  draft: RaceParseDraft;
  source: 'gemini' | 'fallback';
}> {
  const { rawText, officialUrl, images = [] } = params;
  const trimmedText = rawText.trim().slice(0, 16000);
  const fallback = parseRaceInfoFallback(trimmedText, officialUrl);
  const apiKey = getGeminiApiKey();

  if (!apiKey || (trimmedText.length < 10 && images.length === 0)) {
    return { draft: fallback, source: 'fallback' };
  }

  const systemPrompt = [
    '你是台灣路跑與馬拉松賽事資訊整理專家。',
    '請將使用者提供的賽事官網內容、簡章文字或簡章截圖（包含活動主視覺海報與簡章表格文字），整理成乾淨、統一、好讀的繁體中文 JSON 欄位。',
    '只輸出合法 JSON 物件，不要加任何多餘說明。找不到的欄位請填 null，絕不可憑空捏造日期或地點。',
    '欄位規格：',
    '- name: 字串，賽事正式名稱（例如：2027 海風馬拉松、2026 新竹城市馬拉松）',
    '- raceDate: 字串 YYYY-MM-DD（若是民國年請自動加 1911 轉西元年；若圖片海報寫 2027.3/28 請轉為 2027-03-28）',
    '- startTime: 字串，起跑／檢錄時間摘要（例如：06:00 全馬起跑／06:20 半馬起跑）',
    '- category: 下列之一 full_marathon | half_marathon | ultra_marathon | 10k | 5k | trail | walk_fun | other（若有多組別，優先選主要或最長組別，如全馬或半馬）',
    '- distanceKm: 數字（公里，如 42.2、21.1、10）',
    '- venueName: 字串，起跑主會場名稱（例如：永安漁港、新竹市樹林頭公園）',
    '- venueAddress: 字串，會場詳細地址或所在區域（利於 Google Maps 導航）',
    '- parkingInfo: 字串，用簡潔條列整理「週邊停車場、接駁車、交通管制或大眾運輸」資訊',
    '- logisticsNotes: 字串，用簡潔條列整理「主辦單位、聯絡方式、寄物時間、物資報到方式、關門時間、賽前注意事項」',
  ].join('\n');

  const userPrompt = [
    officialUrl ? `賽事網址：${officialUrl}` : '',
    trimmedText
      ? `以下為賽事簡章或網頁原始內容：\n\n${trimmedText}`
      : '請仔細辨識附圖中的賽事主視覺與簡章文字，整理成標準賽事欄位。',
  ]
    .filter(Boolean)
    .join('\n\n');

  const userParts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: userPrompt }];

  for (const img of images.slice(0, 3)) {
    userParts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    });
  }

  for (const model of GEMINI_PARSE_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: userParts }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(22000),
        }
      );

      if (!response.ok) continue;

      const payload = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJson) continue;

      const parsed = JSON.parse(stripJsonFences(rawJson)) as Record<
        string,
        unknown
      >;
      const draft = sanitizeParsedDraft(parsed, officialUrl);
      return {
        draft: {
          ...fallback,
          ...Object.fromEntries(
            Object.entries(draft).filter(([, v]) => v !== undefined && v !== null)
          ),
        },
        source: 'gemini',
      };
    } catch {
      continue;
    }
  }

  return { draft: fallback, source: 'fallback' };
}
