import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SOCIAL_PRIVACY,
  buildInviteShareText,
  buildInviteUrl,
  generateFallbackInviteCode,
  getStatusLightMeta,
  getTaipeiTodayDateString,
  isValidUuid,
  sanitizeFriendOrder,
  sanitizeInviteCode,
  sanitizeSocialPrivacy,
  sortFriendsByCustomOrder,
} from './friends.ts';
import {
  DAILY_CHEER_POOL,
  getDailyCheerMessage,
} from './cheer-messages.ts';

test('sanitizeInviteCode normalizes plain codes and full invite URLs', () => {
  assert.equal(sanitizeInviteCode('ab12-cd34'), 'AB12CD34');
  assert.equal(
    sanitizeInviteCode('  https://sports.wsm.com.tw/invite/xk9m2p7q?ref=line '),
    'XK9M2P7Q'
  );
  assert.equal(sanitizeInviteCode('abc'), null);
  assert.equal(sanitizeInviteCode('A'.repeat(20)), null);
  assert.equal(sanitizeInviteCode('   '), null);
  assert.equal(sanitizeInviteCode(12345), null);
});

test('generateFallbackInviteCode creates readable 8-char code without ambiguous chars', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generateFallbackInviteCode();
    assert.equal(code.length, 8);
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  }
});

test('sanitizeSocialPrivacy preserves explicit booleans and applies safe defaults', () => {
  assert.deepEqual(sanitizeSocialPrivacy(null), DEFAULT_SOCIAL_PRIVACY);
  assert.deepEqual(sanitizeSocialPrivacy({}), DEFAULT_SOCIAL_PRIVACY);
  assert.deepEqual(
    sanitizeSocialPrivacy({
      shareWorkouts: false,
      shareStatusLight: true,
      shareRaceStats: 'invalid',
      shareRaceMedia: true,
    }),
    {
      shareWorkouts: false,
      shareStatusLight: true,
      shareRaceStats: true,
      shareRaceMedia: true,
    }
  );
});

test('buildInviteUrl and buildInviteShareText produce clean shareable messages', () => {
  const url = buildInviteUrl('https://sports.wsm.com.tw/', 'ab12cd34');
  assert.equal(url, 'https://sports.wsm.com.tw/invite/AB12CD34');

  const msg = buildInviteShareText('小明', url);
  assert.match(msg, /小明/);
  assert.match(msg, /https:\/\/sports\.wsm\.com\.tw\/invite\/AB12CD34/);
});

test('getStatusLightMeta returns distinct labels for each light', () => {
  assert.equal(getStatusLightMeta('green').label, '今日狀態綠燈');
  assert.equal(getStatusLightMeta('amber').label, '今日減量保護中');
  assert.equal(getStatusLightMeta('red').label, '今日安心休養中');
  assert.equal(getStatusLightMeta('none').label, '今日尚未回報');
  assert.equal(getStatusLightMeta(null).label, '未公開狀態燈號');
});

test('isValidUuid and getTaipeiTodayDateString validate formats correctly', () => {
  assert.equal(
    isValidUuid('550e8400-e29b-41d4-a716-446655440000'),
    true
  );
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidUuid(null), false);

  const dateStr = getTaipeiTodayDateString(new Date('2026-12-08T16:30:00Z'));
  assert.equal(dateStr, '2026-12-09');
});

test('getDailyCheerMessage never repeats within a full 31-day month for any pair', () => {
  assert.ok(DAILY_CHEER_POOL.length >= 31);

  const seenLines = new Set<string>();
  const seenTitles = new Set<string>();
  const senderId = '550e8400-e29b-41d4-a716-446655440000';
  const receiverId = '660e8400-e29b-41d4-a716-446655440111';

  for (let day = 1; day <= 31; day += 1) {
    const dateStr = `2026-12-${String(day).padStart(2, '0')}`;
    const msg = getDailyCheerMessage({
      dateStr,
      senderId,
      receiverId,
      senderName: '阿明',
    });
    assert.ok(msg.emoji.length > 0);
    assert.match(msg.body, /阿明/);
    assert.ok(!seenLines.has(msg.shortLine), `Repeated cheer line on ${dateStr}`);
    assert.ok(!seenTitles.has(msg.title), `Repeated cheer title on ${dateStr}`);
    seenLines.add(msg.shortLine);
    seenTitles.add(msg.title);
  }

  assert.equal(seenLines.size, 31);
});

test('sanitizeFriendOrder and sortFriendsByCustomOrder preserve custom ranking and earliest-first fallback', () => {
  const idA = '11111111-1111-4111-8111-111111111111';
  const idB = '22222222-2222-4222-8222-222222222222';
  const idC = '33333333-3333-4333-8333-333333333333';

  assert.deepEqual(sanitizeFriendOrder([idB, 'bad', idB, idA]), [idB, idA]);

  const list = [
    { friendId: idC, connectedAt: '2026-12-03T00:00:00Z' },
    { friendId: idA, connectedAt: '2026-12-01T00:00:00Z' },
    { friendId: idB, connectedAt: '2026-12-02T00:00:00Z' },
  ];

  // Without custom order: earliest connected stays at top (A -> B -> C)
  assert.deepEqual(
    sortFriendsByCustomOrder(list, []).map((x) => x.friendId),
    [idA, idB, idC]
  );

  // With custom order [C, A]: C first, A second, unordered B last
  assert.deepEqual(
    sortFriendsByCustomOrder(list, [idC, idA]).map((x) => x.friendId),
    [idC, idA, idB]
  );
});
