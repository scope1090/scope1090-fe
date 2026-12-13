const airports = ['RKSI', 'RKSS', 'RKPC', 'RKPK']
const types = [
  'TAKEOFF',
  'LANDING',
  'AIRPORT_ENTER',
  'AIRPORT_EXIT',
  'EMERGENCY_SQUAWK',
  'RAPID_DESCENT',
  'SIGNAL_LOST',
]

export function mockEvents(rows, now = Date.now()) {
  const anchor = Math.floor(now / 60000) * 60000
  return rows.map((aircraft, index) => {
    const ts = anchor - index * 4 * 60000
    const type = types[index % types.length]
    const airport = airports[Math.floor(index / 2) % airports.length]
    return {
      event_id: type + ':' + aircraft.icao24 + ':' + ts,
      type,
      icao24: aircraft.icao24,
      callsign: aircraft.callsign,
      airport_icao: airport,
      lat: aircraft.lat,
      lon: aircraft.lon,
      ts_event_ms: ts,
      details: { simulated: true },
    }
  })
}

export function mockEventList(params, rows) {
  const type = params.get('type')
  const id = params.get('icao24')
  const airport = params.get('airport')
  const from = params.has('from_ms') ? Number(params.get('from_ms')) : 0
  const to = params.has('to_ms') ? Number(params.get('to_ms')) : Number.MAX_SAFE_INTEGER
  const limit = Number(params.get('limit') ?? 100)
  if (
    ![from, to, limit].every(Number.isSafeInteger) ||
    from < 0 ||
    from > to ||
    limit < 1 ||
    limit > 1000
  )
    return null
  return mockEvents(rows)
    .filter(
      (event) =>
        (!type || event.type === type) &&
        (!id || event.icao24 === id) &&
        (!airport || event.airport_icao === airport) &&
        event.ts_event_ms >= from &&
        event.ts_event_ms <= to,
    )
    .slice(0, limit)
}
