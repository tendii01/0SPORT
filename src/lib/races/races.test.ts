import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inferAlbumLabelFromUrl,
  parseExternalAlbums,
  serializeExternalAlbums,
} from './albums.ts';
import {
  buildGoogleCalendarUrl,
  buildRaceIcsContent,
  buildRaceShareMessage,
  decodeRaceCalendarToken,
  encodeRaceCalendarToken,
  extractStartHourMinute,
} from './calendar.ts';
import {
  buildCatalogDedupeKey,
  extractCandidateRaceNameFromText,
  normalizeRaceNameForKey,
  normalizeRaceUrlForLookup,
} from './catalog.ts';
import {
  extractReadableTextFromHtml,
  isHumanVerificationOrBlockedPage,
  parseRaceInfoFallback,
} from './parser.ts';
import {
  buildGoogleMapsParkingUrl,
  buildGoogleMapsVenueUrl,
  computeRaceMilestoneStats,
  formatAverageRacePace,
  formatFinishTime,
  getDaysUntilRace,
  isSafePublicFetchUrl,
  parseFinishTimeToSeconds,
  sanitizeExternalHttpUrl,
} from './races.ts';
import type { RaceEvent } from '../../types/index.ts';

test('finish time parsing, formatting, and pace calculation', () => {
  assert.equal(parseFinishTimeToSeconds('3:48:20'), 3 * 3600 + 48 * 60 + 20);
  assert.equal(parseFinishTimeToSeconds('01:55:05'), 1 * 3600 + 55 * 60 + 5);
  assert.equal(parseFinishTimeToSeconds('52:30'), 52 * 60 + 30);
  assert.equal(parseFinishTimeToSeconds('3:75:00'), null);
  assert.equal(parseFinishTimeToSeconds('invalid'), null);

  assert.equal(formatFinishTime(3 * 3600 + 48 * 60 + 20), '3:48:20');
  assert.equal(formatFinishTime(null), '--:--:--');

  assert.equal(formatAverageRacePace(115 * 60, 21.1), '5:27 /km');
  assert.equal(formatAverageRacePace(null, 21.1), null);
});

test('SSRF protection blocks localhost and private IP ranges while allowing public race sites', () => {
  assert.equal(
    isSafePublicFetchUrl('https://www.hsinchucitymarathon.com/info').ok,
    true
  );
  assert.equal(isSafePublicFetchUrl('http://localhost:3000/admin').ok, false);
  assert.equal(isSafePublicFetchUrl('http://127.0.0.1/secret').ok, false);
  assert.equal(
    isSafePublicFetchUrl('http://169.254.169.254/latest/meta-data/').ok,
    false
  );
  assert.equal(isSafePublicFetchUrl('http://192.168.1.10/').ok, false);
  assert.equal(isSafePublicFetchUrl('http://10.0.0.1/').ok, false);
  assert.equal(isSafePublicFetchUrl('javascript:alert(1)').ok, false);
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(
    sanitizeExternalHttpUrl('bao-ming.com/eb/content/1234'),
    'https://bao-ming.com/eb/content/1234'
  );
});

test('Google Maps venue & parking links and countdown days', () => {
  const venueUrl = buildGoogleMapsVenueUrl('新竹市樹林頭公園', '新竹市北區東大路二段');
  assert.ok(venueUrl?.includes('google.com/maps/search/'));
  assert.ok(venueUrl?.includes(encodeURIComponent('新竹市樹林頭公園')));

  const parkingUrl = buildGoogleMapsParkingUrl('新竹市樹林頭公園');
  assert.ok(parkingUrl?.includes(encodeURIComponent('停車場')));

  assert.equal(getDaysUntilRace('2026-12-20', '2026-12-08'), 12);
  assert.equal(getDaysUntilRace('2026-12-08', '2026-12-08'), 0);
  assert.equal(getDaysUntilRace('2026-12-06', '2026-12-08'), -2);
});

