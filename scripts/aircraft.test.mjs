import assert from 'node:assert/strict'
import test from 'node:test'
import { createMockAuth, demoEmail, demoPassword, previewSessionMs } from '../src/mockAuth.ts'
import { claimText } from '../src/aiClaimLabels.ts'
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
import { applyFeedMessage, createFeed } from '../src/aircraftFeed.ts'
import { loadAircraftDetail } from '../src/aircraftDetail.ts'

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
  assert.deepEqual(supported.body.claims, [
    { field: 'aircraft_count', value: 48, source_call_id: 'call_1' },
  ])
  assert.equal(supported.body.status, 'completed')
  assert.ok(supported.body.facts_as_of_stream_ms)
  const unsupported = await mockQuestion('내일 결항하나요?')
  assert.deepEqual(unsupported.body.claims, [])
  assert.equal(unsupported.body.status, 'unverified')
  assert.equal(unsupported.body.facts_as_of_stream_ms, undefined)
  assert.equal((await mockQuestion(' ')).status, 400)
  assert.equal((await mockQuestion('현재 항공기는 몇 대?', 'agent-rate-limit')).status, 429)
  assert.equal((await mockQuestion('현재 항공기는 몇 대?', 'agent-not-ready')).status, 503)
})

test('AI claims show Korean labels for known fields and raw names otherwise', () => {
  assert.equal(claimText({ field: 'aircraft_count', value: 48 }), '추적 중인 항공기 수: 48대')
  assert.equal(claimText({ field: 'alt_baro_ft', value: 30000 }), '기압 고도: 30,000 ft')
  assert.equal(claimText({ field: 'on_ground', value: false }), '지상 여부: 아니요')
  assert.equal(claimText({ field: 'callsign', value: 'KAL132' }), '콜사인: KAL132')
  assert.equal(claimText({ field: 'callsign', value: null }), '콜사인: —')
  assert.equal(claimText({ field: 'unknown_key', value: 7 }), 'unknown_key: 7')
  assert.equal(claimText({ field: 'constructor', value: 1 }), 'constructor: 1')
})

test('AI result preserves verified claims separately from the confidence note', () => {
  const data = {
    status: 'completed',
    answer: '48대가 추적 중입니다.',
    claims: [
      { field: 'aircraft_count', value: 48, source_call_id: 'call_1' },
      { field: 'callsign', value: null, source_call_id: 'call_2' },
    ],
    confidence_note: '모의 데이터',
    facts_as_of_stream_ms: 123,
    tool_calls: [{ call_id: 'call_1', tool: 'count', status: 'ok' }],
    usage: { input_tokens: 1, output_tokens: 1 },
  }
  assert.deepEqual(parseAiQuery(data), {
    claims: [
      { field: 'aircraft_count', value: 48 },
      { field: 'callsign', value: null },
    ],
    confidenceNote: data.confidence_note,
    factsAsOf: 123,
    status: 'completed',
  })
  assert.deepEqual(parseAiQuery({ claims: [] }).claims, [])
  assert.equal(parseAiQuery({ claims: [] }).status, undefined)
  assert.throws(() => parseAiQuery({ claims: ['문자열 사실'] }))
  assert.throws(() => parseAiQuery({ claims: [{ unverified: 1 }] }))
  assert.throws(() => parseAiQuery({ claims: [{ field: 'x', value: { nested: 1 } }] }))
  assert.throws(() => parseAiQuery({ claims: [{ field: 'x', value: Infinity }] }))
  assert.throws(() => parseAiQuery({ claims: [], status: 1 }))
  assert.throws(() => parseAiQuery({ ...data, facts_as_of_stream_ms: '123' }))
})

