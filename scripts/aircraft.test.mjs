import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuth, refreshStorageKey } from '../src/auth.ts'
import { createMockAuth, demoEmail, demoPassword } from './mock-auth.mjs'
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
import { createWatchApi, normalizeIcao24, parseWatchItem } from '../src/watchItems.ts'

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
  const minuteLimit = await mockQuestion('현재 항공기는 몇 대?', 'agent-rate-limit')
  assert.equal(minuteLimit.status, 429)
  assert.equal(minuteLimit.body.error.message, 'too many agent requests')
  const dailyLimit = await mockQuestion('현재 항공기는 몇 대?', 'agent-daily-limit')
  assert.equal(dailyLimit.status, 429)
  assert.equal(dailyLimit.body.error.code, 'RATE_LIMITED')
  assert.equal(dailyLimit.body.error.message, 'daily agent request limit exceeded')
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
    answer: data.answer,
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
  assert.equal(parseAiQuery({ claims: [], answer: '  ' }).answer, undefined)
  assert.equal(parseAiQuery({ claims: [], answer: ' 답 ' }).answer, '답')
  assert.throws(() => parseAiQuery({ claims: [], answer: 5 }))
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

test('AI request tells the daily limit apart from other 429 responses', async (t) => {
  let reply = () => new Response(null, { status: 429 })
  t.mock.method(globalThis, 'fetch', async () => reply())
  const controller = new AbortController()
  const ask = async () =>
    (await requestAiQuery('/api/v1/agent/query', '항공기는 몇 대?', controller.signal)).kind
  const limited = (message) =>
    new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message } }), { status: 429 })
  reply = () => limited('daily agent request limit exceeded')
  assert.equal(await ask(), 'dailyLimit')
  reply = () => limited('too many agent requests')
  assert.equal(await ask(), 'limited')
  reply = () => limited('something else')
  assert.equal(await ask(), 'limited')
  reply = () => new Response(null, { status: 429 })
  assert.equal(await ask(), 'limited')
  reply = () => new Response('not json', { status: 429 })
  assert.equal(await ask(), 'limited')
  reply = () => new Response('null', { status: 429 })
  assert.equal(await ask(), 'limited')
  reply = () => Response.json({ error: { message: 5 } }, { status: 429 })
  assert.equal(await ask(), 'limited')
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

function authHarness(options = {}) {
  const clock = { now: 1_000_000 }
  const server = createMockAuth({ now: () => clock.now })
  const calls = []
  const storage = options.storage ?? new Map()
  const fakeFetch = async (url, init = {}) => {
    calls.push(String(url))
    if (options.offline) throw new TypeError('offline')
    const headers = Object.fromEntries(
      Object.entries(init.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
    )
    const result = server.handle(
      init.method ?? 'GET',
      String(url),
      headers,
      init.body ? JSON.parse(init.body) : undefined,
    )
    if (!result) return new Response(null, { status: 404 })
    if (result.status === 204) return new Response(null, { status: 204 })
    return Response.json(result.body, { status: result.status })
  }
  let tail = Promise.resolve()
  const locks = {
    request(_name, callback) {
      const run = tail.then(callback, callback)
      tail = run.catch(() => undefined)
      return run
    },
  }
  const changes = []
  const create = () =>
    createAuth({
      base: '/api/v1',
      fetch: fakeFetch,
      locks,
      now: () => clock.now,
      onChange: (user) => changes.push(user?.email),
      storage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
      },
    })
  return { calls, changes, clock, create, server, storage }
}

test('login keeps only the refresh token in storage and a reload restores the session', async () => {
  const { create, storage } = authHarness()
  const first = create()
  const result = await first.login(' Pilot@Example.test ', demoPassword)
  assert.equal(result.kind, 'ready')
  assert.equal(result.user.displayName, '파일럿')
  assert.equal([...storage.keys()].join(), refreshStorageKey)
  const reloaded = create()
  assert.equal(reloaded.current(), undefined)
  assert.equal((await reloaded.restore()).email, demoEmail)
  assert.notEqual(storage.get(refreshStorageKey), undefined)
})

test('an expired access token is renewed with a rotated refresh token', async () => {
  const { calls, clock, create, storage } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  const before = storage.get(refreshStorageKey)
  const access = await auth.accessToken()
  assert.equal(await auth.accessToken(), access)
  assert.equal(calls.filter((url) => url.endsWith('/auth/refresh')).length, 0)
  clock.now += 900_000
  const renewed = await auth.accessToken()
  assert.ok(renewed && renewed !== access)
  assert.notEqual(storage.get(refreshStorageKey), before)
})

test('simultaneous renewals send one request in a tab and rotate in order across tabs', async () => {
  const { calls, clock, create } = authHarness()
  const tabA = create()
  const tabB = create()
  await tabA.login(demoEmail, demoPassword)
  await tabB.restore()
  clock.now += 900_000
  const same = await Promise.all([tabA.accessToken(), tabA.accessToken()])
  assert.equal(same[0], same[1])
  assert.equal(calls.filter((url) => url.endsWith('/auth/refresh')).length, 2)
  clock.now += 900_000
  const both = await Promise.all([tabA.accessToken(), tabB.accessToken()])
  assert.ok(both[0] && both[1])
  assert.notEqual(tabA.current(), undefined)
  assert.notEqual(tabB.current(), undefined)
})

