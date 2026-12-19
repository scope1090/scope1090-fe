export interface Aircraft {
  icao24: string
  callsign?: string
  lat: number
  lon: number
  track_deg?: number
  gs_kt?: number
  alt_baro_ft?: number
  alt_geom_ft?: number
  vrate_fpm?: number
  on_ground?: boolean
  squawk?: string
  phase?: string
  ts_event_ms: number
  source?: string
  age_sec?: number
  stale?: boolean
  quality?: string
}

export interface Bounds {
  min_lat: number
  min_lon: number
  max_lat: number
  max_lon: number
}

export interface Observation {
  aircraft: Aircraft
  received: number
}

export const coverage: Bounds = { min_lat: 33, min_lon: 124, max_lat: 39, max_lon: 132 }

export function intersect(bounds: Bounds): Bounds | null {
  const clipped = {
    min_lat: Math.max(bounds.min_lat, coverage.min_lat),
    max_lat: Math.min(bounds.max_lat, coverage.max_lat),
    min_lon: Math.max(bounds.min_lon, coverage.min_lon),
    max_lon: Math.min(bounds.max_lon, coverage.max_lon),
  }
  return clipped.min_lat < clipped.max_lat && clipped.min_lon < clipped.max_lon ? clipped : null
}

export function isAircraft(value: unknown): value is Aircraft {
  if (!value || typeof value !== 'object') return false
  const a = value as Partial<Aircraft>
  return (
    typeof a.icao24 === 'string' &&
    /^[0-9a-f]{6}$/.test(a.icao24) &&
    typeof a.lat === 'number' &&
    Math.abs(a.lat) <= 90 &&
    typeof a.lon === 'number' &&
    Math.abs(a.lon) <= 180 &&
    Number.isFinite(a.ts_event_ms)
  )
}

export function position({ aircraft: a, received }: Observation, now: number): [number, number] {
  if (
    a.stale ||
    a.on_ground ||
    typeof a.gs_kt !== 'number' ||
    a.gs_kt <= 0 ||
    typeof a.track_deg !== 'number'
  )
    return [a.lon, a.lat]
  const distance = ((a.gs_kt * 1852) / 3600) * Math.min(10, Math.max(0, (now - received) / 1000))
  const radians = Math.PI / 180
  const heading = a.track_deg * radians
  return [
    a.lon + (distance * Math.sin(heading)) / (111320 * Math.cos(a.lat * radians)),
    a.lat + (distance * Math.cos(heading)) / 111320,
  ]
}
