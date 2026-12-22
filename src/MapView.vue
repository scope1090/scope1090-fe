<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Map as MapLibre, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { MapLibreOverlay } from '@deck.gl/maplibre'
import { IconLayer, PathLayer, ScatterplotLayer } from '@deck.gl/layers'
import 'maplibre-gl/dist/maplibre-gl.css'
import { intersect, position, type Bounds, type Observation } from './aircraft'

import type { TrackPath } from './aircraftTrack'
import { loadMode } from './useAircraftStream'
import { mapThemes } from './theme'
import { useTheme } from './useTheme'

const props = defineProps<{
  observations: Map<string, Observation>
  revision: number
  selectedId?: string
  freezeTime?: number
  trackPaths: TrackPath[]
}>()
const emit = defineEmits<{ viewport: [Bounds | null]; select: [string] }>()
const container = ref<HTMLElement>()
const error = ref('')
const hover = ref<{ id: string; x: number; y: number }>()
const center: [number, number] = [127.8, 36.5]
const { theme, revertMode } = useTheme()
let appliedTheme = theme.value
let styleOverride = false
let switching = false
let map: MapLibre | undefined
let overlay: MapLibreOverlay | undefined
let animation = 0
let lastDraw = 0
let values: Observation[] = []
let suspects: Observation[] = []
let renderedRevision = -1
let renderedTrackPaths: TrackPath[] | undefined
let trackPoints: [number, number][] = []
const frameStats = ref<{ fps: number; p95: number }>()
let lastFrame: number | undefined
let sampleStart: number | undefined
let frameIntervals: number[] = []
let dirty = true
let moving = false
let icons: ReturnType<typeof createIcons>

function createIcons() {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 48
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.moveTo(24, 4)
  ctx.lineTo(28, 21)
  ctx.lineTo(43, 31)
  ctx.lineTo(43, 36)
  ctx.lineTo(28, 31)
  ctx.lineTo(27, 39)
  ctx.lineTo(32, 44)
  ctx.lineTo(16, 44)
  ctx.lineTo(21, 39)
  ctx.lineTo(20, 31)
  ctx.lineTo(5, 36)
  ctx.lineTo(5, 31)
  ctx.lineTo(20, 21)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.arc(72, 24, 9, 0, 2 * Math.PI)
  ctx.fill()
  return {
    atlas: canvas.toDataURL(),
    mapping: {
      plane: { x: 0, y: 0, width: 48, height: 48, mask: true },
      dot: { x: 48, y: 0, width: 48, height: 48, mask: true },
    },
  }
}

function measureFrames(now: number) {
  if (document.hidden || !overlay) {
    lastFrame = undefined
    sampleStart = undefined
    frameIntervals = []
    return
  }
  if (lastFrame !== undefined) frameIntervals.push(now - lastFrame)
  lastFrame = now
  sampleStart ??= now
  if (now - sampleStart < 1000) return
  frameIntervals.sort((a, b) => a - b)
  frameStats.value = {
    fps: Math.round((frameIntervals.length * 1000) / (now - sampleStart)),
    p95: Math.round(frameIntervals[Math.ceil(frameIntervals.length * 0.95) - 1] ?? 0),
  }
  sampleStart = now
  frameIntervals = []
}

const outlineOffsets: [number, number][] = Array.from({ length: 8 }, (_, i) => [
  Math.round(Math.cos((i * Math.PI) / 4) * 3 * 10) / 10,
  Math.round(Math.sin((i * Math.PI) / 4) * 3 * 10) / 10,
])

