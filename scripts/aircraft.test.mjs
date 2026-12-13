import assert from 'node:assert/strict'
import test from 'node:test'
import { loadAircraftCount, mockAircraftRows } from './mock-aircraft.mjs'
import { mockAirportTraffic } from './mock-airport-traffic.mjs'
import { mockEventList } from './mock-events.mjs'
import { eventLabel, parseEvents } from '../src/flightEvents.ts'
import { parseTrack, trackWindow } from '../src/aircraftTrack.ts'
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

test('track range caps requests at 24 hours', () => {
  assert.equal(trackWindow(100_000_000, 25), null)
  assert.deepEqual(trackWindow(100_000_000, 24), { from: 13_600_000, to: 100_000_000 })
})

test('track conversion preserves separate segments and isolated points', () => {
  const track = parseTrack(
    {
      icao24: '71be12',
      simplified: true,
      segments: [
        [
          { lat: 38, lon: 179 },
          { lat: 37, lon: 180 },
        ],
        [{ lat: 37, lon: -180 }],
      ],
    },
    '71be12',
  )
  assert.deepEqual(track, {
    simplified: true,
    paths: [
      [
        [179, 38],
        [180, 37],
      ],
      [[-180, 37]],
    ],
  })
})

test('events sort newest first and preserve an unknown type', () => {
  const early = { event_id: 'early', type: 'TAKEOFF', icao24: '71be12', ts_event_ms: 1 }
  const late = { ...early, event_id: 'late', type: 'FUTURE_TYPE', ts_event_ms: 2 }
  assert.deepEqual(parseEvents({ events: [early, late] }), [late, early])
  assert.equal(eventLabel(late.type), 'FUTURE_TYPE')
})

test('mock event filters constrain type, aircraft and airport', () => {
  const rows = [{ icao24: '71be12', lat: 37.46, lon: 126.44 }]
  const q = new URLSearchParams({ type: 'TAKEOFF', icao24: '71be12', airport: 'RKSI' })
  assert.equal(mockEventList(q, rows).length, 1)
  q.set('airport', 'RKPC')
  assert.deepEqual(mockEventList(q, rows), [])
})

test('airport mock limits movements to its time window and reports counts', () => {
  const rows = [
    { icao24: '71be12', lat: 37.46, lon: 126.44 },
    { icao24: '71be13', lat: 36, lon: 128 },
  ]
  const traffic = mockAirportTraffic('RKSI', 1, rows, 1_800_000)
  assert.deepEqual(traffic.aircraft, [rows[0]])
  assert.deepEqual(traffic.counts, { takeoffs: 1, landings: 0 })
  assert.equal(mockAirportTraffic('TEST', 60, rows), undefined)
})

test('load mock has unique valid aircraft in the initial collection region', () => {
  assert.equal(mockAircraftRows(false).length, 48)
  const rows = mockAircraftRows(true)
  assert.equal(rows.length, loadAircraftCount)
  assert.ok(rows.length > 3000)
  assert.equal(new Set(rows.map((a) => a.icao24)).size, rows.length)
  assert.ok(rows.every((a) => a.lat >= 33 && a.lat <= 39 && a.lon >= 124 && a.lon <= 132))
})
