import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGoogleDriveMediaPath,
  createSignedDriveProxyUrl,
  isGoogleDriveMediaPath,
  parseGoogleDriveMediaPath,
  sanitizeOwnedRaceMediaPath,
  verifySignedDriveProxyUrl,
} from './google-drive.ts';

const OWNER_ID = '550e8400-e29b-41d4-a716-446655440000';
const FRIEND_ID = '660e8400-e29b-41d4-a716-446655440111';
const FILE_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';

test('buildGoogleDriveMediaPath and parseGoogleDriveMediaPath validate paths strictly', () => {
  const path = buildGoogleDriveMediaPath(OWNER_ID, 'photo', FILE_ID);
  assert.equal(path, `gdrive/${OWNER_ID}/photo/${FILE_ID}`);
  assert.equal(isGoogleDriveMediaPath(path), true);

  const parsed = parseGoogleDriveMediaPath(path);
  assert.deepEqual(parsed, {
    ownerId: OWNER_ID,
    kind: 'photo',
    fileId: FILE_ID,
  });

  // Reject path traversal, unknown kind, invalid UUID, short file id
  assert.equal(parseGoogleDriveMediaPath(`gdrive/${OWNER_ID}/photo/..`), null);
  assert.equal(parseGoogleDriveMediaPath(`gdrive/${OWNER_ID}/video/${FILE_ID}`), null);
  assert.equal(parseGoogleDriveMediaPath(`gdrive/not-a-uuid/photo/${FILE_ID}`), null);
  assert.equal(parseGoogleDriveMediaPath(`gdrive/${OWNER_ID}/photo/short`), null);
});

test('sanitizeOwnedRaceMediaPath supports both legacy Supabase and Google Drive paths', () => {
  const legacy = `${OWNER_ID}/photo/abc123.jpg`;
  const drive = buildGoogleDriveMediaPath(OWNER_ID, 'certificate', FILE_ID);

  assert.equal(sanitizeOwnedRaceMediaPath(legacy, OWNER_ID), legacy);
  assert.equal(sanitizeOwnedRaceMediaPath(drive, OWNER_ID), drive);

  // Reject another user's paths and traversal attempts
  assert.equal(sanitizeOwnedRaceMediaPath(legacy, FRIEND_ID), null);
  assert.equal(sanitizeOwnedRaceMediaPath(drive, FRIEND_ID), null);
  assert.equal(sanitizeOwnedRaceMediaPath(`${OWNER_ID}/../secret.jpg`, OWNER_ID), null);
});

test('createSignedDriveProxyUrl and verifySignedDriveProxyUrl bind viewer, path, and expiry', () => {
  const path = buildGoogleDriveMediaPath(OWNER_ID, 'photo', FILE_ID);
  const secret = 'test-signing-secret-0123456789';
  const nowSec = 1_700_000_000;

  const urlStr = createSignedDriveProxyUrl({
    path,
    viewerId: FRIEND_ID,
    ttlSeconds: 3600,
    nowSec,
    secretOverride: secret,
  });
  assert.ok(urlStr && urlStr.startsWith('/api/races/media?'));

  const parsedUrl = new URL(`https://sports.wsm.com.tw${urlStr}`);
  const expRaw = parsedUrl.searchParams.get('exp');
  const sigRaw = parsedUrl.searchParams.get('sig');

  // Valid viewer & unexpired
  assert.equal(
    verifySignedDriveProxyUrl({
      path,
      viewerId: FRIEND_ID,
      expRaw,
      sigRaw,
      nowSec: nowSec + 100,
      secretOverride: secret,
    }),
    true
  );

  // Different viewer cannot reuse friend's signed URL
  assert.equal(
    verifySignedDriveProxyUrl({
      path,
      viewerId: OWNER_ID,
      expRaw,
      sigRaw,
      nowSec: nowSec + 100,
      secretOverride: secret,
    }),
    false
  );

  // Expired URL is rejected
  assert.equal(
    verifySignedDriveProxyUrl({
      path,
      viewerId: FRIEND_ID,
      expRaw,
      sigRaw,
      nowSec: nowSec + 3601,
      secretOverride: secret,
    }),
    false
  );
});
