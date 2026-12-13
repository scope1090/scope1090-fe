import assert from 'node:assert/strict'
import test from 'node:test'
import { intersect, isAircraft, position } from '../src/aircraft.ts'

test('viewport clips to collection bounds and excludes disjoint areas', () => {
  assert.deepEqual(intersect({ min_lat: 31, max_lat: 36, min_lon: 123, max_lon: 129 }), {
    min_lat: 33,
    max_lat: 36,
    min_lon: 124,
    max_lon: 129,
  })
  assert.equal(intersect({ min_lat: 40, max_lat: 45, min_lon: 124, max_lon: 132 }), null)
})

test('an observation with missing optional fields is valid', () => {
  assert.ok(isAircraft({ icao24: '71be12', lat: 37, lon: 126, ts_event_ms: 1 }))
  assert.ok(!isAircraft({ icao24: '71be12', lat: 91, lon: 126, ts_event_ms: 1 }))
})

test('northbound positions extrapolate at most ten seconds', () => {
  const observation = {
    aircraft: { icao24: '71be12', lat: 37, lon: 126, ts_event_ms: 1, gs_kt: 300, track_deg: 0 },
    received: 1000,
  }
  const ten = position(observation, 11000)
  assert.equal(ten[0], 126)
  assert.ok(ten[1] > 37)
  assert.deepEqual(position(observation, 21000), ten)
  assert.deepEqual(
    position({ ...observation, aircraft: { ...observation.aircraft, stale: true } }, 11000),
    [126, 37],
  )
})
