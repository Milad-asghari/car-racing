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

test('track builds a closed, non-degenerate widened mountain circuit', () => {
  assert.equal(track.samples.length, 480);
  assert.ok(track.length > 1000 && track.length < 2500, `Expected length 1000..2500m, got ${track.length}`);
  assert.equal(track.halfWidth, ROAD_HALF_WIDTH);
  assert.ok(track.halfWidth >= 9.0, `Expected widened road halfWidth >= 9.0m, got ${track.halfWidth}`);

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

test('all five diverse maps build valid loops with varied lengths and gap launch ramps', async () => {
  const { TRACK_MAPS } = await import('./types');
  assert.equal(TRACK_MAPS.length, 5);
  let hasShort = false;
  let hasLong = false;

  for (const mapSpec of TRACK_MAPS) {
    const t = buildTrackData(480, mapSpec.id);
    assert.equal(t.samples.length, 480);
    assert.ok(t.halfWidth >= 9.0, `Expected widened road on ${mapSpec.id}`);
    assert.ok(t.ramps.length >= 2, `Expected ramps on ${mapSpec.id}`);
    assert.ok(t.nitroPads.length >= 4, `Expected nitro pads on ${mapSpec.id}`);

    if (t.length < 1000) hasShort = true;
    if (t.length > 1800) hasLong = true;

    if (mapSpec.hasJumpGaps) {
      assert.ok(t.gaps.length >= 1, `Expected jump gap(s) on ${mapSpec.id}`);
      for (const gap of t.gaps) {
        const launch = t.ramps.find((r) => r.isGapLaunch && Math.abs(signedTrackDelta(r.s, gap.s, t.length)) < 30);
        assert.ok(launch, `Expected aligned launch ramp before gap ${gap.label} on ${mapSpec.id}`);
      }
    }

    const s0 = sampleTrackAt(t, 0);
    const sEnd = sampleTrackAt(t, t.length - 0.1);
    const gap = Math.hypot(s0.pos.x - sEnd.pos.x, s0.pos.y - sEnd.pos.y, s0.pos.z - sEnd.pos.z);
    assert.ok(gap < 0.6, `Seam gap too large on ${mapSpec.id}: ${gap}`);
  }

  assert.ok(hasShort, 'Expected at least one short circuit (< 1000m)');
  assert.ok(hasLong, 'Expected at least one long/endurance circuit (> 1800m)');
});
