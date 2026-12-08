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
  sanitizeInviteCode,
  sanitizeSocialPrivacy,
} from './friends.ts';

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
