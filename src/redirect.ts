export function safeRedirect(value: unknown, fallback = '/me') {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value)) return fallback
  if (/^\/(login|register)(?![\w-])/.test(value)) return fallback
  return value
}
