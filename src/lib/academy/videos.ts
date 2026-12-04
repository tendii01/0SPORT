import type {
  AcademyVideoItem,
  PersonaId,
  UserAcademyVideoPrefs,
  UserProfile,
} from '../../types/index.ts';

export const ACADEMY_VIDEOS_KEY = 'academy_video_prefs';

const VALID_PERSONA_IDS = new Set<PersonaId>([
  'wellness_starter',
  'brisk_walking',
  'slow_jogging',
  'beginner_returner',
  'advanced_runner',
  'yoga_mindful',
]);

export const DEFAULT_USER_ACADEMY_VIDEO_PREFS: UserAcademyVideoPrefs = {
  customByPersona: {},
  hiddenDefaultIdsByPersona: {},
};

/**
 * 從任意 YouTube 網址或 11 碼影片 ID 解析出標準 YouTube Video ID
 * 支援：youtube.com/watch?v=...、youtu.be/...、youtube.com/shorts/...、youtube.com/embed/...、純 11 碼 ID
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return vParam;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live')
      ) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function getYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

export function getYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
    videoId
  )}?autoplay=1&rel=0`;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

export function sanitizeUserAcademyVideoPrefs(
  input: Partial<UserAcademyVideoPrefs> | null | undefined
): UserAcademyVideoPrefs {
  if (!input || typeof input !== 'object') {
    return { customByPersona: {}, hiddenDefaultIdsByPersona: {} };
  }

  const customByPersona: Partial<Record<PersonaId, AcademyVideoItem[]>> = {};
  if (input.customByPersona && typeof input.customByPersona === 'object') {
    for (const [key, list] of Object.entries(input.customByPersona)) {
      const pid = key as PersonaId;
      if (!VALID_PERSONA_IDS.has(pid) || !Array.isArray(list)) continue;

      const cleaned: AcademyVideoItem[] = [];
      for (const item of list.slice(0, 20)) {
        if (!item || typeof item !== 'object') continue;
        const vid = extractYouTubeVideoId(String(item.youtubeId ?? ''));
        if (!vid) continue;
        cleaned.push({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim().slice(0, 60)
              : `custom_${vid}_${cleaned.length}`,
          youtubeId: vid,
          title:
            typeof item.title === 'string' && item.title.trim()
              ? item.title.trim().slice(0, 80)
              : '我的收藏教學影片',
          channel:
            typeof item.channel === 'string' && item.channel.trim()
              ? item.channel.trim().slice(0, 40)
              : '自訂 YouTube 影片',
          durationLabel:
            typeof item.durationLabel === 'string' && item.durationLabel.trim()
              ? item.durationLabel.trim().slice(0, 20)
              : undefined,
          description:
            typeof item.description === 'string' && item.description.trim()
              ? item.description.trim().slice(0, 140)
              : undefined,
          isCustom: true,
        });
      }
      if (cleaned.length > 0) {
        customByPersona[pid] = cleaned;
      }
    }
  }

  const hiddenDefaultIdsByPersona: Partial<Record<PersonaId, string[]>> = {};
  if (
    input.hiddenDefaultIdsByPersona &&
    typeof input.hiddenDefaultIdsByPersona === 'object'
  ) {
    for (const [key, list] of Object.entries(input.hiddenDefaultIdsByPersona)) {
      const pid = key as PersonaId;
      if (!VALID_PERSONA_IDS.has(pid) || !Array.isArray(list)) continue;
      const cleanedIds = Array.from(
        new Set(
          list
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim().slice(0, 60))
        )
      );
      if (cleanedIds.length > 0) {
        hiddenDefaultIdsByPersona[pid] = cleanedIds;
      }
    }
  }

  return { customByPersona, hiddenDefaultIdsByPersona };
}

export function readUserAcademyVideoPrefs(
  profile: UserProfile
): UserAcademyVideoPrefs {
  const raw = profile.onboardingAnswers?.[ACADEMY_VIDEOS_KEY];
  if (!raw) {
    return { customByPersona: {}, hiddenDefaultIdsByPersona: {} };
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Partial<UserAcademyVideoPrefs>;
      return sanitizeUserAcademyVideoPrefs(parsed);
    } catch {
      return { customByPersona: {}, hiddenDefaultIdsByPersona: {} };
    }
  }

  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return sanitizeUserAcademyVideoPrefs(
      raw as unknown as Partial<UserAcademyVideoPrefs>
    );
  }

  return { customByPersona: {}, hiddenDefaultIdsByPersona: {} };
}

export function serializeUserAcademyVideoPrefs(
  prefs: UserAcademyVideoPrefs
): string {
  return JSON.stringify(sanitizeUserAcademyVideoPrefs(prefs));
}

export function getVisibleVideosForPersona(
  personaId: PersonaId,
  defaultVideos: AcademyVideoItem[],
  prefs: UserAcademyVideoPrefs
): {
  videos: AcademyVideoItem[];
  hiddenDefaultCount: number;
} {
  const hiddenSet = new Set(prefs.hiddenDefaultIdsByPersona[personaId] ?? []);
  const visibleDefaults = defaultVideos.filter((v) => !hiddenSet.has(v.id));
  const customVideos = prefs.customByPersona[personaId] ?? [];
  return {
    videos: [...visibleDefaults, ...customVideos],
    hiddenDefaultCount: defaultVideos.length - visibleDefaults.length,
  };
}
