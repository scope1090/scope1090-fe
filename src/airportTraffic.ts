import { isAircraft, type Aircraft } from './aircraft.ts'
import { parseEvents, type FlightEvent } from './flightEvents.ts'

export const airports = {
  RKSI: '인천국제공항',
  RKSS: '김포국제공항',
  RKPC: '제주국제공항',
  RKPK: '김해국제공항',
  RKTN: '대구국제공항',
  RKJJ: '광주공항',
}

export interface AirportTraffic {
  aircraft: Aircraft[]
  events: FlightEvent[]
  counts?: { takeoffs: number; landings: number }
}

export function parseAirportTraffic(value: unknown): AirportTraffic {
  if (!value || typeof value !== 'object') throw new Error('Invalid airport traffic')
  const data = value as { aircraft?: unknown; events?: unknown; counts?: unknown }
  if (!Array.isArray(data.aircraft) || !data.aircraft.every(isAircraft))
    throw new Error('Invalid airport aircraft')
  const events = parseEvents(data.events)
  const counts = data.counts as
    | { takeoffs?: unknown; landings?: unknown; takeoff?: unknown; landing?: unknown }
    | undefined
  const takeoffs = counts?.takeoffs ?? counts?.takeoff
  const landings = counts?.landings ?? counts?.landing
  return {
    aircraft: data.aircraft,
    events,
    counts:
      typeof takeoffs === 'number' &&
      Number.isSafeInteger(takeoffs) &&
      takeoffs >= 0 &&
      typeof landings === 'number' &&
      Number.isSafeInteger(landings) &&
      landings >= 0
        ? { takeoffs, landings }
        : undefined,
  }
}
