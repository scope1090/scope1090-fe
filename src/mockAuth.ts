export const demoEmail = 'pilot@example.test'
export const demoPassword = 'scope1090-demo'
export const previewSessionMs = 5 * 60 * 1000
const retryWindowMs = 30 * 1000
const maxLoginAttempts = 5

export interface PreviewSession {
  email: string
  expiresAt: number
}

export type PreviewAuthResult =
  | { kind: 'ready'; session: PreviewSession }
  | { kind: 'invalid' | 'duplicate' | 'credentials' | 'limited' | 'expired' }

export function createMockAuth(now: () => number = Date.now) {
  const accounts = new Set([demoEmail])
  let session: PreviewSession | undefined
  let failedAttempts = 0
  let retryAt = 0

  function open(email: string): PreviewAuthResult {
    failedAttempts = 0
    retryAt = 0
    session = { email, expiresAt: now() + previewSessionMs }
    return { kind: 'ready', session }
  }

  function register(email: string, password: string): PreviewAuthResult {
    const id = email.trim().toLowerCase()
    if (!/^[a-z0-9][a-z0-9._+-]{0,63}@example\.test$/.test(id) || password !== demoPassword)
      return { kind: 'invalid' }
    if (accounts.has(id)) return { kind: 'duplicate' }
    accounts.add(id)
    return open(id)
  }

  function login(email: string, password: string): PreviewAuthResult {
    if (retryAt > now()) return { kind: 'limited' }
    if (retryAt) {
      retryAt = 0
      failedAttempts = 0
    }
    const id = email.trim().toLowerCase()
    if (!accounts.has(id) || password !== demoPassword) {
      failedAttempts++
      if (failedAttempts >= maxLoginAttempts) {
        retryAt = now() + retryWindowMs
        return { kind: 'limited' }
      }
      return { kind: 'credentials' }
    }
    return open(id)
  }

  function current() {
    if (session && session.expiresAt <= now()) session = undefined
    return session
  }

  function refresh(): PreviewAuthResult {
    const active = current()
    if (!active) return { kind: 'expired' }
    return open(active.email)
  }

  function logout() {
    session = undefined
  }

  return { current, login, logout, refresh, register }
}