test('a rejected refresh token clears the session but a network failure keeps it', async () => {
  const offline = { offline: false }
  const harness = authHarness(offline)
  const auth = harness.create()
  await auth.login(demoEmail, demoPassword)
  harness.clock.now += 900_000
  const reload = harness.create()
  offline.offline = true
  assert.equal(await reload.restore(), undefined)
  assert.notEqual(harness.storage.get(refreshStorageKey), undefined)
  offline.offline = false
  harness.storage.set(refreshStorageKey, 'forged')
  harness.changes.length = 0
  assert.equal(await reload.restore(), undefined)
  assert.equal(harness.storage.get(refreshStorageKey), undefined)
  assert.equal(await reload.accessToken(), undefined)
})

test('a replayed refresh token ends the session in every tab', async () => {
  const { clock, create, storage } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  const stolen = storage.get(refreshStorageKey)
  clock.now += 900_000
  await auth.accessToken()
  storage.set(refreshStorageKey, stolen)
  clock.now += 900_000
  assert.equal(await auth.accessToken(), undefined)
  assert.equal(storage.get(refreshStorageKey), undefined)
  assert.equal(auth.current(), undefined)
})

test('signup maps server rejections and logout revokes the stored token', async () => {
  const { create, storage } = authHarness()
  const auth = create()
  assert.equal((await auth.signup('bad', 'long-enough-1', '이름')).kind, 'invalid')
  const short = await auth.signup('new@example.com', 'short', '이름')
  assert.deepEqual([short.kind, short.param], ['invalid', 'password'])
  assert.equal((await auth.signup(demoEmail, 'long-enough-1', '이름')).kind, 'duplicate')
  const created = await auth.signup('New@Example.com', 'long-enough-1', ' 새 사용자 ')
  assert.equal(created.user.email, 'new@example.com')
  assert.equal(created.user.displayName, '새 사용자')
  assert.equal((await auth.login('new@example.com', 'wrong-password')).kind, 'credentials')
  const token = storage.get(refreshStorageKey)
  await auth.logout()
  assert.equal(storage.get(refreshStorageKey), undefined)
  assert.equal(auth.current(), undefined)
  storage.set(refreshStorageKey, token)
  assert.equal(await auth.restore(), undefined)
})

test('another tab signing out clears this tab and signing in restores it', async () => {
  const { create, storage } = authHarness()
  const tabA = create()
  const tabB = create()
  await tabA.login(demoEmail, demoPassword)
  tabB.handleStorage(refreshStorageKey, storage.get(refreshStorageKey))
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(tabB.current()?.email, demoEmail)
  tabB.handleStorage(refreshStorageKey, null)
  assert.equal(tabB.current(), undefined)
  tabB.handleStorage('unrelated', null)
})

test('AI request sends the access token and reports an unauthorized answer', async (t) => {
  let header
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    header = init.headers.Authorization
    return new Response(null, { status: 401 })
  })
  const signal = new AbortController().signal
  const result = await requestAiQuery('/agent/query', '질문', signal, undefined, 'abc')
  assert.equal(header, 'Bearer abc')
  assert.equal(result.kind, 'unauthorized')
  await requestAiQuery('/agent/query', '질문', signal)
  assert.equal(header, undefined)
})

test('AI request reports a forbidden answer', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }))
  const result = await requestAiQuery(
    '/agent/query',
    '질문',
    new AbortController().signal,
    undefined,
    'abc',
  )
  assert.equal(result.kind, 'forbidden')
})

