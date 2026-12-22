import http from 'node:http'
import { handleMockAgent } from './mock-agent.mjs'
import { mockAircraftRows } from './mock-aircraft.mjs'
import { mockEventList } from './mock-events.mjs'
import { mockAirportTraffic } from './mock-airport-traffic.mjs'
import { createMockAuth } from './mock-auth.mjs'
import { WebSocketServer, WebSocket } from 'ws'

const scenario = process.env.SCOPE_MOCK_SCENARIO
const started = Date.now()
const rows = mockAircraftRows(process.argv.includes('--load'))
const auth = createMockAuth({ accessTtlSec: Number(process.env.SCOPE_MOCK_ACCESS_TTL_SEC) || 900 })

function aircraft() {
  const now = Date.now()
  const distance = ((now - started) / 1000) % 90
  return rows.map((row) => ({
    ...row,
    lat:
      row.lat +
      (row.stale ? 0 : Math.cos(((row.track_deg ?? 0) * Math.PI) / 180) * distance * 0.002),
    lon:
      row.lon +
      (row.stale ? 0 : Math.sin(((row.track_deg ?? 0) * Math.PI) / 180) * distance * 0.002),
    age_sec: row.stale ? 65 : 0,
    ts_event_ms: now - (row.stale ? 65000 : 0),
  }))
}

function filter(bounds, altitude = 0) {
  return aircraft().filter(
    (a) =>
      a.lat >= bounds.min_lat &&
      a.lat <= bounds.max_lat &&
      a.lon >= bounds.min_lon &&
      a.lon <= bounds.max_lon &&
      (!altitude || (a.alt_baro_ft ?? -1) >= altitude),
  )
}

function valid(bounds) {
  return (
    bounds &&
    [bounds.min_lat, bounds.max_lat, bounds.min_lon, bounds.max_lon].every(Number.isFinite) &&
    bounds.min_lat < bounds.max_lat &&
    bounds.min_lon < bounds.max_lon
  )
}

function response(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

async function handleAuth(req, res, url) {
  const body = ['POST', 'PATCH', 'DELETE'].includes(req.method) ? await readBody(req) : undefined
  const result = auth.handle(req.method, url.pathname + url.search, req.headers, body)
  if (!result) return response(res, 404, { error: { code: 'NOT_FOUND', message: 'NOT_FOUND' } })
  if (result.status === 204) {
    res.writeHead(204)
    return res.end()
  }
  response(res, result.status, result.body)
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const failure = (status, code) => response(res, status, { error: { code, message: code } })
  if (
    url.pathname === '/api/v1/me' ||
    url.pathname.startsWith('/api/v1/auth/') ||
    url.pathname.startsWith('/api/v1/watch-items')
  ) {
    void handleAuth(req, res, url)
    return
  }
  if (scenario === 'not-ready' && Date.now() - started < 8000) return failure(503, 'NOT_READY')
  if (url.pathname === '/api/v1/agent/query') {
    void handleMockAgent(req, res, rows.length, scenario, response)
    return
  }
  if (url.pathname === '/api/v1/events') {
    const events = mockEventList(url.searchParams, aircraft())
    if (!events) return failure(400, 'INVALID_PARAMETER')
    return response(res, 200, { events })
  }
  const airport = /^\/api\/v1\/airports\/([A-Z]{4})\/traffic$/.exec(url.pathname)
  if (airport) {
    const minutes = Number(url.searchParams.get('window_min') ?? 60)
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440)
      return failure(400, 'INVALID_PARAMETER')
    const traffic = mockAirportTraffic(airport[1], minutes, aircraft())
    if (!traffic) return failure(404, 'NOT_FOUND')
    return response(res, 200, traffic)
  }
  if (url.pathname === '/api/v1/status')
    return response(res, 200, { ready: true, stream_now_ms: Date.now(), count: rows.length })
  if (url.pathname === '/api/v1/aircraft') {
    const keys = ['min_lat', 'min_lon', 'max_lat', 'max_lon']
    const bounds = Object.fromEntries(
      keys.map((key) => [key, url.searchParams.has(key) ? Number(url.searchParams.get(key)) : NaN]),
    )
    if (!valid(bounds)) return failure(400, 'INVALID_BBOX')
    const matches = filter(bounds, Number(url.searchParams.get('min_alt_ft')))
    const limit = Math.min(5000, Math.max(1, Number(url.searchParams.get('limit') || 1000)))
    const data = matches.slice(0, limit)
    return response(res, 200, {
      stream_now_ms: Date.now(),
      count: data.length,
      truncated: data.length < matches.length,
      aircraft: data,
    })
  }
  if (url.pathname === '/api/v1/aircraft/search') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase()
    if (q.length < 2 || q.length > 8) return failure(400, 'INVALID_PARAMETER')
    const matches = aircraft().filter(
      (a) => a.icao24.startsWith(q) || a.callsign?.toLowerCase().startsWith(q),
    )
    return response(res, 200, { aircraft: matches.slice(0, 20) })
  }
  const trackMatch = /^\/api\/v1\/aircraft\/([0-9a-f]{6})\/track$/.exec(url.pathname)
  if (trackMatch) {
    const a = aircraft().find((item) => item.icao24 === trackMatch[1])
    if (!a) return failure(404, 'NOT_FOUND')
    const from = Number(url.searchParams.get('from_ms'))
    const to = Number(url.searchParams.get('to_ms'))
    const max = Number(url.searchParams.get('max_points') || 2000)
    if (
      !url.searchParams.has('from_ms') ||
      !Number.isSafeInteger(from) ||
      !Number.isSafeInteger(to) ||
      from < 0 ||
      from >= to ||
      to - from > 86_400_000 ||
      !Number.isSafeInteger(max) ||
      max < 1
    )
      return failure(400, 'INVALID_PARAMETER')
    const original = Math.max(2, Math.ceil((to - from) / 120_000))
    const count = Math.min(original, max)
    const heading = ((a.track_deg ?? 42) * Math.PI) / 180
    const segment = Array.from({ length: count }, (_, i) => {
      const fraction = count === 1 ? 1 : i / (count - 1)
      const distance = (1 - fraction) * 1.1
      return {
        ts_event_ms: Math.round(from + fraction * (to - from)),
        lat: a.lat - Math.cos(heading) * distance,
        lon: a.lon - Math.sin(heading) * distance + Math.sin(fraction * Math.PI) * 0.12,
      }
    })
    return response(res, 200, {
      icao24: a.icao24,
      from_ms: from,
      to_ms: to,
      original_count: original,
      simplified: count < original,
      segments: [segment],
    })
  }
  const item = aircraft().find((a) => url.pathname === '/api/v1/aircraft/' + a.icao24)
  if (item) return response(res, 200, item)
  return failure(404, 'NOT_FOUND')
})

