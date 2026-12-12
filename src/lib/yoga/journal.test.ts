import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_YOGA_PHOTOS,
  MAX_YOGA_VIDEOS,
  computeYogaJournalStats,
  sanitizeStringTagList,
  sanitizeYogaMediaItems,
} from './journal.ts';
import type { YogaJournalEntry } from '../../types/index.ts';

test('sanitizeYogaMediaItems enforces 10 photos + 10 videos independent caps and validates Drive IDs', () => {
  const raw: unknown[] = [];
  for (let i = 0; i < 14; i += 1) {
    raw.push({
      driveFileId: `1PhotoFileId_${String(i).padStart(4, '0')}`,
      kind: 'photo',
      fileName: `photo-${i}.jpg`,
      mimeType: 'image/jpeg',
      caption: `照片備註 ${i}`,
    });
    raw.push({
      driveFileId: `1VideoFileId_${String(i).padStart(4, '0')}`,
      kind: 'video',
      fileName: `video-${i}.mp4`,
      mimeType: 'video/mp4',
      caption: `影片備註 ${i}`,
    });
  }
  // Invalid IDs & duplicates should be ignored
  raw.push({ driveFileId: 'short', kind: 'photo' });
  raw.push({ driveFileId: '../bad/path', kind: 'video' });
  raw.push({ driveFileId: '1PhotoFileId_0000', kind: 'photo' });

  const sanitized = sanitizeYogaMediaItems(raw);
  const photos = sanitized.filter((m) => m.kind === 'photo');
  const videos = sanitized.filter((m) => m.kind === 'video');

  assert.equal(photos.length, MAX_YOGA_PHOTOS);
  assert.equal(videos.length, MAX_YOGA_VIDEOS);
  assert.equal(photos[0].caption, '照片備註 0');
  assert.equal(videos[0].caption, '影片備註 0');
});

test('computeYogaJournalStats aggregates sessions, hours, breakthroughs, media counts, and top style', () => {
  const entries: YogaJournalEntry[] = [
    {
      id: '1',
      userId: 'u1',
      practiceDate: '2026-12-10',
      durationMinutes: 60,
      style: 'vinyasa',
      title: '晨間流動',
      focusAreas: ['開髖'],
      keyPoses: '烏鴉式穩住 5 秒',
      propsUsed: ['瑜珈磚'],
      mediaItems: [
        {
          id: 'p1',
          driveFileId: '1AbCdEfGhIjKlMn01',
          kind: 'photo',
          fileName: 'a.jpg',
          mimeType: 'image/jpeg',
        },
        {
          id: 'v1',
          driveFileId: '1AbCdEfGhIjKlMn02',
          kind: 'video',
          fileName: 'b.mp4',
          mimeType: 'video/mp4',
        },
      ],
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    },
    {
      id: '2',
      userId: 'u1',
      practiceDate: '2026-12-11',
      durationMinutes: 45,
      style: 'vinyasa',
      title: '下班舒緩',
      focusAreas: ['開肩擴胸'],
      keyPoses: '',
      propsUsed: [],
      mediaItems: [
        {
          id: 'p2',
          driveFileId: '1AbCdEfGhIjKlMn03',
          kind: 'photo',
          fileName: 'c.jpg',
          mimeType: 'image/jpeg',
        },
      ],
      createdAt: '2026-12-11T00:00:00Z',
      updatedAt: '2026-12-11T00:00:00Z',
    },
  ];

  const stats = computeYogaJournalStats(entries);
  assert.equal(stats.totalSessions, 2);
  assert.equal(stats.totalHours, 1.8);
  assert.equal(stats.breakthroughCount, 1);
  assert.equal(stats.totalPhotos, 2);
  assert.equal(stats.totalVideos, 1);
  assert.equal(stats.topStyle, 'vinyasa');
});

test('sanitizeStringTagList deduplicates and trims tags cleanly', () => {
  assert.deepEqual(
    sanitizeStringTagList([' 開髖 ', '開髖', '', '開肩擴胸']),
    ['開髖', '開肩擴胸']
  );
});
