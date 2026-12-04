import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractYouTubeVideoId,
  getVisibleVideosForPersona,
  sanitizeUserAcademyVideoPrefs,
} from './videos.ts';
import type { AcademyVideoItem } from '../../types/index.ts';

test('YouTube 連結解析：支援 watch?v=、youtu.be、shorts、embed 與純 11 碼 ID', () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=gwhIUZ3d83Y'),
    'gwhIUZ3d83Y'
  );
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/68QcHGAqjUA?si=abc123'),
    '68QcHGAqjUA'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/shorts/YQGfUEv2ewo'),
    'YQGfUEv2ewo'
  );
  assert.equal(
    extractYouTubeVideoId('https://m.youtube.com/watch?v=TIJtdYjZX1k&t=30s'),
    'TIJtdYjZX1k'
  );
  assert.equal(extractYouTubeVideoId('P3O0TbJC3o8'), 'P3O0TbJC3o8');
  assert.equal(extractYouTubeVideoId('https://example.com/not-youtube'), null);
});

test('影音清單管理：支援自訂新增、移除預設影片並統計隱藏筆數以供一鍵恢復', () => {
  const defaults: AcademyVideoItem[] = [
    {
      id: 'default_1',
      youtubeId: 'TIJtdYjZX1k',
      title: '預設熱身影片',
      channel: '哲睿 Jerry',
    },
  ];

  const prefs = sanitizeUserAcademyVideoPrefs({
    customByPersona: {
      advanced_runner: [
        {
          id: 'custom_1',
          youtubeId: 'https://youtu.be/RRvW_NBtjmo',
          title: '我的收操收藏',
          channel: '哲睿 Jerry',
          isCustom: true,
        },
      ],
    },
    hiddenDefaultIdsByPersona: {
      advanced_runner: ['default_1'],
    },
  });

  const { videos, hiddenDefaultCount } = getVisibleVideosForPersona(
    'advanced_runner',
    defaults,
    prefs
  );

  assert.equal(hiddenDefaultCount, 1);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].youtubeId, 'RRvW_NBtjmo');
  assert.equal(videos[0].isCustom, true);
});
