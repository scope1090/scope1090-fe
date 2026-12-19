import assert from 'node:assert/strict'
import test from 'node:test'
import { createMockAuth, demoEmail, demoPassword, previewSessionMs } from '../src/mockAuth.ts'
import { parseAiQuery, requestAiQuery } from '../src/aiQuery.ts'
import { Readable } from 'node:stream'
import { handleMockAgent } from './mock-agent.mjs'
import { loadAircraftCount, mockAircraftRows } from './mock-aircraft.mjs'
import { mockAirportTraffic } from './mock-airport-traffic.mjs'
import { mockEventList } from './mock-events.mjs'
import { parseAirportTraffic } from '../src/airportTraffic.ts'
import { sourceCredits } from '../src/sourceCredits.ts'
import { eventLabel, parseEvents } from '../src/flightEvents.ts'
import { parseTrack, trackNotice, trackWindow } from '../src/aircraftTrack.ts'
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

test('track notice explains empty and single-point tracks', () => {
  assert.equal(trackNotice([]), '이 기간의 항적이 없습니다.')
  assert.equal(trackNotice([[[127, 35]]]), '표시할 항적이 부족합니다.')
  assert.equal(
    trackNotice([
      [[127, 35]],
      [
        [127, 35],
        [128, 36],
      ],
    ]),
    '',
  )
})

test('source credits link adsb.fi and mark adsb.lol records with their license', () => {
  assert.deepEqual(
    sourceCredits(['adsb_fi', undefined, 'unknown']).map((c) => c.name),
    ['adsb.fi'],
  )
  const credits = sourceCredits(['replay', 'adsb_lol', 'adsb_fi'])
  assert.deepEqual(
    credits.map((c) => c.name),
    ['adsb.fi', 'adsb.lol'],
  )
  assert.equal(credits[0].href, 'https://adsb.fi')
  assert.equal(credits[1].license?.name, 'ODbL 1.0')
  assert.deepEqual(sourceCredits([]), [])
})

test('airport traffic accepts both singular and plural count names', () => {
  const base = { aircraft: [], events: [] }
  assert.deepEqual(parseAirportTraffic({ ...base, counts: { takeoff: 2, landing: 1 } }).counts, {
    takeoffs: 2,
    landings: 1,
  })
  assert.deepEqual(parseAirportTraffic({ ...base, counts: { takeoffs: 3, landings: 0 } }).counts, {
    takeoffs: 3,
    landings: 0,
  })
  assert.equal(parseAirportTraffic({ ...base, counts: { aircraft: 20 } }).counts, undefined)
})

test('load mock has unique valid aircraft in the initial collection region', () => {
  assert.equal(mockAircraftRows(false).length, 48)
  const rows = mockAircraftRows(true)
  assert.equal(rows.length, loadAircraftCount)
  assert.ok(rows.length > 3000)
  assert.equal(new Set(rows.map((a) => a.icao24)).size, rows.length)
  assert.ok(rows.every((a) => a.lat >= 33 && a.lat <= 39 && a.lon >= 124 && a.lon <= 132))
})

async function mockQuestion(question, scenario) {
  const req = Readable.from([Buffer.from(JSON.stringify({ question }))])
  req.method = 'POST'
  return new Promise((resolve) => {
    void handleMockAgent(req, {}, 48, scenario, (_, status, body) => resolve({ status, body }))
  })
}

test('agent mock grounds known counts and leaves unsupported questions unverified', async () => {
  const supported = await mockQuestion('현재 추적 중인 항공기는 몇 대야?')
  assert.equal(supported.status, 200)
  assert.match(supported.body.claims[0], /48대/)
  assert.ok(supported.body.facts_as_of_stream_ms)
  const unsupported = await mockQuestion('내일 결항하나요?')
  assert.deepEqual(unsupported.body.claims, [])
  assert.equal(unsupported.body.facts_as_of_stream_ms, undefined)
  assert.equal((await mockQuestion(' ')).status, 400)
  assert.equal((await mockQuestion('현재 항공기는 몇 대?', 'agent-rate-limit')).status, 429)
  assert.equal((await mockQuestion('현재 항공기는 몇 대?', 'agent-not-ready')).status, 503)
})

test('AI result preserves verified claims separately from the confidence note', () => {
  const data = {
    claims: ['48대가 추적 중입니다.'],
    confidence_note: '모의 데이터',
    facts_as_of_stream_ms: 123,
  }
  assert.deepEqual(parseAiQuery(data), {
    claims: data.claims,
    confidenceNote: data.confidence_note,
    factsAsOf: 123,
  })
  assert.deepEqual(parseAiQuery({ claims: [] }).claims, [])
  assert.throws(() => parseAiQuery({ claims: [{ unverified: 1 }] }))
  assert.throws(() => parseAiQuery({ ...data, facts_as_of_stream_ms: '123' }))
})

test('AI request posts the question and distinguishes server errors', async (t) => {
  const payload = { claims: ['확인된 사실'] }
  let status = 200
  const fetch = t.mock.method(globalThis, 'fetch', async (_, init) => {
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), { question: '항공기는 몇 대?' })
    return Response.json(payload, { status })
  })
  const controller = new AbortController()
  const ask = () => requestAiQuery('/api/v1/agent/query', ' 항공기는 몇 대? ', controller.signal)
  assert.equal((await ask()).kind, 'ready')
  status = 429
  assert.equal((await ask()).kind, 'limited')
  status = 503
  assert.equal((await ask()).kind, 'unavailable')
  assert.equal(fetch.mock.callCount(), 3)
  assert.equal((await requestAiQuery('/agent/query', ' ', controller.signal)).kind, 'invalid')
})

test('AI request distinguishes its deadline from user cancellation', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    (_, { signal }) =>
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error('Test fallback deadline')), 250)
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer)
            reject(signal.reason)
          },
          { once: true },
        )
      }),
  )
  const timeout = await requestAiQuery('/agent/query', '질문', new AbortController().signal, 5)
  assert.equal(timeout.kind, 'timeout')
  const controller = new AbortController()
  const pending = requestAiQuery('/agent/query', '질문', controller.signal)
  controller.abort()
  assert.equal((await pending).kind, 'cancelled')
})

test('auth preview supports a test-only account lifecycle and expires its session', () => {
  let now = 0
  const auth = createMockAuth(() => now)
  assert.equal(auth.register('person@example.com', demoPassword).kind, 'invalid')
  assert.equal(auth.register(demoEmail, demoPassword).kind, 'duplicate')
  assert.equal(auth.register('TEST@example.test', demoPassword).kind, 'ready')
  assert.equal(auth.current().email, 'test@example.test')
  now += 1000
  assert.equal(auth.refresh().session.expiresAt, now + previewSessionMs)
  auth.logout()
  assert.equal(auth.current(), undefined)
  assert.equal(auth.login('test@example.test', demoPassword).kind, 'ready')
  now += previewSessionMs
  assert.equal(auth.current(), undefined)
  assert.equal(auth.refresh().kind, 'expired')
})

test('auth preview distinguishes bad credentials and a temporary rate limit', () => {
  let now = 0
  const auth = createMockAuth(() => now)
  for (let index = 0; index < 4; index++)
    assert.equal(auth.login(demoEmail, 'wrong').kind, 'credentials')
  assert.equal(auth.login(demoEmail, 'wrong').kind, 'limited')
  assert.equal(auth.login(demoEmail, demoPassword).kind, 'limited')
  now += 30_000
  assert.equal(auth.login(demoEmail, demoPassword).kind, 'ready')
})
