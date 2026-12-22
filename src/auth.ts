export const refreshStorageKey = 'scope1090.refresh_token'
const refreshLockName = 'scope1090-auth-refresh'
const accessSkewMs = 30_000

export interface AuthUser {
  id: number
  email: string
  displayName: string
  role: string
}

export type AuthFailure = 'invalid' | 'duplicate' | 'credentials' | 'limited' | 'unavailable'

export type AuthResult = { kind: 'ready'; user: AuthUser } | { kind: AuthFailure; param?: string }

export type AccountResult =
  | { kind: 'ready'; user?: AuthUser }
  | { kind: 'invalid'; param?: string }
  | { kind: 'password' | 'unauthorized' | 'limited' | 'unavailable' }

export interface TokenStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface LockRunner {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>
}

export interface AuthOptions {
  base: string
  fetch?: typeof fetch
  storage?: TokenStorage
  locks?: LockRunner
  now?: () => number
  onChange?: (user?: AuthUser) => void
}

type Rotation = 'ok' | 'rejected' | 'unavailable'

interface TokenPair {
  access: string
  refresh: string
  expiresInMs: number
}

function queueLocks(): LockRunner {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    request(_name, callback) {
      const run = tail.then(callback, callback)
      tail = run.catch(() => undefined)
      return run
    },
  }
}

function parseTokens(data: unknown, requireRefresh = true): TokenPair | undefined {
  if (!data || typeof data !== 'object') return undefined
  const body = data as Record<string, unknown>
  const { access_token: access, refresh_token: refresh, expires_in: seconds } = body
  if (typeof access !== 'string' || !access) return undefined
  if (typeof refresh !== 'string' || (requireRefresh && !refresh)) return undefined
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return undefined
  return { access, refresh, expiresInMs: seconds * 1000 }
}

function parseUser(data: unknown): AuthUser | undefined {
  if (!data || typeof data !== 'object') return undefined
  const body = data as Record<string, unknown>
  if (typeof body.id !== 'number' || !Number.isSafeInteger(body.id)) return undefined
  if (typeof body.email !== 'string' || typeof body.display_name !== 'string') return undefined
  if (typeof body.role !== 'string') return undefined
  return { id: body.id, email: body.email, displayName: body.display_name, role: body.role }
}

async function errorParam(response: Response) {
  try {
    const body = (await response.json()) as { error?: { details?: { param?: unknown } } }
    const param = body.error?.details?.param
    return typeof param === 'string' ? param : undefined
  } catch {
    return undefined
  }
}

async function errorCode(response: Response) {
  try {
    const body = (await response.clone().json()) as { error?: { code?: unknown } }
    return typeof body.error?.code === 'string' ? body.error.code : undefined
  } catch {
    return undefined
  }
}

async function readJson(response: Response) {
  try {
    return (await response.json()) as unknown
  } catch {
    return undefined
  }
}

