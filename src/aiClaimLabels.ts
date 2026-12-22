import type { AiClaim } from './aiQuery.ts'

interface ClaimLabel {
  label: string
  unit?: string
}

const labels: Record<string, ClaimLabel> = {
  aircraft_count: { label: '추적 중인 항공기 수', unit: '대' },
  count: { label: '항공기 수', unit: '대' },
  callsign: { label: '콜사인' },
  icao24: { label: 'ICAO24' },
  lat: { label: '위도', unit: '°' },
  lon: { label: '경도', unit: '°' },
  track_deg: { label: '침로', unit: '°' },
  gs_kt: { label: '지상 속도', unit: 'kt' },
  alt_baro_ft: { label: '기압 고도', unit: 'ft' },
  alt_geom_ft: { label: 'GNSS 고도', unit: 'ft' },
  vrate_fpm: { label: '수직 속도', unit: 'fpm' },
  on_ground: { label: '지상 여부' },
  squawk: { label: '스쿼크' },
  phase: { label: '비행 상태' },
  age_sec: { label: '데이터 경과', unit: '초' },
  point_count: { label: '항적 점 수', unit: '개' },
  duration_sec: { label: '항적 지속 시간', unit: '초' },
  distance_nm: { label: '이동 거리', unit: 'nm' },
  max_altitude_ft: { label: '최대 고도', unit: 'ft' },
  avg_altitude_ft: { label: '평균 고도', unit: 'ft' },
  max_speed_kt: { label: '최대 속도', unit: 'kt' },
  avg_speed_kt: { label: '평균 속도', unit: 'kt' },
  turn_count: { label: '선회 횟수', unit: '회' },
  segment_count: { label: '항적 구간 수', unit: '개' },
  gap_count: { label: '항적 끊김 횟수', unit: '회' },
  window_min: { label: '조회 기간', unit: '분' },
  takeoff: { label: '이륙', unit: '건' },
  landing: { label: '착륙', unit: '건' },
  'counts.aircraft': { label: '공항 근처 항공기', unit: '대' },
  'counts.takeoff': { label: '이륙', unit: '건' },
  'counts.landing': { label: '착륙', unit: '건' },
}

function formatValue(value: AiClaim['value'], unit?: string) {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? '예' : '아니요'
  const text = typeof value === 'number' ? value.toLocaleString('ko-KR') : value
  if (!unit) return text
  return /^[a-z]/.test(unit) ? text + ' ' + unit : text + unit
}

export function claimText({ field, value }: AiClaim) {
  const known = Object.hasOwn(labels, field) ? labels[field] : undefined
  if (!known) return field + ': ' + (value === null ? '—' : String(value))
  return known.label + ': ' + formatValue(value, known.unit)
}