const wss = new WebSocketServer({ server, path: '/ws/aircraft' })
let triggered = false
wss.on('connection', (socket) => {
  let seq = 0
  let subscription
  let ids = new Set()
  let deltaCount = 0
  const send = (data) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  const visible = () => {
    const all = filter(subscription.bbox, subscription.min_alt_ft)
    const matches = all.slice(0, scenario === 'truncated' ? 10 : subscription.max_results)
    return { aircraft: matches, truncated: matches.length < all.length }
  }
  socket.on('message', (raw) => {
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      return
    }
    if (!data || typeof data !== 'object') return
    if (data.type === 'ping') return send({ type: 'pong' })
    if (data.type === 'unsubscribe') {
      subscription = undefined
      return
    }
    if (data.type !== 'subscribe') return
    if (!valid(data.bbox)) return send({ type: 'error', code: 'INVALID_BBOX' })
    if (scenario === 'not-ready' && Date.now() - started < 8000)
      return send({ type: 'error', code: 'NOT_READY' })
    subscription = { ...data, max_results: Math.max(1, Math.min(3000, data.max_results || 2000)) }
    const snapshot = visible()
    ids = new Set(snapshot.aircraft.map((a) => a.icao24))
    send({ type: 'snapshot', seq: ++seq, stream_now_ms: Date.now(), ...snapshot })
  })
  const interval = setInterval(() => {
    if (!subscription) return
    deltaCount++
    if (!triggered && deltaCount === 3 && ['gap', 'disconnect'].includes(scenario)) {
      triggered = true
      if (scenario === 'disconnect') {
        socket.close(1012)
        return
      }
      seq++
    }
    const { aircraft: upsert } = visible()
    const next = new Set(upsert.map((a) => a.icao24))
    const remove = [...ids].filter((id) => !next.has(id))
    ids = next
    if (upsert.length || remove.length)
      send({ type: 'delta', seq: ++seq, stream_now_ms: Date.now(), upsert, remove })
  }, 1000)
  socket.on('close', () => clearInterval(interval))
})
server.listen(8089, '127.0.0.1', () => console.log('Mock ADS-B API on http://127.0.0.1:8089'))
