export const aiQuestionLimit = 500
export const aiQueryTimeoutMs = 30_000

export interface AiClaim {
  field: string
  value: string | number | boolean | null
}

export interface AiQueryResult {
  answer?: string
  claims: AiClaim[]
  confidenceNote?: string
  factsAsOf?: number
  status?: string
}

export type AiQueryOutcome =
  | { kind: 'ready'; result: AiQueryResult }
  | {
      kind:
        | 'limited'
        | 'dailyLimit'
        | 'unavailable'
        | 'disabled'
        | 'timeout'
        | 'cancelled'
        | 'invalid'
        | 'unauthorized'
        | 'forbidden'
        | 'error'
    }

export function parseAiQuery(value: unknown): AiQueryResult {
  if (!value || typeof value !== 'object') throw new Error('Invalid AI query result')
  const data = value as {
    answer?: unknown
    claims?: unknown
    confidence_note?: unknown
    facts_as_of_stream_ms?: unknown
    status?: unknown
  }
  if (!Array.isArray(data.claims)) throw new Error('Invalid claims')
  const claims = data.claims.map((claim): AiClaim => {
    const item = claim as { field?: unknown; value?: unknown } | null
    const value = item?.value
    if (
      typeof item?.field !== 'string' ||
      !item.field.trim() ||
      !(
        value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && Number.isFinite(value))
      )
    )
      throw new Error('Invalid claim')
    return { field: item.field.trim(), value }
  })
  if (data.status != null && typeof data.status !== 'string') throw new Error('Invalid status')
  if (data.answer != null && typeof data.answer !== 'string') throw new Error('Invalid answer')
  const timestamp = data.facts_as_of_stream_ms
  if (
    timestamp != null &&
    (typeof timestamp !== 'number' ||
      !Number.isSafeInteger(timestamp) ||
      timestamp < 0 ||
      timestamp > 8.64e15)
  )
    throw new Error('Invalid stream time')
  if (data.confidence_note != null && typeof data.confidence_note !== 'string')
    throw new Error('Invalid confidence note')
  return {
    answer: data.answer?.trim() || undefined,
    claims,
    confidenceNote: data.confidence_note?.trim() || undefined,
    factsAsOf: timestamp ?? undefined,
    status: data.status?.trim() || undefined,
  }
}

const dailyLimitMessage = 'daily agent request limit exceeded'

async function isDailyLimit(response: Response) {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } } | null
    return body?.error?.message === dailyLimitMessage
  } catch {
    return false
  }
}

export async function requestAiQuery(
  endpoint: string,
  question: string,
  cancellation: AbortSignal,
  timeoutMs = aiQueryTimeoutMs,
  accessToken?: string,
): Promise<AiQueryOutcome> {
  const text = question.trim()
  if (!text || text.length > aiQuestionLimit) return { kind: 'invalid' }
  const deadline = AbortSignal.timeout(timeoutMs)
  const signal = AbortSignal.any([cancellation, deadline])
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}),
      },
      body: JSON.stringify({ question: text }),
      signal,
    })
    signal.throwIfAborted()
    if (response.status === 401) return { kind: 'unauthorized' }
    if (response.status === 403) return { kind: 'forbidden' }
    if (response.status === 429)
      return { kind: (await isDailyLimit(response)) ? 'dailyLimit' : 'limited' }
    if (response.status === 503) return { kind: 'unavailable' }
    if (response.status === 404) return { kind: 'disabled' }
    if (response.status === 400) return { kind: 'invalid' }
    if (!response.ok) return { kind: 'error' }
    const result = parseAiQuery(await response.json())
    signal.throwIfAborted()
    return { kind: 'ready', result }
  } catch {
    if (cancellation.aborted) return { kind: 'cancelled' }
    if (deadline.aborted) return { kind: 'timeout' }
    return { kind: 'error' }
  }
}