test('computeRaceMilestoneStats calculates full/half counts, total km, PB, and next milestone', () => {
  const sample: RaceEvent[] = [
    {
      id: '1',
      userId: 'u1',
      status: 'completed',
      name: '新竹城市馬拉松',
      raceDate: '2026-11-15',
      category: 'full_marathon',
      distanceKm: 42.2,
      syncToAiPlan: false,
      finishTimeSeconds: 3 * 3600 + 52 * 60,
      photoPaths: [],
      shareWithFriends: false,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '2',
      userId: 'u1',
      status: 'completed',
      name: '台北馬拉松',
      raceDate: '2025-12-21',
      category: 'full_marathon',
      distanceKm: 42.2,
      syncToAiPlan: false,
      finishTimeSeconds: 3 * 3600 + 44 * 60 + 10,
      photoPaths: [],
      shareWithFriends: false,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '3',
      userId: 'u1',
      status: 'completed',
      name: '萬金石半馬',
      raceDate: '2026-03-15',
      category: 'half_marathon',
      distanceKm: 21.1,
      syncToAiPlan: false,
      finishTimeSeconds: 1 * 3600 + 50 * 60,
      photoPaths: [],
      shareWithFriends: false,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: '4',
      userId: 'u1',
      status: 'upcoming',
      name: '未來賽事',
      raceDate: '2027-01-10',
      category: 'full_marathon',
      distanceKm: 42.2,
      syncToAiPlan: true,
      photoPaths: [],
      shareWithFriends: false,
      createdAt: '',
      updatedAt: '',
    },
  ];

  const stats = computeRaceMilestoneStats(sample);
  assert.equal(stats.totalCompleted, 3);
  assert.equal(stats.fullCount, 2);
  assert.equal(stats.halfCount, 1);
  assert.equal(stats.marathonMilestoneCount, 2);
  assert.equal(stats.nextMilestoneTarget, 10);
  assert.equal(stats.totalDistanceKm, 105.5);
  assert.equal(stats.fullPbSeconds, 3 * 3600 + 44 * 60 + 10);
  assert.equal(stats.halfPbSeconds, 1 * 3600 + 50 * 60);
});

test('HTML text extractor and fallback brochure parser extract ROC dates, distance, venue, and parking', () => {
  const html = `
    <html>
      <head><title>2026 新竹城市馬拉松 | 官方網站</title><script>var x=1;</script></head>
      <body>
        <h1>2026 新竹城市馬拉松</h1>
        <p>比賽日期：民國115年11月15日 06:00 起跑</p>
        <p>組別：全程馬拉松 42.195K / 半程馬拉松 21K</p>
        <p>活動會場：新竹市樹林頭公園</p>
        <p>週邊停車：東大路二段公有停車場、新竹空軍基地接駁專車</p>
      </body>
    </html>
  `;

  const cleanText = extractReadableTextFromHtml(html);
  assert.ok(!cleanText.includes('var x=1'));
  assert.ok(cleanText.includes('新竹市樹林頭公園'));

  const draft = parseRaceInfoFallback(cleanText, 'https://example.com/race');
  assert.equal(draft.raceDate, '2026-11-15');
  assert.equal(draft.startTime, '06:00 起跑');
  assert.equal(draft.category, 'full_marathon');
  assert.equal(draft.venueName, '新竹市樹林頭公園');
  assert.ok(draft.parkingInfo?.includes('停車場'));
});

test('race catalog URL & name normalization deduplicates tracking params and builds stable keys', () => {
  const urlA = normalizeRaceUrlForLookup(
    'https://www.hsinchucitymarathon.com/info/?utm_source=line&fbclid=123&id=5#parking'
  );
  const urlB = normalizeRaceUrlForLookup(
    'https://hsinchucitymarathon.com/info?id=5&openExternalBrowser=1'
  );
  assert.equal(urlA, 'hsinchucitymarathon.com/info?id=5');
  assert.equal(urlA, urlB);

  assert.equal(
    normalizeRaceNameForKey('2026 新竹城市馬拉松（官方）'),
    '2026新竹城市馬拉松官方'
  );

  assert.equal(
    buildCatalogDedupeKey({ normalizedUrl: urlA, name: '2026 新竹城市馬拉松' }),
    'url:hsinchucitymarathon.com/info?id=5'
  );
  assert.equal(
    buildCatalogDedupeKey({
      name: '2026 新竹城市馬拉松',
      raceDate: '2026-11-15',
    }),
    'event:2026-11-15:2026新竹城市馬拉松'
  );

  assert.equal(
    extractCandidateRaceNameFromText(
      'https://example.com\n2026 台北馬拉松 | 官方網站\n比賽日期：2026/12/20'
    ),
    '2026 台北馬拉松'
  );
});

