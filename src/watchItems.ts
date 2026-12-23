import type { Auth } from './auth'

export const watchMemoMax = 500
export const watchPageSize = 20

export interface WatchItem {
  id: number
  icao24: string
  memo?: string
  createdMs: number
  updatedMs: number
  authorId: number
  authorName: string
  mine: boolean
}

export type WatchFailure =
  'invalid' | 'duplicate' | 'limit' | 'forbidden' | 'missing' | 'unauthorized' | 'unavailable'

export type WatchResult<T> = { kind: 'ready'; value: T } | { kind: WatchFailure; param?: string }

export const watchMessages: Record<WatchFailure, string> = {
  invalid: '입력한 내용을 확인하세요.',
  duplicate: '이미 등록한 항공기입니다.',
  limit: '관심 항공기는 최대 100개까지 등록할 수 있습니다.',
  forbidden: '본인이 등록한 항목만 수정하거나 삭제할 수 있습니다.',
  missing: '항목을 찾을 수 없습니다. 이미 삭제됐을 수 있습니다.',
  unauthorized: '세션이 만료됐습니다. 다시 로그인하세요.',
  unavailable: '서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.',
}

export function parseWatchItem(value: unknown): WatchItem {
  const row = value as Record<string, unknown> | null
  const author = row?.author as Record<string, unknown> | undefined
  if (
    !row ||
    typeof row.id !== 'number' ||
    typeof row.icao24 !== 'string' ||
    !/^[0-9a-f]{6}$/.test(row.icao24) ||
    typeof row.created_ms !== 'number' ||
    typeof row.updated_ms !== 'number' ||
    typeof row.mine !== 'boolean' ||
    !author ||
    typeof author.id !== 'number' ||
    typeof author.display_name !== 'string' ||
    (row.memo !== undefined && typeof row.memo !== 'string')
  )
    throw new Error('Invalid watch item')
  return {
    id: row.id,
    icao24: row.icao24,
    memo: row.memo as string | undefined,
    createdMs: row.created_ms,
    updatedMs: row.updated_ms,
    authorId: author.id,
    authorName: author.display_name,
    mine: row.mine,
  }
}

export function parseWatchItems(value: unknown): WatchItem[] {
  const items = (value as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) throw new Error('Invalid watch item list')
  return items.map(parseWatchItem)
}

export function normalizeIcao24(value: string) {
  const id = value.trim().toLowerCase()
  return /^[0-9a-f]{6}$/.test(id) ? id : undefined
}

async function errorInfo(response: Response) {
  try {
    const body = (await response.json()) as {
      error?: { code?: unknown; details?: { param?: unknown } }
    }
    const param = body.error?.details?.param
    return {
      code: typeof body.error?.code === 'string' ? body.error.code : undefined,
      param: typeof param === 'string' ? param : undefined,
    }
  } catch {
    return {}
  }
}

export function createWatchApi(auth: Auth) {
  async function call<T>(
    method: string,
    path: string,
    body: unknown,
    parse: (data: unknown) => T,
  ): Promise<WatchResult<T>> {
    const response = await auth.authorized(method, '/watch-items' + path, body)
    if (response === 'unauthorized') return { kind: 'unauthorized' }
    if (!response) return { kind: 'unavailable' }
    if (response.ok) {
      try {
        const data = response.status === 204 ? undefined : await response.json()
        return { kind: 'ready', value: parse(data) }
      } catch {
        return { kind: 'unavailable' }
      }
    }
    const { code, param } = await errorInfo(response)
    if (response.status === 400) return { kind: 'invalid', param }
    if (response.status === 401) return { kind: 'unauthorized' }
    if (response.status === 403) return { kind: 'forbidden' }
    if (response.status === 404) return { kind: 'missing' }
    if (response.status === 409)
      return { kind: code === 'WATCH_LIMIT_EXCEEDED' ? 'limit' : 'duplicate' }
    return { kind: 'unavailable' }
  }

  return {
    list(mine: boolean, offset: number) {
      const params = new URLSearchParams({ limit: String(watchPageSize), offset: String(offset) })
      if (mine) params.set('mine', 'true')
      return call('GET', '?' + params.toString(), undefined, parseWatchItems)
    },
    get(id: number) {
      return call('GET', '/' + id, undefined, parseWatchItem)
    },
    add(icao24: string, memo: string) {
      return call('POST', '', { icao24, memo: memo.trim() || undefined }, parseWatchItem)
    },
    updateMemo(id: number, memo: string) {
      return call('PATCH', '/' + id, { memo: memo.trim() || null }, parseWatchItem)
    },
    remove(id: number) {
      return call('DELETE', '/' + id, undefined, () => undefined)
    },
  }
}

export type WatchApi = ReturnType<typeof createWatchApi>
