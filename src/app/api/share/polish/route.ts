import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  parseJsonWithLimit,
} from '@/lib/security/guard';
import {
  downloadGoogleDriveFile,
  isGoogleDriveMediaPath,
  parseGoogleDriveMediaPath,
  sanitizeOwnedRaceMediaPath,
} from '@/lib/storage/google-drive';
import {
  createServerSupabaseClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';
import type { SharePlatform, ShareTone } from '@/lib/share/social-card';

export const maxDuration = 30;
export const preferredRegion = ['hnd1', 'sin1', 'iad1'];

const RACE_MEDIA_BUCKET = 'race-media';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_ANALYZE_PHOTOS = 4;
const MAX_SINGLE_PHOTO_BYTES = 3 * 1024 * 1024;

const GEMINI_VISION_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
];

interface PolishPostBody {
  draftText?: string;
  platform?: SharePlatform;
  tone?: ShareTone;
  photoPaths?: unknown;
  workoutSummary?: string;
}

function getGeminiApiKey(): string | null {
  const raw =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_AI_API_KEY?.trim() ||
    '';
  if (!raw || raw.includes('your-gemini-api-key')) return null;
  return raw;
}

async function fetchOwnedPhotoAsBase64(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  path: string
): Promise<{ mimeType: string; data: string } | null> {
  try {
    if (isGoogleDriveMediaPath(path)) {
      const parsed = parseGoogleDriveMediaPath(path);
      if (!parsed) return null;
      const fileRes = await downloadGoogleDriveFile(parsed.fileId);
      if (
        !fileRes.ok ||
        !fileRes.buffer ||
        fileRes.buffer.byteLength === 0 ||
        fileRes.buffer.byteLength > MAX_SINGLE_PHOTO_BYTES
      ) {
        return null;
      }
      return {
        mimeType: fileRes.contentType.startsWith('image/')
          ? fileRes.contentType
          : 'image/jpeg',
        data: Buffer.from(fileRes.buffer).toString('base64'),
      };
    }

    const { data, error } = await supabase.storage
      .from(RACE_MEDIA_BUCKET)
      .download(path);
    if (error || !data || data.size === 0 || data.size > MAX_SINGLE_PHOTO_BYTES) {
      return null;
    }
    const buf = Buffer.from(await data.arrayBuffer());
    const mimeType =
      data.type && data.type.startsWith('image/') ? data.type : 'image/jpeg';
    return {
      mimeType,
      data: buf.toString('base64'),
    };
  } catch {
    return null;
  }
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

  const burst = checkRateLimit(`share:polish:burst:${user.id}`, 8, 60_000);
  if (!burst.allowed) {
    return NextResponse.json(
      { error: `AI 潤飾請求過於頻繁，請 ${burst.retryAfterSec} 秒後再試` },
      { status: 429, headers: { 'Retry-After': String(burst.retryAfterSec) } }
    );
  }

  const hourly = checkRateLimit(
    `share:polish:hourly:${user.id}`,
    35,
    60 * 60_000
  );
  if (!hourly.allowed) {
    return NextResponse.json(
      { error: '本小時 AI 文案潤飾次數已達保護上限，請稍後再試' },
      { status: 429, headers: { 'Retry-After': String(hourly.retryAfterSec) } }
    );
  }

  const parsed = await parseJsonWithLimit<PolishPostBody>(
    request,
    MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const draftText = clampString(parsed.data.draftText, 2400);
  if (!draftText) {
    return NextResponse.json({ error: '缺少原始貼文草稿' }, { status: 400 });
  }

  const platform: SharePlatform =
    parsed.data.platform === 'facebook' ? 'facebook' : 'threads';
  const tone: ShareTone =
    parsed.data.tone === 'casual' || parsed.data.tone === 'data_log'
      ? parsed.data.tone
      : 'encouraging';
  const workoutSummary = clampString(parsed.data.workoutSummary, 400);

  // 嚴格驗證所有 photoPaths 皆屬於目前登入使用者本人（最多分析前 4 張照片）
  const ownedPhotoPaths = Array.isArray(parsed.data.photoPaths)
    ? parsed.data.photoPaths
        .map((p) => sanitizeOwnedRaceMediaPath(p, user.id))
        .filter((p): p is string => Boolean(p))
        .slice(0, MAX_ANALYZE_PHOTOS)
    : [];

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: '尚未設定 AI 服務金鑰，暫時無法自動潤飾文案' },
      { status: 503 }
    );
  }

  // 並行讀取今日運動照片（從 Google Drive 或 Supabase Storage）
  const imageResults = await Promise.all(
    ownedPhotoPaths.map((p) => fetchOwnedPhotoAsBase64(supabase, p))
  );
  const validImages = imageResults.filter(
    (img): img is { mimeType: string; data: string } => Boolean(img)
  );

  const platformGuide =
    platform === 'threads'
      ? 'Threads 風格：節奏輕快、口語親切、適度換行與少量 Emoji，總字數約 120～240 字，結尾附 2～3 個簡潔 Hashtag。'
      : 'Facebook 風格：溫暖有故事感、段落分明適合親友閱讀按讚留言，總字數約 180～340 字，結尾附 3～4 個 Hashtag。';

  const toneGuide =
    tone === 'encouraging'
      ? '語氣：溫暖真誠、鼓勵身邊親友一起無痛動起來。'
      : tone === 'casual'
      ? '語氣：輕鬆幽默日常分享，像跟好朋友聊天一樣自然不造作。'
      : '語氣：俐落有條理的運動數據戰報風格，同時保留照片裡的人味與畫面感。';

  const systemPrompt = [
    '你是台灣最懂運動生活與社群互動的文案潤飾助手。',
    '請根據使用者的「原始運動貼文草稿」與「今天實際拍攝的運動照片」，幫使用者潤飾出一篇自然、有畫面感、讀起來像真人分享的繁體中文（台灣慣用語）社群貼文。',
    platformGuide,
    toneGuide,
    '嚴格規則：',
    '1. 務必保留原草稿中所有的真實運動數據（距離、時間、步數、配速、心率等），絕不可竄改或憑空捏造數字。',
    '2. 若原草稿裡包含邀請連結（例如 https://sports.wsm.com.tw/invite/...），務必原封不動保留在貼文結尾，不要改動網址。',
    '3. 若有附上今日照片，請自然融入 1～2 個照片中真實看得到的場景細節（例如天氣光線、河濱或公園風景、笑容、裝備、補給餐點、伸展墊等），讓貼文更有溫度與臨場感，但不要像機器人在逐項盤點圖片。',
    '4. 只輸出潤飾後的最終貼文純文字（不要加 Markdown 標題、不要加「以下是潤飾後的貼文：」等開場白）。',
  ].join('\n');

  const userPrompt = [
    workoutSummary ? `【今日運動摘要】\n${workoutSummary}` : '',
    `【原始貼文草稿】\n${draftText}`,
    validImages.length > 0
      ? `【今日運動照片】共附上 ${validImages.length} 張今日拍攝照片，請觀察照片中的畫面氛圍與細節並自然融入潤飾！`
      : '（本次無附照片，請直接依原始草稿進行生動自然的潤飾）',
  ]
    .filter(Boolean)
    .join('\n\n');

  const userParts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: userPrompt }];

  for (const img of validImages) {
    userParts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.data,
      },
    });
  }

  for (const model of GEMINI_VISION_MODELS) {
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
              temperature: 0.7,
            },
          }),
          signal: AbortSignal.timeout(22_000),
        }
      );

      if (!response.ok) continue;

      const payload = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const polishedText = payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();

      if (!polishedText) continue;

      return NextResponse.json({
        ok: true,
        polishedText: polishedText.slice(0, 2600),
        analyzedPhotoCount: validImages.length,
      });
    } catch {
      continue;
    }
  }

  return NextResponse.json(
    { error: 'AI 服務暫時繁忙，請稍後再試一次（原草稿已保留）' },
    { status: 502 }
  );
}
