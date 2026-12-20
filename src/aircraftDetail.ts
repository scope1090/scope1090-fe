import { isAircraft, type Aircraft } from './aircraft.ts'

export type DetailResult = { aircraft: Aircraft } | { notice: string }

export async function loadAircraftDetail(
  base: string,
  id: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<DetailResult | undefined> {
  try {
    const response = await request(base + '/aircraft/' + encodeURIComponent(id), { signal })
    if (signal.aborted) return
    if (!response.ok) {
      return {
        notice:
          response.status === 404
            ? '현재 추적 정보 없음'
            : response.status === 503
              ? '서버 준비 중'
              : '상세 정보를 불러오지 못했습니다.',
      }
    }
    const aircraft: unknown = await response.json()
    if (!isAircraft(aircraft) || aircraft.icao24 !== id) throw new Error('Invalid aircraft')
    if (signal.aborted) return
    return { aircraft }
  } catch {
    if (!signal.aborted) return { notice: '상세 정보를 불러오지 못했습니다.' }
  }
}
