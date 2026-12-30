import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROAD_HALF_WIDTH,
  buildTrackData,
  projectPointOntoTrack,
  sampleTrackAt,
  signedTrackDelta,
  wrapS,
} from './track';

const track = buildTrackData(480);

test('track builds a closed, non-degenerate mountain circuit', () => {
  assert.equal(track.samples.length, 480);
  assert.ok(track.length > 1000 && track.length < 2500, `Expected length 1000..2500m, got ${track.length}`);
  assert.equal(track.halfWidth, ROAD_HALF_WIDTH);

  const first = sampleTrackAt(track, 0);
  const almostEnd = sampleTrackAt(track, track.length - 0.1);
  const seamGap = Math.hypot(
    first.pos.x - almostEnd.pos.x,
    first.pos.y - almostEnd.pos.y,
    first.pos.z - almostEnd.pos.z,
  );
  assert.ok(seamGap < 0.5, `Loop seam gap too large: ${seamGap}`);
});

test('track has realistic elevation changes across the mountain pass', () => {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of track.samples) {
    if (s.pos.y < minY) minY = s.pos.y;
    if (s.pos.y > maxY) maxY = s.pos.y;
  }
  assert.ok(maxY - minY > 18, `Expected >= 18m elevation climb, got ${maxY - minY}`);
});

test('projection accurately recovers arc-length and signed lateral offset', () => {
  const sTarget = track.length * 0.35;
  const sample = sampleTrackAt(track, sTarget);
  const lateralOffset = 3.2;
  const wx = sample.pos.x + sample.right.x * lateralOffset;
  const wz = sample.pos.z + sample.right.z * lateralOffset;

  const proj = projectPointOntoTrack(track, wx, wz, sTarget);
  assert.ok(Math.abs(signedTrackDelta(sTarget, proj.s, track.length)) < 1.0);
  assert.ok(Math.abs(proj.lateral - lateralOffset) < 0.25);
});

test('wrapS and signedTrackDelta wrap cleanly around loop seam', () => {
  assert.equal(wrapS(-5, 100), 95);
  assert.equal(wrapS(105, 100), 5);
  assert.equal(signedTrackDelta(95, 5, 100), 10);
  assert.equal(signedTrackDelta(5, 95, 100), -10);
});
