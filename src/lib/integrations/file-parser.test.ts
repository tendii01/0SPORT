import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatTimestampToLocalDate,
  parseWearableActivityFile,
} from './file-parser.ts';

const SAMPLE_GARMIN_TCX = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Id>2026-12-02T06:30:00Z</Id>
      <Lap StartTime="2026-12-02T06:30:00Z">
        <TotalTimeSeconds>1800</TotalTimeSeconds>
        <DistanceMeters>5000</DistanceMeters>
        <AverageHeartRateBpm><Value>148</Value></AverageHeartRateBpm>
      </Lap>
      <Lap StartTime="2026-12-02T07:00:00Z">
        <TotalTimeSeconds>1800</TotalTimeSeconds>
        <DistanceMeters>5000</DistanceMeters>
        <AverageHeartRateBpm><Value>156</Value></AverageHeartRateBpm>
      </Lap>
      <Creator><Name>Garmin Forerunner 265</Name></Creator>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

const SAMPLE_COROS_TCX = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="Running">
      <Id>2026-12-02T22:00:00Z</Id>
      <Lap StartTime="2026-12-02T22:00:00Z">
        <TotalTimeSeconds>2400</TotalTimeSeconds>
        <DistanceMeters>8000</DistanceMeters>
        <AverageHeartRateBpm><Value>155</Value></AverageHeartRateBpm>
      </Lap>
      <Creator><Name>COROS PACE 3</Name></Creator>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

const SAMPLE_COROS_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="COROS PACE 3" version="1.1">
  <trk>
    <name>河濱輕鬆跑</name>
    <trkseg>
      <trkpt lat="25.0400" lon="121.5600">
        <time>2026-12-03T06:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>142</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="25.0445" lon="121.5600">
        <time>2026-12-03T06:03:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>146</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="25.0490" lon="121.5600">
        <time>2026-12-03T06:06:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

test('Garmin TCX 解析：正確計算總里程、時間、配速與加權平均心率', () => {
  const result = parseWearableActivityFile('garmin-10k.tcx', SAMPLE_GARMIN_TCX);
  assert.equal(result.source, 'garmin');
  assert.equal(result.workoutDate, '2026-12-02');
  assert.equal(result.distanceKm, 10);
  assert.equal(result.durationMinutes, 60);
  assert.equal(result.avgPaceSecPerKm, 360); // 6'00"/km
  assert.equal(result.avgHeartRate, 152);
});

test('COROS GPX 解析：正確識別 COROS 裝置、計算 Haversine 距離與平均心率', () => {
  const result = parseWearableActivityFile('coros-run.gpx', SAMPLE_COROS_GPX);
  assert.equal(result.source, 'coros');
  assert.equal(result.workoutDate, '2026-12-03');
  assert.equal(result.durationMinutes, 6);
  assert.ok(result.distanceKm !== null && result.distanceKm > 0.9 && result.distanceKm < 1.1);
  assert.equal(result.avgHeartRate, 146);
});

test('UTC 時間轉台灣本地日期：早上 06:00 (前一日 22:00Z) 正確顯示為當日而非前一天', () => {
  const taipeiDate = formatTimestampToLocalDate(
    '2026-12-02T22:00:00Z',
    'Asia/Taipei'
  );
  assert.equal(taipeiDate, '2026-12-03');
});

test('COROS TCX 解析：即使帶有 garmin.com XML Schema 命名空間仍正確辨識為 COROS', () => {
  const result = parseWearableActivityFile('activity_12345.tcx', SAMPLE_COROS_TCX);
  assert.equal(result.source, 'coros');
  assert.ok(result.notes.includes('COROS TCX'));
  assert.equal(result.distanceKm, 8);
  assert.equal(result.durationMinutes, 40);
});
