import { ref, shallowRef, watch } from 'vue'

export function usePanelRequest<T>(url: () => string, parse: (data: unknown) => T) {
  const value = shallowRef<T>()
  const state = ref<'loading' | 'ready' | 'missing' | 'unavailable' | 'error'>('loading')
  const attempt = ref(0)

  watch(
    [url, attempt],
    async ([path], _, cleanup) => {
      const controller = new AbortController()
      cleanup(() => controller.abort())
      value.value = undefined
      state.value = 'loading'
      try {
        const response = await fetch(path, { signal: controller.signal })
        if (controller.signal.aborted) return
        if (response.status === 404) {
          state.value = 'missing'
          return
        }
        if (response.status === 503) {
          state.value = 'unavailable'
          return
        }
        if (!response.ok) throw new Error('Request failed')
        const result = parse(await response.json())
        if (controller.signal.aborted) return
        value.value = result
        state.value = 'ready'
      } catch {
        if (!controller.signal.aborted) state.value = 'error'
      }
    },
    { immediate: true },
  )

  return {
    value,
    state,
    refresh: () => {
      attempt.value++
    },
  }
}
