import { onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { isAircraft, type Bounds, type Observation } from './aircraft'

type Message =
  | {
      type: 'snapshot'
      seq: number
      stream_now_ms: number
      truncated: boolean
      aircraft: unknown[]
    }
  | { type: 'delta'; seq: number; stream_now_ms: number; upsert: unknown[]; remove: string[] }
  | { type: 'error'; code: string }
  | { type: 'pong' }

export const loadMode = import.meta.env.DEV && import.meta.env.MODE === 'load'
export const mockMode = loadMode || import.meta.env.MODE === 'mock'
const maxResults =
  loadMode && new URLSearchParams(location.search).get('limit') === '3000' ? 3000 : 2000
export const apiBase = (import.meta.env.VITE_API_BASE || '/api/v1').replace(/\/$/, '')

export function useAircraftStream() {
  const observations = new Map<string, Observation>()
  const revision = ref(0)
  const status = ref('연결 중')
  const streamTime = ref<number>()
  const lastReceived = ref<number>()
  const truncated = ref(false)
  const selected = shallowRef<Observation>()
  const selectedId = ref<string>()
  const freezeTime = ref<number>()
  let socket: WebSocket | undefined
  let desired: { bbox: Bounds; min_alt_ft?: number } | undefined
  let sent = ''
  let seq: number | undefined
  let awaitingSnapshot = true
  let attempt = 0
  let disposed = false
  let reconnect: number | undefined
  let subscription: number | undefined
  let retry: number | undefined
  let heartbeat: number | undefined
  let pong: number | undefined

  function publish() {
    revision.value++
    selected.value = selectedId.value ? observations.get(selectedId.value) : undefined
  }

  function sendSubscription(force = false) {
    if (!desired || socket?.readyState !== WebSocket.OPEN) return
    const payload = JSON.stringify({ type: 'subscribe', ...desired, max_results: maxResults })
    if (!force && payload === sent) return
    socket.send(payload)
    sent = payload
    awaitingSnapshot = true
    if (status.value !== '서버 준비 중') status.value = '동기화 중'
  }

  function setViewport(bbox: Bounds | null, altitude: number) {
    window.clearTimeout(subscription)
    if (!bbox) {
      window.clearTimeout(retry)
      desired = undefined
      if (sent && socket?.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ type: 'unsubscribe' }))
      sent = ''
      awaitingSnapshot = true
      observations.clear()
      truncated.value = false
      status.value = '수집 범위 밖'
      publish()
      return
    }
    desired = { bbox, min_alt_ft: altitude || undefined }
    subscription = window.setTimeout(() => sendSubscription(), 300)
  }

  function receive(message: Message) {
    if (message.type === 'pong') {
      window.clearTimeout(pong)
      return
    }
    if (!desired) return
    if (message.type === 'error') {
      if (message.code === 'NOT_READY') {
        status.value = '서버 준비 중'
        window.clearTimeout(retry)
        retry = window.setTimeout(() => sendSubscription(true), 2000)
      } else if (message.code === 'INVALID_BBOX') {
        sent = ''
        awaitingSnapshot = seq === undefined
        status.value = '지도 범위 오류'
      }
      return
    }
    if ((message.type !== 'snapshot' && message.type !== 'delta') || !Number.isInteger(message.seq))
      return
    if (seq !== undefined && message.seq <= seq) return
    if (message.type === 'delta' && awaitingSnapshot) return
    if (message.type === 'delta' && seq !== undefined && message.seq !== seq + 1) {
      sendSubscription(true)
      return
    }
    const aircraft = message.type === 'snapshot' ? message.aircraft : message.upsert
    if (!Array.isArray(aircraft) || (message.type === 'delta' && !Array.isArray(message.remove)))
      return
    const received = performance.now()
    if (message.type === 'snapshot') {
      observations.clear()
      truncated.value = message.truncated === true
      awaitingSnapshot = false
      attempt = 0
      freezeTime.value = undefined
      window.clearTimeout(retry)
    } else {
      for (const id of message.remove) observations.delete(id)
    }
    for (const value of aircraft) {
      if (isAircraft(value)) observations.set(value.icao24, { aircraft: value, received })
    }
    seq = message.seq
    streamTime.value = Number.isFinite(message.stream_now_ms) ? message.stream_now_ms : undefined
    lastReceived.value = Date.now()
    status.value = '실시간'
    publish()
  }

  function connect() {
    if (disposed) return
    const url = new URL(import.meta.env.VITE_WS_URL || '/ws/aircraft', location.href)
    if (url.protocol === 'http:') url.protocol = 'ws:'
    if (url.protocol === 'https:') url.protocol = 'wss:'
    const current = new WebSocket(url)
    socket = current
    seq = undefined
    sent = ''
    awaitingSnapshot = true
    current.onopen = () => {
      sendSubscription()
      heartbeat = window.setInterval(() => {
        if (current.readyState !== WebSocket.OPEN || document.hidden) return
        current.send(JSON.stringify({ type: 'ping' }))
        pong = window.setTimeout(() => {
          if (!document.hidden) current.close()
        }, 10000)
      }, 25000)
    }
    current.onmessage = ({ data }) => {
      if (socket !== current || typeof data !== 'string') return
      let message: Message
      try {
        message = JSON.parse(data)
      } catch {
        return
      }
      if (message && typeof message === 'object') receive(message)
    }
    current.onclose = () => {
      window.clearInterval(heartbeat)
      window.clearTimeout(pong)
      window.clearTimeout(retry)
      if (disposed) return
      freezeTime.value ??= performance.now()
      status.value = '재연결 중'
      const delay = Math.min(30000, 1000 * 2 ** attempt++ * (0.85 + Math.random() * 0.3))
      reconnect = window.setTimeout(connect, delay)
    }
  }

  function select(id?: string) {
    selectedId.value = id
    selected.value = id ? observations.get(id) : undefined
  }

  onMounted(connect)
  onUnmounted(() => {
    disposed = true
    for (const timer of [reconnect, subscription, retry, heartbeat, pong])
      window.clearTimeout(timer)
    socket?.close()
  })

  return {
    observations,
    revision,
    status,
    streamTime,
    lastReceived,
    truncated,
    selected,
    selectedId,
    freezeTime,
    setViewport,
    select,
  }
}