test('AI request posts the question and distinguishes server errors', async (t) => {
  const payload = { claims: [{ field: 'aircraft_count', value: 1, source_call_id: 'call_1' }] }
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
  status = 404
  assert.equal((await ask()).kind, 'disabled')
  assert.equal(fetch.mock.callCount(), 4)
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

const plane = (icao24, extra = {}) => ({ icao24, lat: 37, lon: 126, ts_event_ms: 1, ...extra })
const snapshot = (seq, aircraft, extra = {}) => ({
  type: 'snapshot',
  seq,
  stream_now_ms: 1000 * seq,
  truncated: false,
  aircraft,
  ...extra,
})
const delta = (seq, upsert = [], remove = []) => ({
  type: 'delta',
  seq,
  stream_now_ms: 1000 * seq,
  upsert,
  remove,
})

test('a snapshot replaces the aircraft and a delta upserts and removes', () => {
  const feed = createFeed()
  assert.equal(
    applyFeedMessage(feed, snapshot(1, [plane('71be01'), plane('71be02')], { truncated: true }), 5),
    'applied',
  )
  assert.deepEqual([...feed.observations.keys()], ['71be01', '71be02'])
  assert.equal(feed.truncated, true)
  assert.equal(feed.observations.get('71be01').received, 5)
  assert.equal(
    applyFeedMessage(
      feed,
      delta(2, [plane('71be03'), plane('71be01', { lat: 38 })], ['71be02']),
      9,
    ),
    'applied',
  )
  assert.deepEqual([...feed.observations.keys()].sort(), ['71be01', '71be03'])
  assert.equal(feed.observations.get('71be01').aircraft.lat, 38)
  assert.equal(feed.seq, 2)
  assert.equal(feed.streamTime, 2000)
  assert.equal(applyFeedMessage(feed, snapshot(3, [plane('71be04')]), 12), 'applied')
  assert.deepEqual([...feed.observations.keys()], ['71be04'])
  assert.equal(feed.truncated, false)
})

test('a delta before the first snapshot is ignored', () => {
  const feed = createFeed()
  assert.equal(applyFeedMessage(feed, delta(1, [plane('71be01')]), 0), 'ignored')
  assert.equal(feed.observations.size, 0)
  assert.equal(feed.seq, undefined)
})

test('duplicate and older seq are ignored', () => {
  const feed = createFeed()
  applyFeedMessage(feed, snapshot(5, [plane('71be01')]), 0)
  applyFeedMessage(feed, delta(6, [plane('71be02')]), 0)
  assert.equal(applyFeedMessage(feed, delta(6, [plane('71be03')]), 0), 'ignored')
  assert.equal(applyFeedMessage(feed, delta(4, [], ['71be01']), 0), 'ignored')
  assert.deepEqual([...feed.observations.keys()].sort(), ['71be01', '71be02'])
  assert.equal(feed.seq, 6)
})

test('a seq gap asks for a resubscribe and leaves the aircraft unchanged', () => {
  const feed = createFeed()
  applyFeedMessage(feed, snapshot(1, [plane('71be01')]), 0)
  assert.equal(applyFeedMessage(feed, delta(3, [plane('71be02')], ['71be01']), 0), 'resync')
  assert.deepEqual([...feed.observations.keys()], ['71be01'])
  assert.equal(feed.seq, 1)
})

test('after a new subscription deltas wait for the next snapshot', () => {
  const feed = createFeed()
  applyFeedMessage(feed, snapshot(1, [plane('71be01')]), 0)
  feed.awaitingSnapshot = true
  assert.equal(applyFeedMessage(feed, delta(2, [plane('71be02')]), 0), 'ignored')
  assert.equal(applyFeedMessage(feed, snapshot(3, [plane('71be05')]), 0), 'applied')
  assert.equal(applyFeedMessage(feed, delta(4, [plane('71be06')]), 0), 'applied')
  assert.deepEqual([...feed.observations.keys()].sort(), ['71be05', '71be06'])
})

test('malformed feed messages and invalid aircraft are skipped', () => {
  const feed = createFeed()
  assert.equal(applyFeedMessage(feed, { type: 'snapshot', seq: '1', aircraft: [] }, 0), 'ignored')
  assert.equal(applyFeedMessage(feed, { type: 'snapshot', seq: 1, aircraft: 'x' }, 0), 'ignored')
  applyFeedMessage(feed, snapshot(1, [plane('71be01')]), 0)
  assert.equal(
    applyFeedMessage(feed, { type: 'delta', seq: 2, upsert: [], remove: 'x' }, 0),
    'ignored',
  )
  assert.equal(
    applyFeedMessage(
      feed,
      delta(2, [plane('zzzzzz'), plane('71be02', { lat: 99 }), plane('71be03')]),
      0,
    ),
    'applied',
  )
  assert.deepEqual([...feed.observations.keys()].sort(), ['71be01', '71be03'])
})

const abortable = (signal) =>
  new Promise((_, reject) =>
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
  )
const reply = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status }))

test('detail request maps the response status to a notice', async () => {
  const signal = new AbortController().signal
  const ask = (status, body = {}) =>
    loadAircraftDetail('/api/v1', '71be01', signal, () => reply(status, body))
  assert.deepEqual(await ask(404), { notice: '현재 추적 정보 없음' })
  assert.deepEqual(await ask(503), { notice: '서버 준비 중' })
  assert.deepEqual(await ask(500), { notice: '상세 정보를 불러오지 못했습니다.' })
  assert.deepEqual(await ask(200, plane('71be02')), { notice: '상세 정보를 불러오지 못했습니다.' })
  assert.deepEqual(await ask(200, plane('71be01')), { aircraft: plane('71be01') })
})

test('a detail response that arrives after the selection changed is dropped', async () => {
  const first = new AbortController()
  const late = loadAircraftDetail('/api/v1', '71be01', first.signal, async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
    return new Response(JSON.stringify(plane('71be01')))
  })
  first.abort()
  assert.equal(await late, undefined)
  const failed = new AbortController()
  const pending = loadAircraftDetail('/api/v1', '71be01', failed.signal, (_, { signal }) =>
    abortable(signal),
  )
  failed.abort()
  assert.equal(await pending, undefined)
})

test('only the latest selection reports its detail', async () => {
  const first = new AbortController()
  const second = new AbortController()
  const slow = loadAircraftDetail('/api/v1', '71be01', first.signal, async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
    return new Response('{}', { status: 503 })
  })
  const fast = loadAircraftDetail('/api/v1', '71be02', second.signal, () =>
    reply(200, plane('71be02')),
  )
  first.abort()
  assert.deepEqual(await fast, { aircraft: plane('71be02') })
  assert.equal(await slow, undefined)
})
