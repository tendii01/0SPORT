import type {
  FriendUpcomingRace,
  RaceCategory,
  RaceEvent,
} from '../../types/index.ts';
import {
  buildGoogleMapsParkingUrl,
  buildGoogleMapsVenueUrl,
  getRaceCategoryShortLabel,
  isValidRaceCategory,
} from './races.ts';

export type CalendarShareableRace = Pick<
  RaceEvent | FriendUpcomingRace,
  | 'id'
  | 'name'
  | 'raceDate'
  | 'startTime'
  | 'category'
  | 'distanceKm'
  | 'officialUrl'
  | 'venueName'
  | 'venueAddress'
  | 'parkingInfo'
  | 'logisticsNotes'
>;

const TAIPEI_OFFSET_MINUTES = 8 * 60;

function estimateDurationMinutes(category: RaceCategory): number {
  switch (category) {
    case 'ultra_marathon':
      return 600; // 10 小時
    case 'full_marathon':
      return 360; // 6 小時
    case 'trail':
      return 300; // 5 小時
    case 'half_marathon':
      return 210; // 3.5 小時
    case '10k':
      return 120; // 2 小時
    default:
      return 120; // 2 小時
  }
}

/**
 * 從 startTime 文字抽出第一個合理時間 HH:MM（例如「06:00 起跑（05:30 檢錄）」-> { hour: 6, minute: 0 }）
 */