export function createAuth(options: AuthOptions) {
  const { base, onChange } = options
  const request = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const now = options.now ?? Date.now
  const storage = options.storage ?? localStorage
  const locks: LockRunner =
    options.locks ??
    (typeof navigator !== 'undefined' ? navigator.locks : undefined) ??
    queueLocks()
  let access: string | undefined
  let accessExpiresAt = 0
  let user: AuthUser | undefined
  let rotation: Promise<Rotation> | undefined

  function storedRefresh() {
    try {
      return storage.getItem(refreshStorageKey)
    } catch {
      return null
    }
  }

  function storeRefresh(token: string | undefined) {
    try {
      if (token) storage.setItem(refreshStorageKey, token)
      else storage.removeItem(refreshStorageKey)
    } catch {
      return
    }
  }

  function setUser(next?: AuthUser) {
    if (user === next) return
    user = next
    onChange?.(next)
  }

  function clearSession() {
    access = undefined
    accessExpiresAt = 0
    storeRefresh(undefined)
    setUser(undefined)
  }

  function accept(tokens: TokenPair) {
    access = tokens.access
    accessExpiresAt = now() + tokens.expiresInMs
    storeRefresh(tokens.refresh)
  }

  function hasFreshAccess() {
    return Boolean(access) && accessExpiresAt - now() > accessSkewMs
  }

  async function rotate(): Promise<Rotation> {
    return locks.request(refreshLockName, async () => {
      const token = storedRefresh()
      if (!token) return 'rejected'
      let response: Response
      try {
        response = await request(base + '/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: token }),
        })
      } catch {
        return 'unavailable'
      }
      if (response.status === 400 || response.status === 401) {
        clearSession()
        return 'rejected'
      }
      if (!response.ok) return 'unavailable'
      const tokens = parseTokens(await readJson(response))
      if (!tokens) return 'unavailable'
      accept(tokens)
      return 'ok'
    })
  }

  function refresh() {
    rotation ??= rotate().finally(() => {
      rotation = undefined
    })
    return rotation
  }

  async function accessToken(force = false) {
    if (!force && hasFreshAccess()) return access
    if (force) access = undefined
    return (await refresh()) === 'ok' ? access : undefined
  }

  async function loadUser(token: string): Promise<AuthUser | 'rejected' | 'unavailable'> {
    let response: Response
    try {
      response = await request(base + '/me', { headers: { Authorization: 'Bearer ' + token } })
    } catch {
      return 'unavailable'
    }
    if (response.status === 401) return 'rejected'
    if (!response.ok) return 'unavailable'
    return parseUser(await readJson(response)) ?? 'unavailable'
  }

  async function restore() {
    if (user) return user
    if (!storedRefresh()) return undefined
    const token = await accessToken()
    if (!token) return undefined
    const loaded = await loadUser(token)
    if (loaded === 'rejected') {
      clearSession()
      return undefined
    }
    if (loaded === 'unavailable') return undefined
    setUser(loaded)
    return loaded
  }

  async function post(path: string, body: unknown) {
    try {
      return await request(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch {
      return undefined
    }
  }

  async function failure(response: Response | undefined): Promise<AuthResult> {
    if (!response) return { kind: 'unavailable' }
    if (response.status === 400) return { kind: 'invalid', param: await errorParam(response) }
    if (response.status === 401) return { kind: 'credentials' }
    if (response.status === 409) return { kind: 'duplicate' }
    if (response.status === 429) return { kind: 'limited' }
    return { kind: 'unavailable' }
  }

  async function login(email: string, password: string): Promise<AuthResult> {
    if (!email.trim() || !password) return { kind: 'credentials' }
    const response = await post('/auth/login', { email: email.trim(), password })
    if (!response?.ok) return failure(response)
    const tokens = parseTokens(await readJson(response))
    if (!tokens) return { kind: 'unavailable' }
    accept(tokens)
    const loaded = await loadUser(tokens.access)
    if (typeof loaded === 'string') {
      clearSession()
      return { kind: 'unavailable' }
    }
    setUser(loaded)
    return { kind: 'ready', user: loaded }
  }

  async function signup(email: string, password: string, displayName: string): Promise<AuthResult> {
    const response = await post('/auth/signup', {
      email: email.trim(),
      password,
      display_name: displayName.trim(),
    })
    if (!response?.ok) return failure(response)
    return login(email, password)
  }

  async function send(method: string, path: string, token: string, body: unknown) {
    try {
      return await request(base + path, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      })
    } catch {
      return undefined
    }
  }

  async function expired(response: Response | undefined) {
    return response?.status === 401 && (await errorCode(response)) === 'UNAUTHORIZED'
  }

  async function authed(method: string, path: string, body: unknown) {
    let token = await accessToken()
    if (!token) return user && storedRefresh() ? undefined : 'unauthorized'
    let response = await send(method, path, token, body)
    if (await expired(response)) {
      token = await accessToken(true)
      if (!token) return 'unauthorized'
      response = await send(method, path, token, body)
      if (await expired(response)) return 'unauthorized'
    }
    return response
  }

  async function accountFailure(response: Response | 'unauthorized' | undefined) {
    if (response === 'unauthorized') return { kind: 'unauthorized' } as const
    if (!response) return { kind: 'unavailable' } as const
    if (response.status === 400)
      return { kind: 'invalid', param: await errorParam(response) } as const
    if (response.status === 401)
      return {
        kind: (await errorCode(response)) === 'INVALID_CREDENTIALS' ? 'password' : 'unauthorized',
      } as const
    if (response.status === 429) return { kind: 'limited' } as const
    return { kind: 'unavailable' } as const
  }

  async function updateName(displayName: string): Promise<AccountResult> {
    const response = await authed('PATCH', '/me', { display_name: displayName.trim() })
    if (response === 'unauthorized' || !response?.ok) return accountFailure(response)
    const updated = parseUser(await readJson(response))
    if (!updated) return { kind: 'unavailable' }
    setUser(updated)
    return { kind: 'ready', user: updated }
  }

  async function deleteAccount(password: string): Promise<AccountResult> {
    if (!password) return { kind: 'password' }
    const response = await authed('DELETE', '/me', { password })
    if (response === 'unauthorized' || !response?.ok) return accountFailure(response)
    clearSession()
    return { kind: 'ready' }
  }

  async function logout() {
    const token = storedRefresh()
    clearSession()
    if (token) await post('/auth/logout', { refresh_token: token })
  }

  function handleStorage(key: string | null, value: string | null) {
    if (key !== refreshStorageKey && key !== null) return
    if (!value) {
      access = undefined
      accessExpiresAt = 0
      setUser(undefined)
    } else if (!user) void restore()
  }

  return {
    accessToken,
    authorized: authed,
    current: () => user,
    deleteAccount,
    handleStorage,
    login,
    logout,
    restore,
    signup,
    updateName,
  }
}

export type Auth = ReturnType<typeof createAuth>
