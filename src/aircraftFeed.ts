import { isAircraft, type Observation } from './aircraft.ts'

export type FeedMessage =
  | {
      type: 'snapshot'
      seq: number
      stream_now_ms: number
      truncated: boolean
      aircraft: unknown[]
    }
  | { type: 'delta'; seq: number; stream_now_ms: number; upsert: unknown[]; remove: string[] }

export interface FeedState {
  observations: Map<string, Observation>
  seq?: number
  awaitingSnapshot: boolean
  truncated: boolean
  streamTime?: number
}

export function createFeed(): FeedState {
  return { observations: new Map(), awaitingSnapshot: true, truncated: false }
}

export function applyFeedMessage(
  feed: FeedState,
  message: FeedMessage,
  received: number,
): 'ignored' | 'resync' | 'applied' {
  if ((message.type !== 'snapshot' && message.type !== 'delta') || !Number.isInteger(message.seq))
    return 'ignored'
  if (feed.seq !== undefined && message.seq <= feed.seq) return 'ignored'
  if (message.type === 'delta' && feed.awaitingSnapshot) return 'ignored'
  if (message.type === 'delta' && feed.seq !== undefined && message.seq !== feed.seq + 1)
    return 'resync'
  const aircraft = message.type === 'snapshot' ? message.aircraft : message.upsert
  if (!Array.isArray(aircraft) || (message.type === 'delta' && !Array.isArray(message.remove)))
    return 'ignored'
  if (message.type === 'snapshot') {
    feed.observations.clear()
    feed.truncated = message.truncated === true
    feed.awaitingSnapshot = false
  } else {
    for (const id of message.remove) feed.observations.delete(id)
  }
  for (const value of aircraft) {
    if (isAircraft(value)) feed.observations.set(value.icao24, { aircraft: value, received })
  }
  feed.seq = message.seq
  feed.streamTime = Number.isFinite(message.stream_now_ms) ? message.stream_now_ms : undefined
  return 'applied'
}