test('mock auth enforces the same rules as the backend', () => {
  const mock = createMockAuth({ now: () => 0 })
  const login = mock.handle(
    'POST',
    '/api/v1/auth/login',
    {},
    { email: demoEmail, password: demoPassword },
  )
  assert.equal(login.status, 200)
  assert.equal(mock.handle('GET', '/api/v1/me', {}).status, 401)
  const me = mock.handle('GET', '/api/v1/me', {
    authorization: 'Bearer ' + login.body.access_token,
  })
  assert.equal(me.body.email, demoEmail)
  assert.equal(mock.handle('POST', '/api/v1/auth/refresh', {}, { refresh_token: 'x' }).status, 401)
  assert.equal(mock.handle('POST', '/api/v1/auth/logout', {}, {}).status, 204)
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

test('updating the display name trims it, refreshes the user, and keeps the email', async () => {
  const { changes, create } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  const result = await auth.updateName('  새 이름  ')
  assert.equal(result.kind, 'ready')
  assert.equal(result.user.displayName, '새 이름')
  assert.equal(result.user.email, demoEmail)
  assert.equal(auth.current().displayName, '새 이름')
  assert.equal(changes.at(-1), demoEmail)
  const reloaded = create()
  assert.equal((await reloaded.restore()).displayName, '새 이름')
})

test('updating the display name rejects empty and overlong names without changing it', async () => {
  const { create } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  assert.deepEqual(await auth.updateName('   '), { kind: 'invalid', param: 'display_name' })
  assert.deepEqual(await auth.updateName('가'.repeat(51)), {
    kind: 'invalid',
    param: 'display_name',
  })
  assert.equal(auth.current().displayName, '파일럿')
  assert.equal((await auth.updateName('가'.repeat(50))).kind, 'ready')
})

test('updating after the access token expired rotates the refresh token first', async () => {
  const { calls, clock, create } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  clock.now += 16 * 60 * 1000
  assert.equal((await auth.updateName('이름')).kind, 'ready')
  assert.ok(calls.includes('/api/v1/auth/refresh'))
})

test('account changes without a session report unauthorized', async () => {
  const { create } = authHarness()
  const auth = create()
  assert.deepEqual(await auth.updateName('이름'), { kind: 'unauthorized' })
  assert.deepEqual(await auth.deleteAccount(demoPassword), { kind: 'unauthorized' })
})

test('deleting the account needs the right password and then ends every credential', async () => {
  const { create, storage } = authHarness()
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  const oldRefresh = storage.get(refreshStorageKey)
  assert.deepEqual(await auth.deleteAccount(''), { kind: 'password' })
  assert.deepEqual(await auth.deleteAccount('wrong-password'), { kind: 'password' })
  assert.equal(auth.current().email, demoEmail)
  assert.notEqual(storage.get(refreshStorageKey), undefined)

  assert.deepEqual(await auth.deleteAccount(demoPassword), { kind: 'ready' })
  assert.equal(auth.current(), undefined)
  assert.equal(storage.get(refreshStorageKey), undefined)
  assert.equal((await auth.login(demoEmail, demoPassword)).kind, 'credentials')

  storage.set(refreshStorageKey, oldRefresh)
  assert.equal(await create().restore(), undefined)
  assert.equal(storage.get(refreshStorageKey), undefined)

  assert.equal((await auth.signup(demoEmail, demoPassword, '새 파일럿')).kind, 'ready')
})

test('deleting the account keeps the session when the server is unreachable', async () => {
  const options = {}
  const { create, storage } = authHarness(options)
  const auth = create()
  await auth.login(demoEmail, demoPassword)
  options.offline = true
  assert.deepEqual(await auth.deleteAccount(demoPassword), { kind: 'unavailable' })
  assert.equal(auth.current().email, demoEmail)
  assert.notEqual(storage.get(refreshStorageKey), undefined)
})

test('watch items: add, list with other members hiding the memo, edit, and delete', async () => {
  const { create } = authHarness()
  const owner = create()
  await owner.login(demoEmail, demoPassword)
  const other = create()
  await other.signup('other@example.com', 'long-enough-1', '다른회원')
  const ownerApi = createWatchApi(owner)
  const otherApi = createWatchApi(other)

  const added = await ownerApi.add('71be1c', '  자주 지나감  ')
  assert.equal(added.kind, 'ready')
  assert.equal(added.value.memo, '자주 지나감')
  assert.equal(added.value.mine, true)
  assert.equal(added.value.authorName, '파일럿')
  assert.equal((await ownerApi.add('71be1c', '')).kind, 'duplicate')
  assert.deepEqual(await ownerApi.add('zzzzzz', ''), { kind: 'invalid', param: 'icao24' })

  const seen = await otherApi.list(false, 0)
  assert.equal(seen.value.length, 1)
  assert.equal(seen.value[0].mine, false)
  assert.equal(seen.value[0].memo, undefined)
  assert.equal((await otherApi.list(true, 0)).value.length, 0)

  assert.equal((await otherApi.updateMemo(added.value.id, 'x')).kind, 'forbidden')
  assert.equal((await otherApi.remove(added.value.id)).kind, 'forbidden')
  const edited = await ownerApi.updateMemo(added.value.id, '')
  assert.equal(edited.kind, 'ready')
  assert.equal(edited.value.memo, undefined)
  assert.equal((await ownerApi.remove(added.value.id)).kind, 'ready')
  assert.equal((await ownerApi.remove(added.value.id)).kind, 'missing')
  assert.equal((await ownerApi.list(false, 0)).value.length, 0)
})

test('watch items without a session report unauthorized', async () => {
  const { create } = authHarness()
  const api = createWatchApi(create())
  assert.deepEqual(await api.list(false, 0), { kind: 'unauthorized' })
})

test('watch item parsing accepts the contract and rejects malformed rows', () => {
  const row = {
    id: 1,
    icao24: '71be1c',
    created_ms: 1,
    updated_ms: 2,
    mine: false,
    author: { id: 3, display_name: '이름' },
  }
  assert.equal(parseWatchItem(row).authorName, '이름')
  assert.throws(() => parseWatchItem({ ...row, icao24: 'ZZZ' }))
  assert.throws(() => parseWatchItem({ ...row, author: undefined }))
  assert.equal(normalizeIcao24(' 71BE1C '), '71be1c')
  assert.equal(normalizeIcao24('71be'), undefined)
})