function render(now: number) {
  animation = requestAnimationFrame(render)
  if (loadMode) measureFrames(now)
  if (!overlay || (!dirty && (!moving || now - lastDraw < 32))) return
  if (renderedRevision !== props.revision) {
    renderedRevision = props.revision
    values = [...props.observations.values()]
    suspects = values.filter(({ aircraft }) => aircraft.quality === 'SUSPECT')
  }
  if (renderedTrackPaths !== props.trackPaths) {
    renderedTrackPaths = props.trackPaths
    trackPoints = renderedTrackPaths.flatMap((path) => (path.length === 1 ? path : []))
  }
  dirty = false
  lastDraw = now
  const displayTime = props.freezeTime ?? now
  moving =
    props.freezeTime === undefined &&
    values.some(
      ({ aircraft, received }) =>
        !aircraft.stale &&
        !aircraft.on_ground &&
        Number.isFinite(aircraft.track_deg) &&
        (aircraft.gs_kt ?? 0) > 0 &&
        now - received < 10000,
    )
  const selected = props.selectedId
  const palette = mapThemes[theme.value]
  const getPosition = (item: Observation) => position(item, displayTime)
  const outlined = selected
    ? values.find(({ aircraft }) => aircraft.icao24 === selected)
    : undefined
  const outline = outlined ? outlineOffsets.map((offset) => ({ item: outlined, offset })) : []
  overlay.setProps({
    layers: [
      new PathLayer<TrackPath>({
        id: 'aircraft-track',
        data: props.trackPaths,
        getPath: (path) => path,
        getColor: [...palette.selected, 225],
        getWidth: 3,
        widthUnits: 'pixels',
      }),
      new ScatterplotLayer<[number, number]>({
        id: 'aircraft-track-point',
        data: trackPoints,
        getPosition: (point) => point,
        getFillColor: [...palette.selected, 225],
        getRadius: 4,
        radiusUnits: 'pixels',
      }),
      new IconLayer({
        id: 'aircraft-selected-outline',
        data: outline,
        iconAtlas: icons.atlas,
        iconMapping: icons.mapping,
        getIcon: ({ item }) => (Number.isFinite(item.aircraft.track_deg) ? 'plane' : 'dot'),
        getPosition: ({ item }) => getPosition(item),
        getAngle: ({ item }) => -(item.aircraft.track_deg ?? 0),
        getPixelOffset: ({ offset }) => offset,
        getSize: 34,
        getColor: [...palette.outline, 255],
        updateTriggers: { getPosition: displayTime },
      }),
      new IconLayer({
        id: 'aircraft',
        data: values,
        iconAtlas: icons.atlas,
        iconMapping: icons.mapping,
        getIcon: ({ aircraft }) => (Number.isFinite(aircraft.track_deg) ? 'plane' : 'dot'),
        getPosition,
        getAngle: ({ aircraft }) => -(aircraft.track_deg ?? 0),
        getSize: ({ aircraft }) => (aircraft.icao24 === selected ? 34 : 25),
        getColor: ({ aircraft }) => {
          const color = aircraft.icao24 === selected ? palette.selected : palette.plane
          return [...color, aircraft.stale ? 120 : 255]
        },
        updateTriggers: {
          getPosition: displayTime,
          getColor: [selected, theme.value],
          getSize: [selected],
        },
        pickable: true,
        onHover: ({ object, x, y }) => {
          hover.value = object ? { id: object.aircraft.icao24, x, y } : undefined
          if (map) map.getCanvas().style.cursor = object ? 'pointer' : ''
        },
        onClick: ({ object }) => {
          if (object) emit('select', object.aircraft.icao24)
        },
      }),
      new IconLayer({
        id: 'aircraft-quality',
        data: suspects,
        iconAtlas: icons.atlas,
        iconMapping: icons.mapping,
        getIcon: () => 'dot',
        getPosition,
        updateTriggers: { getPosition: displayTime },
        getPixelOffset: () => [9, -9],
        getSize: 13,
        getColor: [...palette.suspect, 255],
      }),
    ],
  })
}
watch(theme, (next) => {
  if (!map || styleOverride || next === appliedTheme) return
  appliedTheme = next
  switching = true
  map.setStyle(mapThemes[next].style)
})
watch(
  () => [props.revision, props.selectedId, props.freezeTime, props.trackPaths, theme.value],
  () => {
    dirty = true
  },
)

