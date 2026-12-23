import assert from 'node:assert/strict'
import { test } from 'node:test'
import { safeRedirect } from '../src/redirect.ts'

test('내부 경로만 복귀 대상으로 허용', () => {
  assert.equal(safeRedirect('/watch/3'), '/watch/3')
  assert.equal(safeRedirect('/ai?style=x'), '/ai?style=x')
})

test('외부 주소와 잘못된 값은 /me', () => {
  for (const value of ['https://evil.test', '//evil.test', '/\\evil.test', 'watch', ['/ai'], null])
    assert.equal(safeRedirect(value), '/me')
})

test('로그인·가입 화면으로는 복귀하지 않음', () => {
  assert.equal(safeRedirect('/login?redirect=/ai'), '/me')
  assert.equal(safeRedirect('/register'), '/me')
})
