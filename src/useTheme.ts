import { computed, ref, watchEffect } from 'vue'
import { loadThemeMode, resolveTheme, saveThemeMode, type ThemeMode } from './theme'

const mode = ref<ThemeMode>(loadThemeMode())
const previousMode = ref<ThemeMode>(mode.value)
const error = ref('')
const query = window.matchMedia('(prefers-color-scheme: light)')
const systemLight = ref(query.matches)
const theme = computed(() => resolveTheme(mode.value, systemLight.value))
let errorTimer = 0

query.addEventListener('change', (event) => {
  systemLight.value = event.matches
})
watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
})

function clearError() {
  window.clearTimeout(errorTimer)
  error.value = ''
}

function setMode(next: ThemeMode) {
  if (next === mode.value) return
  clearError()
  previousMode.value = mode.value
  mode.value = next
  saveThemeMode(next)
}

function revertMode() {
  mode.value = previousMode.value
  saveThemeMode(mode.value)
  error.value = '지도 스타일을 불러오지 못해 이전 화면 설정으로 되돌렸습니다.'
  window.clearTimeout(errorTimer)
  errorTimer = window.setTimeout(clearError, 8000)
}

export function useTheme() {
  return { mode, theme, error, setMode, revertMode, clearError }
}