function reportBounds() {
  if (!map) return
  const b = map.getBounds()
  emit(
    'viewport',
    intersect({
      min_lat: b.getSouth(),
      max_lat: b.getNorth(),
      min_lon: b.getWest(),
      max_lon: b.getEast(),
    }),
  )
}

function focusAircraft(lon: number, lat: number) {
  if (map) map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 8) })
}

function reset() {
  map?.easeTo({ center, zoom: 6, bearing: 0, pitch: 0 })
}

function start() {
  if (!container.value || map) return
  error.value = ''
  let style = mapThemes[theme.value].style
  appliedTheme = theme.value
  styleOverride = false
  try {
    const requested = new URLSearchParams(location.search).get('style')
    const override = requested ? new URL(requested) : undefined
    if (override?.protocol === 'https:') {
      style = override.href
      styleOverride = true
    }
  } catch {
    /* Use the theme style. */
  }
  try {
    setWorkerUrl(workerUrl)
    icons = createIcons()
    map = new MapLibre({
      container: container.value,
      style,
      center,
      zoom: 6,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    map.on('error', (event) => {
      if (switching) {
        switching = false
        const failed = theme.value
        revertMode()
        if (theme.value === failed) error.value = '지도를 불러오지 못했습니다.'
        return
      }
      if (map?.isStyleLoaded() || overlay) return
      const fallback = mapThemes[theme.value].style
      if (style !== fallback) {
        style = fallback
        styleOverride = false
        map?.setStyle(style)
      } else {
        error.value = event.error ? '지도를 불러오지 못했습니다.' : ''
      }
    })
    map.on('style.load', () => {
      error.value = ''
      switching = false
      dirty = true
      if (!overlay && map) {
        overlay = new MapLibreOverlay({ interleaved: false, layers: [] })
        map.addControl(overlay)
        reportBounds()
      }
    })
    map.on('moveend', reportBounds)
    map.on('resize', reportBounds)
    animation = requestAnimationFrame(render)
  } catch {
    error.value = '이 브라우저에서 지도를 초기화하지 못했습니다.'
  }
}

function retry() {
  cancelAnimationFrame(animation)
  map?.remove()
  map = undefined
  overlay = undefined
  dirty = true
  start()
}

onMounted(start)
onUnmounted(() => {
  cancelAnimationFrame(animation)
  map?.remove()
})
defineExpose({ reset, focusAircraft })
</script>

<template>
  <section class="map-shell" aria-label="한국 상공 항공기 지도">
    <div ref="container" class="map" @pointerleave="hover = undefined"></div>
    <div v-if="loadMode && frameStats" class="load-metrics">
      브라우저 {{ frameStats.fps }} FPS · 프레임 간격 p95 {{ frameStats.p95 }} ms
    </div>
    <div v-if="error" class="map-error" role="alert">
      {{ error }} <button @click="retry">다시 시도</button>
    </div>
    <div
      v-if="hover && observations.get(hover.id)"
      class="tooltip"
      :style="{ left: hover.x + 'px', top: hover.y + 'px' }"
    >
      <strong>{{ observations.get(hover.id)?.aircraft.callsign || hover.id.toUpperCase() }}</strong>
      <span
        >{{
          observations.get(hover.id)?.aircraft.alt_baro_ft ??
          observations.get(hover.id)?.aircraft.alt_geom_ft ??
          '—'
        }}
        ft · {{ observations.get(hover.id)?.aircraft.gs_kt ?? '—' }} kt</span
      >
      <span v-if="observations.get(hover.id)?.aircraft.phase">{{
        observations.get(hover.id)?.aircraft.phase
      }}</span>
    </div>
  </section>
</template>

<style scoped>
.load-metrics {
  position: absolute;
  right: 0.65rem;
  top: 0.65rem;
  background: var(--header);
  color: var(--on-header);
  border-radius: 6px;
  padding: 0.35rem 0.55rem;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
</style>
