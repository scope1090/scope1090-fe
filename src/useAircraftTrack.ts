import { ref, shallowRef, watch, type Ref } from 'vue'
import { apiBase } from './useAircraftStream'
import { parseTrack, trackWindow, type TrackPath } from './aircraftTrack'

export function useAircraftTrack(
  selectedId: Ref<string | undefined>,
  streamTime: Ref<number | undefined>,
) {
  const hours = ref(6)
  const paths = shallowRef<TrackPath[]>([])
  const simplified = ref(false)
  const state = ref('')
  const refreshCount = ref(0)

  watch(
    [selectedId, hours, () => streamTime.value !== undefined, refreshCount],
    async ([id, duration], _, cleanup) => {
      paths.value = []
      simplified.value = false
      state.value = ''
      if (!id) return
      const end = streamTime.value
      const range = end === undefined ? null : trackWindow(end, duration)
      if (!range) {
        state.value = '데이터 기준 시각을 기다리는 중'
        return
      }

      const controller = new AbortController()
      cleanup(() => controller.abort())
      state.value = '항적 불러오는 중'
      const query = new URLSearchParams({
        from_ms: String(range.from),
        to_ms: String(range.to),
        max_points: '2000',
        simplify: 'true',
      })
      try {
        const response = await fetch(
          apiBase + '/aircraft/' + encodeURIComponent(id) + '/track?' + query,
          {
            signal: controller.signal,
          },
        )
        if (controller.signal.aborted) return
        if (response.status === 404) {
          state.value = '이 기간의 항적이 없습니다.'
          return
        }
        if (response.status === 503) {
          state.value = '항적 서버 준비 중'
          return
        }
        if (!response.ok) throw new Error('Track request failed')
        const parsed = parseTrack(await response.json(), id)
        if (controller.signal.aborted) return
        paths.value = parsed.paths
        simplified.value = parsed.simplified
        state.value = parsed.paths.length ? '' : '이 기간의 항적이 없습니다.'
      } catch {
        if (!controller.signal.aborted) state.value = '항적을 불러오지 못했습니다.'
      }
    },
  )
  return {
    hours,
    paths,
    simplified,
    state,
    refresh: () => {
      refreshCount.value++
    },
  }
}