export function extractStartHourMinute(
  startTime: string | null | undefined
): { hour: number; minute: number } | null {
  if (!startTime) return null;
  const match = startTime.match(/\b(\d{1,2})\s*[:：]\s*(\d{2})\b/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcStamp(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function formatLocalStamp(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}00`
  );
}

function formatDateOnly(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
}

function buildEventSummary(race: CalendarShareableRace): string {
  const catShort = getRaceCategoryShortLabel(race.category);
  const distText = race.distanceKm ? ` ${race.distanceKm}K` : '';
  return `🏃 ${race.name}（${catShort}${distText}）`;
}

function buildEventLocation(race: CalendarShareableRace): string {
  const name = race.venueName?.replace(/\s+/g, ' ').trim() ?? '';
  const addr = race.venueAddress?.replace(/\s+/g, ' ').trim() ?? '';
  if (name && addr) {
    if (addr.includes(name)) return addr;
    if (name.includes(addr)) return name;
    return `${name} ${addr}`;
  }
  return name || addr;
}

function buildEventDescription(race: CalendarShareableRace, maxLen = 1500): string {
  const lines: string[] = [];
  const catShort = getRaceCategoryShortLabel(race.category);
  lines.push(
    `組別：${catShort}${race.distanceKm ? `（${race.distanceKm} km）` : ''}`
  );
  if (race.startTime) {
    lines.push(`起跑／檢錄時間：${race.startTime}`);
  }
  if (race.venueName || race.venueAddress) {
    lines.push(`起跑會場：${buildEventLocation(race)}`);
  }
  if (race.parkingInfo) {
    lines.push(`\n【週邊停車與交通】\n${race.parkingInfo.trim()}`);
  }
  if (race.logisticsNotes) {
    lines.push(`\n【報到、寄物與提醒】\n${race.logisticsNotes.trim()}`);
  }

  const venueMap = buildGoogleMapsVenueUrl(race.venueName, race.venueAddress);
  const parkingMap = buildGoogleMapsParkingUrl(race.venueName, race.venueAddress);
  if (venueMap) {
    lines.push(`\n📍 會場導航：${venueMap}`);
  }
  if (parkingMap) {
    lines.push(`🅿️ 週邊停車：${parkingMap}`);
  }
  if (race.officialUrl) {
    lines.push(`🌐 賽事官網：${race.officialUrl}`);
  }
  lines.push('\n— 由「最懂你的運動大師」建立');

  const full = lines.join('\n');
  if (full.length <= maxLen) return full;
  return `${full.slice(0, maxLen - 3)}...`;
}

/**
 * 產生一鍵加入 Google 行事曆的預填網址（免額外 OAuth 敏感權限審查、手機與電腦皆適用）
 */
export function buildGoogleCalendarUrl(race: CalendarShareableRace): string {
  const dateParts = race.raceDate.slice(0, 10).split('-').map(Number);
  const [y, m, d] =
    dateParts.length === 3 && dateParts.every((n) => Number.isFinite(n))
      ? dateParts
      : [2026, 1, 1];

  const hm = extractStartHourMinute(race.startTime);
  let datesParam: string;

  if (hm) {
    // 以當地時間 (Asia/Taipei) 建立開始與結束時間並搭配 ctz=Asia/Taipei
    const startLocalMs = Date.UTC(y, m - 1, d, hm.hour, hm.minute, 0);
    const endLocalMs =
      startLocalMs + estimateDurationMinutes(race.category) * 60 * 1000;
    datesParam = `${formatLocalStamp(startLocalMs)}/${formatLocalStamp(endLocalMs)}`;
  } else {
    // 未填起跑時間則建立全天行程
    const startDayMs = Date.UTC(y, m - 1, d);
    const nextDayMs = startDayMs + 24 * 60 * 60 * 1000;
    datesParam = `${formatDateOnly(startDayMs)}/${formatDateOnly(nextDayMs)}`;
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: buildEventSummary(race),
    dates: datesParam,
    ctz: 'Asia/Taipei',
    details: buildEventDescription(race, 1400),
  });

  const location = buildEventLocation(race);
  if (location) {
    params.set('location', location);
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * 產生標準 RFC 5545 .ics 行事曆檔內容（含前一天與開跑前 2 小時提醒，支援 Apple iPhone / Outlook / Google 行事曆）
 */
export function buildRaceIcsContent(race: CalendarShareableRace): string {
  const dateParts = race.raceDate.slice(0, 10).split('-').map(Number);
  const [y, m, d] =
    dateParts.length === 3 && dateParts.every((n) => Number.isFinite(n))
      ? dateParts
      : [2026, 1, 1];

  const hm = extractStartHourMinute(race.startTime);
  const dtStamp = formatUtcStamp(Date.now());
  const uid = `${race.id}@sports.wsm.com.tw`;
  const summary = escapeIcsText(buildEventSummary(race));
  const description = escapeIcsText(buildEventDescription(race, 2500));
  const location = escapeIcsText(buildEventLocation(race));

  const timeLines: string[] = [];
  if (hm) {
    // 將台北時間 (UTC+8) 精準換算為 UTC 時間寫入 .ics，跨系統時區零誤差
    const startUtcMs =
      Date.UTC(y, m - 1, d, hm.hour, hm.minute, 0) -
      TAIPEI_OFFSET_MINUTES * 60 * 1000;
    const endUtcMs =
      startUtcMs + estimateDurationMinutes(race.category) * 60 * 1000;
    timeLines.push(`DTSTART:${formatUtcStamp(startUtcMs)}`);
    timeLines.push(`DTEND:${formatUtcStamp(endUtcMs)}`);
  } else {
    const startDayMs = Date.UTC(y, m - 1, d);
    const nextDayMs = startDayMs + 24 * 60 * 60 * 1000;
    timeLines.push(`DTSTART;VALUE=DATE:${formatDateOnly(startDayMs)}`);
    timeLines.push(`DTEND;VALUE=DATE:${formatDateOnly(nextDayMs)}`);
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RunSense AI//Race Calendar//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    ...timeLines,
    `SUMMARY:${summary}`,
    ...(location ? [`LOCATION:${location}`] : []),
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`明天就是「${race.name}」！記得檢查裝備、號碼布與停車路線。`)}`,
    'END:VALARM',
    ...(hm
      ? [
          'BEGIN:VALARM',
          'TRIGGER:-PT2H',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(`「${race.name}」還有 2 小時起跑，準備出發前往會場！`)}`,
          'END:VALARM',
        ]
      : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];

function formatRaceDateZh(dateStr: string): string {
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateStr;
  }
  const wd =
    WEEKDAY_ZH[new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay()] ??
    '';
  return `${parts[0]}/${pad2(parts[1])}/${pad2(parts[2])}（週${wd}）`;
}

function toBase64Url(utf8Text: string): string {
  const bytes = new TextEncoder().encode(utf8Text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string | null {
  if (!token || token.length > 800 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  try {
    const padded = token
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(token.length / 4) * 4, '=');
    let bytes: Uint8Array;
    if (typeof atob === 'function') {
      const binary = atob(padded);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
    } else {
      bytes = new Uint8Array(Buffer.from(padded, 'base64'));
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * 將賽事精簡公開資訊編碼為不含中文字與 % 亂碼的短網址代碼（供 LINE 分享使用）
 */
export function encodeRaceCalendarToken(race: CalendarShareableRace): string {
  const payload: Record<string, string | number> = {
    n: race.name.trim().slice(0, 60),
    d: race.raceDate.slice(0, 10),
    c: race.category,
  };
  if (race.startTime?.trim()) {
    payload.t = race.startTime.trim().slice(0, 30);
  }
  if (typeof race.distanceKm === 'number' && Number.isFinite(race.distanceKm) && race.distanceKm > 0) {
    payload.k = race.distanceKm;
  }
  if (race.venueName?.trim()) {
    payload.v = race.venueName.trim().slice(0, 50);
  }
  return toBase64Url(JSON.stringify(payload));
}

/**
 * 解碼 LINE 分享短網址代碼，嚴格驗證格式（僅能還原成 Google 行事曆／.ics 行程，無法作為任意網址轉址）
 */
export function decodeRaceCalendarToken(
  token: string
): CalendarShareableRace | null {
  const decoded = fromBase64Url(token);
  if (!decoded) return null;
  try {
    const raw = JSON.parse(decoded) as Record<string, unknown>;
    const name = typeof raw.n === 'string' ? raw.n.trim().slice(0, 60) : '';
    const raceDate =
      typeof raw.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.d.trim())
        ? raw.d.trim()
        : '';
    if (!name || !raceDate) return null;

    const category: RaceCategory = isValidRaceCategory(raw.c)
      ? raw.c
      : 'half_marathon';
    const distanceKm =
      typeof raw.k === 'number' && Number.isFinite(raw.k) && raw.k > 0 && raw.k <= 500
        ? raw.k
        : null;
    const startTime =
      typeof raw.t === 'string' && raw.t.trim()
        ? raw.t.trim().slice(0, 30)
        : null;
    const venueName =
      typeof raw.v === 'string' && raw.v.trim()
        ? raw.v.trim().slice(0, 50)
        : null;

    return {
      id: `shared-${raceDate}`,
      name,
      raceDate,
      startTime,
      category,
      distanceKm,
      venueName,
      venueAddress: null,
      parkingInfo: null,
      logisticsNotes: null,
      officialUrl: null,
    };
  } catch {
    return null;
  }
}

export function buildSharedCalendarPageUrl(
  race: CalendarShareableRace,
  origin: string = 'https://sports.wsm.com.tw'
): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/gcal/${encodeRaceCalendarToken(race)}`;
}

/**
 * 產生極簡乾淨的 LINE 分享訊息（僅保留標題、日期與無亂碼的 Google 行事曆加入連結）
 */
export function buildRaceShareMessage(
  race: CalendarShareableRace,
  origin: string = 'https://sports.wsm.com.tw'
): string {
  const catShort = getRaceCategoryShortLabel(race.category);
  const distText = race.distanceKm ? ` ${race.distanceKm}K` : '';
  const dateLine = `${formatRaceDateZh(race.raceDate)}${
    race.startTime ? ` ${race.startTime}` : ''
  }`;
  const shareUrl = buildSharedCalendarPageUrl(race, origin);

  return [
    `🏃 ${race.name}（${catShort}${distText}）`,
    `📅 ${dateLine}`,
    `📆 加入 Google 行事曆：`,
    shareUrl,
  ].join('\n');
}
