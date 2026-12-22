<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { apiBase } from './useAircraftStream'

interface SearchResult {
  icao24: string
  callsign?: string
  lat: number
  lon: number
}
const emit = defineEmits<{ select: [SearchResult] }>()
const query = ref('')
const open = ref(false)
const status = ref('')
const results = ref<SearchResult[]>([])
const field = ref<HTMLInputElement>()
const list = ref<HTMLUListElement>()

function isResult(value: unknown): value is SearchResult {
  if (!value || typeof value !== 'object') return false
  const a = value as Partial<SearchResult>
  return (
    typeof a.icao24 === 'string' &&
    /^[0-9a-f]{6}$/.test(a.icao24) &&
    typeof a.lat === 'number' &&
    Math.abs(a.lat) <= 90 &&
    typeof a.lon === 'number' &&
    Math.abs(a.lon) <= 180
  )
}

watch(query, (value, _, cleanup) => {
  results.value = []
  status.value = ''
  const q = value.trim()
  if (q.length < 2 || q.length > 8) return
  const controller = new AbortController()
  status.value = '검색 중'
  const timer = window.setTimeout(async () => {
    try {
      const response = await fetch(apiBase + '/aircraft/search?' + new URLSearchParams({ q }), {
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('Search failed')
      const data: unknown = await response.json()
      if (controller.signal.aborted) return
      const envelope = data as { aircraft?: unknown; results?: unknown } | null
      const rows = Array.isArray(data) ? data : (envelope?.aircraft ?? envelope?.results)
      if (!Array.isArray(rows)) throw new Error('Invalid results')
      results.value = rows.filter(isResult).slice(0, 20)
      status.value = results.value.length ? '' : '검색 결과가 없습니다.'
    } catch {
      if (!controller.signal.aborted) status.value = '검색 결과를 불러오지 못했습니다.'
    }
  }, 250)
  cleanup(() => {
    window.clearTimeout(timer)
    controller.abort()
  })
})

function choose(result: SearchResult) {
  emit('select', result)
  query.value = ''
  field.value?.focus()
  open.value = false
}

async function submit() {
  const q = query.value.trim()
  open.value = true
  if (q.length < 2) {
    status.value = '2자 이상 입력하세요.'
    return
  }
  const [only] = results.value
  if (results.value.length === 1 && only) {
    choose(only)
    return
  }
  if (results.value.length > 1) {
    await nextTick()
    list.value?.querySelector('button')?.focus()
  }
}

function dismiss() {
  field.value?.focus()
  open.value = false
}

function close(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
    open.value = false
}
</script>

<template>
  <div class="search" @focusout="close" @keydown.esc="dismiss">
    <div class="search-field">
      <input
        ref="field"
        v-model="query"
        aria-label="콜사인 또는 ICAO24 검색"
        placeholder="콜사인·ICAO24로 검색하세요"
        maxlength="8"
        autocomplete="off"
        @focus="open = true"
        @input="open = true"
        @keydown.down.prevent="list?.querySelector('button')?.focus()"
        @keydown.enter.prevent="submit"
      />
      <button type="button" class="reset" @click="submit">검색</button>
    </div>
    <div v-if="open && (query.trim().length >= 2 || status)" class="search-results">
      <p v-if="status" role="status">{{ status }}</p>
      <ul v-else-if="results.length" ref="list">
        <li v-for="result in results" :key="result.icao24">
          <button type="button" @click="choose(result)">
            <strong>{{ result.callsign || result.icao24.toUpperCase() }}</strong>
            <span v-if="result.callsign">{{ result.icao24.toUpperCase() }}</span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.search {
  position: relative;
}
.search-field {
  display: flex;
  gap: 0.4rem;
}
.search-field > input {
  width: clamp(12rem, 22vw, 17rem);
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--control-border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font-size: 0.85rem;
}
.search-results {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  width: 100%;
  z-index: 4;
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 6px;
  box-shadow: 0 2px 12px var(--shadow);
}
.search-results p {
  margin: 0;
  padding: 0.6rem;
  font-size: 0.8rem;
}
.search-results ul {
  max-height: 18rem;
  overflow: auto;
  padding: 0.25rem;
  margin: 0;
  list-style: none;
}
.search-results button {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 0.35rem;
  border: 0;
  background: transparent;
  padding: 0.45rem;
  color: inherit;
  text-align: left;
  font-size: 0.78rem;
  border-radius: 4px;
}
.search-results button:hover,
.search-results button:focus-visible {
  background: var(--hover);
}
.search-results button strong,
.search-results button span {
  font-family: var(--font-mono);
}
</style>
