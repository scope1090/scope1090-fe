import assert from 'node:assert/strict'
import test from 'node:test'
import { passwordProblem, passwordRuleText } from '../src/passwordRule.ts'

test('안내 문구에 글자 수 기준이 들어감', () => {
  assert.match(passwordRuleText, /10자 이상/)
  assert.match(passwordRuleText, /72자 이하/)
  assert.match(passwordRuleText, /한글은 최대 24자/)
})

test('10자 미만은 막고 10자는 통과', () => {
  assert.equal(passwordProblem('a'.repeat(9)), passwordRuleText)
  assert.equal(passwordProblem('a'.repeat(10)), '')
})

test('영문은 72자까지 통과하고 73자부터 막음', () => {
  assert.equal(passwordProblem('a'.repeat(72)), '')
  assert.equal(passwordProblem('a'.repeat(73)), passwordRuleText)
})

test('한글은 24자까지 통과하고 25자부터 막음', () => {
  assert.equal(passwordProblem('가'.repeat(24)), '')
  assert.equal(passwordProblem('가'.repeat(25)), passwordRuleText)
})
