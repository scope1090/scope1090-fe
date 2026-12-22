import { randomBytes, randomUUID } from 'node:crypto'

export const demoEmail = 'pilot@example.test'
export const demoPassword = 'scope1090-demo'
const refreshTtlMs = 7 * 24 * 60 * 60 * 1000
const emailPattern = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/

function failure(status, code, param) {
  return {
    status,
    body: { error: { code, message: code, ...(param ? { details: { param } } : {}) } },
  }
}

function token() {
  return randomBytes(32).toString('base64url')
}

export function createMockAuth({ now = Date.now, accessTtlSec = 900 } = {}) {
  const users = new Map()
  const accessTokens = new Map()
  const refreshTokens = new Map()
  let nextId = 1

  function addUser(email, password, displayName) {
    const user = { id: nextId++, email, password, displayName, role: 'USER' }
    users.set(email, user)
    return user
  }

  function view(user) {
    return { id: user.id, email: user.email, display_name: user.displayName, role: user.role }
  }

  function issue(user, family) {
    const access = token()
    const refresh = token()
    accessTokens.set(access, { userId: user.id, expiresAt: now() + accessTtlSec * 1000 })
    refreshTokens.set(refresh, {
      userId: user.id,
      family,
      used: false,
      revoked: false,
      expiresAt: now() + refreshTtlMs,
    })
    return { access_token: access, refresh_token: refresh, expires_in: accessTtlSec }
  }

  function revokeFamily(family) {
    for (const entry of refreshTokens.values()) if (entry.family === family) entry.revoked = true
  }

  function signup(body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!emailPattern.test(email) || email.length > 254)
      return failure(400, 'INVALID_PARAMETER', 'email')
    const password = typeof body.password === 'string' ? body.password : ''
    if (password.length < 10 || Buffer.byteLength(password) > 72)
      return failure(400, 'INVALID_PARAMETER', 'password')
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : ''
    if (!name || name.length > 50) return failure(400, 'INVALID_PARAMETER', 'display_name')
    if (users.has(email)) return failure(409, 'EMAIL_ALREADY_EXISTS')
    return { status: 201, body: view(addUser(email, password, name)) }
  }

  function login(body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const user = users.get(email)
    if (!user || user.password !== body.password) return failure(401, 'INVALID_CREDENTIALS')
    return { status: 200, body: issue(user, randomUUID()) }
  }

  function refresh(body) {
    const entry =
      typeof body.refresh_token === 'string' ? refreshTokens.get(body.refresh_token) : undefined
    if (!entry || entry.revoked || entry.expiresAt <= now())
      return failure(401, 'INVALID_REFRESH_TOKEN')
    if (entry.used) {
      revokeFamily(entry.family)
      return failure(401, 'INVALID_REFRESH_TOKEN')
    }
    entry.used = true
    const user = [...users.values()].find((item) => item.id === entry.userId)
    return { status: 200, body: issue(user, entry.family) }
  }

  function logout(body) {
    const entry =
      typeof body.refresh_token === 'string' ? refreshTokens.get(body.refresh_token) : undefined
    if (entry) revokeFamily(entry.family)
    return { status: 204 }
  }

  function authUser(headers) {
    const header = headers.authorization ?? ''
    const entry = header.startsWith('Bearer ')
      ? accessTokens.get(header.slice(7).trim())
      : undefined
    return entry && entry.expiresAt > now()
      ? [...users.values()].find((u) => u.id === entry.userId)
      : undefined
  }

  function me(headers) {
    const user = authUser(headers)
    return user ? { status: 200, body: view(user) } : failure(401, 'UNAUTHORIZED')
  }

  function updateMe(headers, body) {
    const user = authUser(headers)
    if (!user) return failure(401, 'UNAUTHORIZED')
    if (!body || typeof body !== 'object') return failure(400, 'INVALID_PARAMETER', 'body')
    const name = typeof body.display_name === 'string' ? body.display_name.trim() : ''
    if (!name || name.length > 50) return failure(400, 'INVALID_PARAMETER', 'display_name')
    user.displayName = name
    return { status: 200, body: view(user) }
  }

  function deleteMe(headers, body) {
    const user = authUser(headers)
    if (!user) return failure(401, 'UNAUTHORIZED')
    if (!body || typeof body !== 'object') return failure(400, 'INVALID_PARAMETER', 'body')
    if (user.password !== body.password) return failure(401, 'INVALID_CREDENTIALS')
    users.delete(user.email)
    for (const [key, entry] of accessTokens) if (entry.userId === user.id) accessTokens.delete(key)
    for (const [key, entry] of refreshTokens)
      if (entry.userId === user.id) refreshTokens.delete(key)
    for (let index = watchItems.length - 1; index >= 0; index--)
      if (watchItems[index].userId === user.id) watchItems.splice(index, 1)
    return { status: 204 }
  }

  const watchItems = []
  let nextWatchId = 1
  const icaoPattern = /^[0-9a-f]{6}$/

  function watchView(item, viewer) {
    const author = [...users.values()].find((u) => u.id === item.userId)
    const mine = item.userId === viewer.id
    return {
      id: item.id,
      icao24: item.icao24,
      ...(mine && item.memo ? { memo: item.memo } : {}),
      created_ms: item.createdMs,
      updated_ms: item.updatedMs,
      author: { id: item.userId, display_name: author?.displayName ?? '' },
      mine,
    }
  }

  function normalizeMemo(value) {
    if (value === undefined || value === null) return { memo: undefined }
    if (typeof value !== 'string') return { error: true }
    const memo = value.trim()
    if ([...memo].length > 500) return { error: true }
    return { memo: memo || undefined }
  }

  function watchRoute(method, pathname, search, headers, body) {
    const user = authUser(headers)
    if (!user) return failure(401, 'UNAUTHORIZED')
    const match = /^\/api\/v1\/watch-items(?:\/(\d+))?$/.exec(pathname)
    if (!match) return undefined
    if (!match[1]) {
      if (method === 'GET') {
        const limit = search.has('limit') ? Number(search.get('limit')) : 50
        const offset = search.has('offset') ? Number(search.get('offset')) : 0
        if (!Number.isInteger(limit) || limit < 1 || limit > 100)
          return failure(400, 'INVALID_PARAMETER', 'limit')
        if (!Number.isInteger(offset) || offset < 0)
          return failure(400, 'INVALID_PARAMETER', 'offset')
        const rows = watchItems
          .filter((item) => search.get('mine') !== 'true' || item.userId === user.id)
          .sort((a, b) => b.updatedMs - a.updatedMs || b.id - a.id)
          .slice(offset, offset + limit)
          .map((item) => watchView(item, user))
        return { status: 200, body: { count: rows.length, items: rows } }
      }
      if (method !== 'POST') return undefined
      if (!body || typeof body !== 'object') return failure(400, 'INVALID_PARAMETER', 'body')
      const icao24 = typeof body.icao24 === 'string' ? body.icao24.trim().toLowerCase() : ''
      if (!icaoPattern.test(icao24)) return failure(400, 'INVALID_PARAMETER', 'icao24')
      const memo = normalizeMemo(body.memo)
      if (memo.error) return failure(400, 'INVALID_PARAMETER', 'memo')
      const mineItems = watchItems.filter((item) => item.userId === user.id)
      if (mineItems.some((item) => item.icao24 === icao24)) return failure(409, 'ALREADY_WATCHED')
      if (mineItems.length >= 100) return failure(409, 'WATCH_LIMIT_EXCEEDED')
      const at = now()
      const item = {
        id: nextWatchId++,
        userId: user.id,
        icao24,
        memo: memo.memo,
        createdMs: at,
        updatedMs: at,
      }
      watchItems.push(item)
      return { status: 201, body: watchView(item, user) }
    }
    const item = watchItems.find((entry) => entry.id === Number(match[1]))
    if (!item) return failure(404, 'NOT_FOUND')
    if (method === 'GET') return { status: 200, body: watchView(item, user) }
    if (method !== 'PATCH' && method !== 'DELETE') return undefined
    if (item.userId !== user.id) return failure(403, 'FORBIDDEN')
    if (method === 'DELETE') {
      watchItems.splice(watchItems.indexOf(item), 1)
      return { status: 204 }
    }
    if (!body || typeof body !== 'object') return failure(400, 'INVALID_PARAMETER', 'body')
    const memo = normalizeMemo(body.memo)
    if (memo.error) return failure(400, 'INVALID_PARAMETER', 'memo')
    item.memo = memo.memo
    item.updatedMs = now()
    return { status: 200, body: watchView(item, user) }
  }

  addUser(demoEmail, demoPassword, '파일럿')

  return {
    handle(method, target, headers, body) {
      const [pathname, query = ''] = target.split('?')
      if (pathname.startsWith('/api/v1/watch-items'))
        return watchRoute(method, pathname, new URLSearchParams(query), headers, body)
      if (pathname === '/api/v1/me') {
        if (method === 'GET') return me(headers)
        if (method === 'PATCH') return updateMe(headers, body)
        if (method === 'DELETE') return deleteMe(headers, body)
        return undefined
      }
      if (method !== 'POST') return undefined
      const routes = { signup, login, refresh, logout }
      const route = /^\/api\/v1\/auth\/(signup|login|refresh|logout)$/.exec(pathname)
      if (!route) return undefined
      if (!body || typeof body !== 'object') return failure(400, 'INVALID_PARAMETER', 'body')
      return routes[route[1]](body)
    },
  }
}
