import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { createWatchApi, watchPageSize, type WatchItem, type WatchResult } from '../watchItems'
import { useAuthStore } from './auth'

export const useWatchStore = defineStore('watch', () => {
  const auth = useAuthStore()
  const api = createWatchApi(auth.client)
  const items = ref<WatchItem[]>([])
  const selected = ref<WatchItem>()
  const mineOnly = ref(false)
  const offset = ref(0)
  const state = ref<'loading' | 'ready' | 'error'>('loading')
  const notice = ref('')
  let listCount = 0
  let itemCount = 0

  function reset() {
    listCount++
    itemCount++
    items.value = []
    selected.value = undefined
    mineOnly.value = false
    offset.value = 0
    state.value = 'loading'
    notice.value = ''
  }

  async function load(): Promise<WatchResult<WatchItem[]> | undefined> {
    const current = ++listCount
    state.value = 'loading'
    const result = await api.list(mineOnly.value, offset.value)
    if (current !== listCount) return undefined
    if (result.kind === 'ready') {
      items.value = result.value
      state.value = 'ready'
    } else state.value = 'error'
    return result
  }

  async function open(id: number): Promise<WatchResult<WatchItem> | undefined> {
    const current = ++itemCount
    if (selected.value?.id !== id) selected.value = undefined
    const result = await api.get(id)
    if (current !== itemCount) return undefined
    selected.value = result.kind === 'ready' ? result.value : undefined
    return result
  }

  async function add(icao24: string, memo: string) {
    const result = await api.add(icao24, memo)
    if (result.kind === 'ready') offset.value = 0
    return result
  }

  async function updateMemo(id: number, memo: string) {
    const result = await api.updateMemo(id, memo)
    if (result.kind === 'ready' && selected.value?.id === id) selected.value = result.value
    return result
  }

  async function remove(id: number) {
    const result = await api.remove(id)
    if (result.kind === 'ready' || result.kind === 'missing') {
      if (items.value.length === 1 && items.value[0]?.id === id && offset.value > 0)
        offset.value -= watchPageSize
      items.value = items.value.filter((item) => item.id !== id)
      if (selected.value?.id === id) selected.value = undefined
    }
    return result
  }

  watch(() => auth.user?.id, reset, { flush: 'sync' })

  return { items, selected, mineOnly, offset, state, notice, load, open, add, updateMemo, remove }
})
