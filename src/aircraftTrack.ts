export type TrackPath = [number, number][]

export function trackWindow(end: number, hours: number) {
  if (!Number.isSafeInteger(end) || end < 0 || !Number.isFinite(hours) || hours <= 0 || hours > 24)
    return null
  return { from: Math.max(0, end - hours * 3_600_000), to: end }
}

export function parseTrack(value: unknown, id: string) {
  if (!value || typeof value !== 'object') throw new Error('Invalid track')
  const data = value as { icao24?: unknown; segments?: unknown; simplified?: unknown }
  if (data.icao24 !== id || !Array.isArray(data.segments)) throw new Error('Invalid track')
  const paths: TrackPath[] = data.segments.map((segment: unknown) => {
    if (!Array.isArray(segment)) throw new Error('Invalid track segment')
    return segment.map((point: unknown) => {
      if (!point || typeof point !== 'object') throw new Error('Invalid track point')
      const { lat, lon } = point as { lat?: unknown; lon?: unknown }
      if (
        typeof lat !== 'number' ||
        !Number.isFinite(lat) ||
        Math.abs(lat) > 90 ||
        typeof lon !== 'number' ||
        !Number.isFinite(lon) ||
        Math.abs(lon) > 180
      )
        throw new Error('Invalid track coordinates')
      return [lon, lat] as [number, number]
    })
  })
  return { paths: paths.filter((path) => path.length), simplified: data.simplified === true }
}

export function trackNotice(paths: TrackPath[]) {
  if (!paths.length) return '이 기간의 항적이 없습니다.'
  if (!paths.some((path) => path.length >= 2)) return '표시할 항적이 부족합니다.'
  return ''
}
