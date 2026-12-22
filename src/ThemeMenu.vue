<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { themeLabels, themeModes, type ThemeMode } from './theme'
import { useTheme } from './useTheme'

const { mode, theme, error, setMode } = useTheme()
const open = ref(false)
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const summary = computed(() =>
  mode.value === 'system'
    ? `시스템 설정 따르는 중 · ${themeLabels[theme.value]}`
    : themeLabels[theme.value],
)

function close(restoreFocus = false) {
  open.value = false
  if (restoreFocus) trigger.value?.focus()
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) close(true)
}
function onPointerdown(event: PointerEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) close()
}
function choose(next: ThemeMode) {
  setMode(next)
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onPointerdown)
})
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onPointerdown)
})
</script>

<template>
  <div ref="root" class="theme-menu">
    <button
      ref="trigger"
      type="button"
      class="reset"
      aria-haspopup="true"
      :aria-expanded="open"
      aria-controls="theme-menu-panel"
      @click="open = !open"
    >
      화면 설정
    </button>
    <div v-if="open" id="theme-menu-panel" class="theme-popover">
      <fieldset>
        <legend>화면 설정</legend>
        <p class="theme-current">현재: {{ summary }}</p>
        <label v-for="item in themeModes" :key="item.mode">
          <input
            type="radio"
            name="theme-mode"
            :value="item.mode"
            :checked="mode === item.mode"
            @change="choose(item.mode)"
          />
          <span>{{ item.label }}</span>
        </label>
        <p v-if="error" class="theme-error-inline" role="alert">{{ error }}</p>
      </fieldset>
    </div>
    <p v-if="error && !open" class="theme-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.theme-menu {
  position: relative;
}
.theme-popover,
.theme-error {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 5;
  width: max-content;
  max-width: min(18rem, 85vw);
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  color: var(--text);
  box-shadow: 0 2px 12px var(--shadow);
}
fieldset {
  display: grid;
  gap: 0.15rem;
  margin: 0;
  padding: 0.65rem 0.75rem;
  border: 0;
}
legend {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.theme-current {
  margin: 0 0 0.35rem;
  color: var(--muted);
  font-size: 0.76rem;
}
label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.25rem;
  border-radius: 4px;
  font-size: 0.85rem;
  cursor: pointer;
}
label:hover {
  background: var(--hover);
}
input {
  accent-color: var(--accent);
}
.theme-error-inline {
  margin: 0.35rem 0 0;
  color: var(--err);
  font-size: 0.8rem;
}
.theme-error {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-color: var(--err);
  font-size: 0.8rem;
}
</style>
