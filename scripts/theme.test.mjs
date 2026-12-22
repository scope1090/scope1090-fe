import assert from 'node:assert/strict'
import test from 'node:test'
import {
  loadThemeMode,
  mapThemes,
  parseThemeMode,
  resolveTheme,
  saveThemeMode,
  themeStorageKey,
} from '../src/theme.ts'

test('저장값이 없거나 알 수 없으면 관제 다크', () => {
  assert.equal(parseThemeMode(null), 'dark')
  assert.equal(parseThemeMode('night'), 'dark')
  assert.equal(parseThemeMode('light'), 'light')
  assert.equal(parseThemeMode('system'), 'system')
})

test('시스템 설정 따르기는 OS 밝기에 따라 다크와 라이트를 오감', () => {
  assert.equal(resolveTheme('system', true), 'light')
  assert.equal(resolveTheme('system', false), 'dark')
  assert.equal(resolveTheme('dark', true), 'dark')
  assert.equal(resolveTheme('light', false), 'light')
})

test('저장소 접근이 막혀도 다크로 동작', () => {
  const blocked = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  assert.equal(loadThemeMode(blocked), 'dark')
  assert.doesNotThrow(() => saveThemeMode('light', blocked))
})

test('선택한 모드를 저장하고 복원', () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  saveThemeMode('system', storage)
  assert.equal(values.get(themeStorageKey), 'system')
  assert.equal(loadThemeMode(storage), 'system')
})

test('테마별 지도 스타일은 서로 다른 https 주소', () => {
  const { dark, light } = mapThemes
  assert.notEqual(dark.style, light.style)
  assert.ok(dark.style.startsWith('https://') && light.style.startsWith('https://'))
})
