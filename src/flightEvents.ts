export const eventLabels = {
  TAKEOFF: '이륙',
  LANDING: '착륙',
  AIRPORT_ENTER: '공항 구역 진입',
  AIRPORT_EXIT: '공항 구역 이탈',
  EMERGENCY_SQUAWK: '비상 스쿼크',
  RAPID_DESCENT: '급강하',
  SIGNAL_LOST: '신호 소실',
}

export interface FlightEvent {
  event_id: string
  type: string
  icao24: string
  callsign?: string
  airport_icao?: string
  ts_event_ms: number
  lat?: number
  lon?: number
  details?: Record<string, unknown>
}

export function eventLabel(type: string) {
  return Object.hasOwn(eventLabels, type) ? eventLabels[type as keyof typeof eventLabels] : type
}

export function isFlightEvent(value: unknown): value is FlightEvent {
  if (!value || typeof value !== 'object') return false
  const event = value as Partial<FlightEvent>
  return (
    typeof event.event_id === 'string' &&
    typeof event.type === 'string' &&
    typeof event.icao24 === 'string' &&
    /^[0-9a-f]{6}$/.test(event.icao24) &&
    typeof event.ts_event_ms === 'number' &&
    Number.isFinite(event.ts_event_ms) &&
    Math.abs(event.ts_event_ms) <= 8.64e15
  )
}

export function parseEvents(value: unknown) {
  const rows = Array.isArray(value) ? value : (value as { events?: unknown } | null)?.events
  if (!Array.isArray(rows) || !rows.every(isFlightEvent)) throw new Error('Invalid event list')
  return [...rows].sort((a, b) => b.ts_event_ms - a.ts_event_ms)
}

const time = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'medium',
  timeStyle: 'medium',
})

export function eventTime(timestamp: number) {
  return time.format(timestamp) + ' KST'
}
