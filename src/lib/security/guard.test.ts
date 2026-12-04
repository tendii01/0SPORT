import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRateLimit,
  checkSameOrigin,
  clampString,
  clearRateLimitStoreForTests,
  parseJsonWithLimit,
  sanitizePainMap,
} from './guard.ts';

test('同源防跨站檢查：允許同網域請求，阻擋外部網站 Origin 與 cross-site 標頭', () => {
  const sameReq = new Request('https://sports.wsm.com.tw/api/ai-review', {
    method: 'POST',
    headers: {
      host: 'sports.wsm.com.tw',
      origin: 'https://sports.wsm.com.tw',
      'sec-fetch-site': 'same-origin',
    },
  });
  assert.equal(checkSameOrigin(sameReq).ok, true);

  const evilOriginReq = new Request('https://sports.wsm.com.tw/api/ai-review', {
    method: 'POST',
    headers: {
      host: 'sports.wsm.com.tw',
      origin: 'https://evil-attacker.example',
    },
  });
  assert.equal(checkSameOrigin(evilOriginReq).ok, false);

  const crossSiteReq = new Request('https://sports.wsm.com.tw/api/workouts', {
    method: 'POST',
    headers: {
      host: 'sports.wsm.com.tw',
      'sec-fetch-site': 'cross-site',
    },
  });
  assert.equal(checkSameOrigin(crossSiteReq).ok, false);
});

test('滑動視窗限流：超出次數即阻擋並回傳等待秒數，視窗過期後自動放行', () => {
  clearRateLimitStoreForTests();
  const key = 'test:user-1';
  const t0 = 1_000_000;

  assert.equal(checkRateLimit(key, 2, 60_000, t0).allowed, true);
  assert.equal(checkRateLimit(key, 2, 60_000, t0 + 1_000).allowed, true);

  const blocked = checkRateLimit(key, 2, 60_000, t0 + 2_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 58);

  // 超過 60 秒視窗後恢復允許
  const afterWindow = checkRateLimit(key, 2, 60_000, t0 + 61_000);
  assert.equal(afterWindow.allowed, true);
});

test('Payload 大小限制與欄位淨化：阻擋超大容量 JSON 與非法部位分數', async () => {
  const bigReq = new Request('https://sports.wsm.com.tw/api/checkin', {
    method: 'POST',
    body: JSON.stringify({ note: 'a'.repeat(5000) }),
  });
  const bigRes = await parseJsonWithLimit(bigReq, 1024);
  assert.equal(bigRes.ok, false);
  if (!bigRes.ok) {
    assert.equal(bigRes.status, 413);
  }

  const okReq = new Request('https://sports.wsm.com.tw/api/checkin', {
    method: 'POST',
    body: JSON.stringify({ ok: true }),
  });
  const okRes = await parseJsonWithLimit<{ ok: boolean }>(okReq, 1024);
  assert.equal(okRes.ok, true);

  assert.equal(clampString('  abcdef  ', 4), 'abcd');
  assert.deepEqual(
    sanitizePainMap({ knee: 4, fake_part: 5, achilles: 99, calf: 2 }),
    { knee: 4, calf: 2 }
  );
});
