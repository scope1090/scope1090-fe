import { mockEvents } from './mock-events.mjs'

const airports = {
  RKSI: [37.46, 126.44],
  RKSS: [37.56, 126.8],
  RKPC: [33.51, 126.49],
  RKPK: [35.18, 128.94],
  RKTN: [35.89, 128.66],
  RKJJ: [35.13, 126.81],
}

export function mockAirportTraffic(icao, minutes, rows, now = Date.now()) {
  if (!Object.hasOwn(airports, icao)) return undefined
  const [lat, lon] = airports[icao]
  const aircraft = rows
    .filter((a) => Math.hypot(a.lat - lat, (a.lon - lon) * Math.cos((lat * Math.PI) / 180)) <= 0.5)
    .sort((a, b) => a.icao24.localeCompare(b.icao24))
  const events = mockEvents(rows, now).filter(
    (event) =>
      event.airport_icao === icao &&
      event.ts_event_ms >= now - minutes * 60_000 &&
      (event.type === 'TAKEOFF' || event.type === 'LANDING'),
  )
  return {
    aircraft,
    events,
    counts: {
      takeoffs: events.filter((event) => event.type === 'TAKEOFF').length,
      landings: events.filter((event) => event.type === 'LANDING').length,
    },
  }
}
