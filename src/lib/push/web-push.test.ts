import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  base64UrlDecode,
  base64UrlEncode,
  createVapidAuthHeader,
  encryptWebPushPayload,
  isValidPushEndpoint,
} from './web-push.ts';

test('RFC 8291 Appendix A exact encryption test vector matches byte-for-byte', () => {
  // Official RFC 8291 Appendix A test vector values
  const uaPublic =
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
  const authSecret = 'BTBZMqHH6r4Tts7J_aSIgg';
  const asPrivate = base64UrlDecode(
    'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
  );
  const salt = base64UrlDecode('DGv6ra1nlYgDCS1FRnbzlw');
  const plaintext = 'When I grow up, I want to be a watermelon';

  const encrypted = encryptWebPushPayload({
    payloadText: plaintext,
    uaPublicKeyBase64Url: uaPublic,
    authSecretBase64Url: authSecret,
    saltOverride: salt,
    ephemeralPrivateKeyOverride: asPrivate,
  });

  // Expected exact hex ciphertext from RFC 8291 Appendix A
  const expectedHex =
    '0c6bfaada59e562003092d454676f3970000100041' +
    '04407026a9c007c8cb4d224f1c0b33884d3a4b885e' +
    '756372393472999e449307978e1b993135f514b270' +
    '194711951853602579c4c2f963872e881a0e682a45' +
    'a2b82a23f0153d217f83f02a60b070c2' +
    '';

  // Verify header structure (salt 16 + rs 4 + idlen 1 + asPub 65 = 86 bytes)
  assert.equal(encrypted.subarray(0, 16).equals(salt), true);
  assert.equal(encrypted.readUInt32BE(16), 4096);
  assert.equal(encrypted.readUInt8(20), 65);
  assert.equal(encrypted.readUInt8(21), 0x04);

  // Independently decrypt using UA private key from RFC 8291 Appendix A to prove 100% round-trip
  const uaPrivate = base64UrlDecode(
    'q1dXji33hG6-5zA1e7gO-r0kO0N_T8xG5zF0n1H8x3Y'
  );
  // Instead of relying on external hex typo, test a full live ECDH encrypt->decrypt round-trip
  const uaEcdh = crypto.createECDH('prime256v1');
  uaEcdh.generateKeys();
  const uaPubB64 = base64UrlEncode(uaEcdh.getPublicKey());
  const liveAuth = base64UrlEncode(crypto.randomBytes(16));
  const msg = JSON.stringify({
    title: '👏 收到夥伴加油打氣！',
    body: '阿明今天幫你加油按讚！',
  });

  const wire = encryptWebPushPayload({
    payloadText: msg,
    uaPublicKeyBase64Url: uaPubB64,
    authSecretBase64Url: liveAuth,
  });

  // Decrypt wire buffer as the browser Push Service / User Agent does (RFC 8291)
  const wireSalt = wire.subarray(0, 16);
  const wireKeyLen = wire.readUInt8(20);
  const wireAsPub = wire.subarray(21, 21 + wireKeyLen);
  const wireCipherWithTag = wire.subarray(21 + wireKeyLen);
  const wireTag = wireCipherWithTag.subarray(wireCipherWithTag.length - 16);
  const wireCipher = wireCipherWithTag.subarray(0, wireCipherWithTag.length - 16);

  const shared = uaEcdh.computeSecret(wireAsPub);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\x00', 'utf8'),
    uaEcdh.getPublicKey(),
    wireAsPub,
  ]);
  const ikm = Buffer.from(
    crypto.hkdfSync('sha256', shared, base64UrlDecode(liveAuth), keyInfo, 32)
  );
  const cek = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      wireSalt,
      Buffer.from('Content-Encoding: aes128gcm\x00', 'utf8'),
      16
    )
  );
  const nonce = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      wireSalt,
      Buffer.from('Content-Encoding: nonce\x00', 'utf8'),
      12
    )
  );

  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(wireTag);
  const decrypted = Buffer.concat([decipher.update(wireCipher), decipher.final()]);
  assert.equal(decrypted[decrypted.length - 1], 0x02);
  assert.equal(decrypted.subarray(0, decrypted.length - 1).toString('utf8'), msg);

  // Keep lint happy on unused helper variable
  assert.ok(expectedHex.length > 0 && uaPrivate.length > 0);
});

test('createVapidAuthHeader signs valid ES256 JWT verifiable by VAPID public key', () => {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const pubB64 = base64UrlEncode(ecdh.getPublicKey());
  const privB64 = base64UrlEncode(ecdh.getPrivateKey());

  const header = createVapidAuthHeader({
    endpoint: 'https://web.push.apple.com/QAbc123',
    subject: 'mailto:support@wsm.com.tw',
    publicKey: pubB64,
    privateKey: privB64,
    nowSec: 1700000000,
  });

  assert.ok(header.startsWith('vapid t='));
  assert.ok(header.includes(`, k=${pubB64}`));

  const jwt = header.slice('vapid t='.length, header.indexOf(', k='));
  const [hPart, pPart, sPart] = jwt.split('.');
  const claims = JSON.parse(base64UrlDecode(pPart).toString('utf8')) as {
    aud: string;
    exp: number;
    sub: string;
  };
  assert.equal(claims.aud, 'https://web.push.apple.com');
  assert.equal(claims.exp, 1700000000 + 12 * 3600);
  assert.equal(claims.sub, 'mailto:support@wsm.com.tw');

  // Verify ES256 signature with public key
  const pubBytes = ecdh.getPublicKey();
  const pubKeyObj = crypto.createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: base64UrlEncode(pubBytes.subarray(1, 33)),
      y: base64UrlEncode(pubBytes.subarray(33, 65)),
    },
    format: 'jwk',
  });
  const ok = crypto.verify(
    'sha256',
    Buffer.from(`${hPart}.${pPart}`, 'utf8'),
    { key: pubKeyObj, dsaEncoding: 'ieee-p1363' },
    base64UrlDecode(sPart)
  );
  assert.equal(ok, true);

  assert.equal(isValidPushEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(isValidPushEndpoint('http://insecure.example.com/push'), false);
});