test('multiple external albums parse legacy single URL, infer Taiwan race photo domains, and serialize cleanly', () => {
  assert.equal(
    inferAlbumLabelFromUrl('https://running.biji.co/index.php?q=album'),
    '運動筆記相簿'
  );
  assert.equal(
    inferAlbumLabelFromUrl('https://www.soonnet.org/Photo/Event'),
    '尋寶網相簿'
  );
  assert.equal(
    inferAlbumLabelFromUrl('https://photos.app.goo.gl/abc123'),
    'Google 相簿'
  );

  // Legacy single URL backward compatibility
  const legacy = parseExternalAlbums('https://www.soonnet.org/Photo/Event');
  assert.deepEqual(legacy, [
    { label: '尋寶網相簿', url: 'https://www.soonnet.org/Photo/Event' },
  ]);

  // Multi-album serialization & round-trip (filters invalid & duplicate URLs)
  const serialized = serializeExternalAlbums([
    { label: '運動筆記（個人結果）', url: 'https://running.biji.co/album/1' },
    { label: '', url: 'https://www.soonnet.org/Photo/2' },
    { label: '重複', url: 'https://www.soonnet.org/Photo/2' },
    { label: '惡意連結', url: 'javascript:alert(1)' },
  ]);
  assert.ok(serialized);
  const parsed = parseExternalAlbums(serialized);
  assert.deepEqual(parsed, [
    { label: '運動筆記（個人結果）', url: 'https://running.biji.co/album/1' },
    { label: '尋寶網相簿', url: 'https://www.soonnet.org/Photo/2' },
  ]);

  // Google Maps deduplication when address already includes landmark name
  const dedupedMaps = buildGoogleMapsVenueUrl(
    '樹林頭公園',
    '新竹市北區樹林頭公園'
  );
  assert.equal(
    dedupedMaps,
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      '新竹市北區樹林頭公園'
    )}`
  );
});

test('Google Calendar link and .ics export include Taipei start time, venue, parking, and reminders', () => {
  assert.deepEqual(extractStartHourMinute('06:00 起跑（05:30 檢錄）'), {
    hour: 6,
    minute: 0,
  });
  assert.equal(extractStartHourMinute('待定'), null);

  const race: RaceEvent = {
    id: 'race-cal-1',
    userId: 'u1',
    status: 'upcoming',
    name: '2026 新竹城市馬拉松',
    raceDate: '2026-11-15',
    startTime: '06:00 起跑',
    category: 'half_marathon',
    distanceKm: 21.1,
    venueName: '新竹市樹林頭公園',
    venueAddress: '新竹市北區東大路二段',
    parkingInfo: '東大路公有停車場',
    logisticsNotes: '05:30 寄物截止',
    officialUrl: 'https://example.com/hsinchu',
    syncToAiPlan: true,
    photoPaths: [],
    shareWithFriends: false,
    createdAt: '',
    updatedAt: '',
  };

  const gcalUrl = buildGoogleCalendarUrl(race);
  const parsed = new URL(gcalUrl);
  assert.equal(parsed.hostname, 'calendar.google.com');
  assert.equal(parsed.searchParams.get('ctz'), 'Asia/Taipei');
  assert.equal(
    parsed.searchParams.get('dates'),
    '20261115T060000/20261115T093000'
  );
  assert.ok(parsed.searchParams.get('text')?.includes('新竹城市馬拉松'));
  assert.ok(parsed.searchParams.get('location')?.includes('樹林頭公園'));
  assert.ok(parsed.searchParams.get('details')?.includes('東大路公有停車場'));

  // All-day fallback when startTime is missing
  const allDayUrl = new URL(
    buildGoogleCalendarUrl({ ...race, startTime: null })
  );
  assert.equal(allDayUrl.searchParams.get('dates'), '20261115/20261116');

  // .ics UTC conversion (06:00 Asia/Taipei = previous day 22:00Z) + VALARM
  const ics = buildRaceIcsContent(race);
  assert.ok(ics.includes('DTSTART:20261114T220000Z'));
  assert.ok(ics.includes('DTEND:20261115T013000Z'));
  assert.ok(ics.includes('TRIGGER:-P1D'));
  assert.ok(ics.includes('TRIGGER:-PT2H'));

  // Share text for LINE is ultra-clean: title, date, and percent-encoding-free /gcal/ link
  const token = encodeRaceCalendarToken(race);
  assert.ok(!token.includes('%'));
  const decoded = decodeRaceCalendarToken(token);
  assert.equal(decoded?.name, '2026 新竹城市馬拉松');
  assert.equal(decoded?.raceDate, '2026-11-15');
  assert.equal(decoded?.startTime, '06:00 起跑');
  assert.equal(decodeRaceCalendarToken('invalid!!token'), null);

  const shareText = buildRaceShareMessage(race, 'https://sports.wsm.com.tw');
  assert.ok(shareText.includes('2026 新竹城市馬拉松'));
  assert.ok(shareText.includes('2026/11/15'));
  assert.ok(shareText.includes('https://sports.wsm.com.tw/gcal/'));
  assert.equal(shareText.includes('%'), false);
});

test('isHumanVerificationOrBlockedPage detects bao-ming Turnstile gate while allowing real race HTML', () => {
  const baoMingVerifyHtml = `<!DOCTYPE html><html><head><title>安全驗證</title></head><body><h1>安全驗證</h1><p>為保護您前往 伊貝特報名網 的連線，請完成下方人機驗證。</p><script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></body></html>`;
  assert.equal(
    isHumanVerificationOrBlockedPage(
      baoMingVerifyHtml,
      'https://sv.e-better.com.tw/verify?s=bao-ming.com'
    ),
    true
  );

  const realRaceHtml = `<!DOCTYPE html><html><head><title>2027海風馬拉松</title></head><body><h1>2027海風馬拉松</h1><p>活動日期：2027年3月28日 地點：永安漁港</p></body></html>`;
  assert.equal(
    isHumanVerificationOrBlockedPage(
      realRaceHtml,
      'https://bao-ming.com/eb/content/7214'
    ),
    false
  );
});
