import { watchMemoMax, watchMessages, type WatchFailure } from './watchItems'

export function watchProblem(kind: WatchFailure, param?: string) {
  if (kind === 'invalid' && param === 'icao24') return 'ICAO24는 6자리 16진수로 입력하세요.'
  if (kind === 'invalid' && param === 'memo') return `메모는 ${watchMemoMax}자 이내로 입력하세요.`
  return watchMessages[kind]
}
