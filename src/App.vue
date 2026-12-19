<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import MapView from './MapView.vue'
import AircraftSearch from './AircraftSearch.vue'
import EventPanel from './EventPanel.vue'
import AirportTrafficPanel from './AirportTrafficPanel.vue'
import AiQueryPanel from './AiQueryPanel.vue'
import AuthPreviewPanel from './AuthPreviewPanel.vue'
import { createMockAuth, type PreviewSession } from './mockAuth'
import type { FlightEvent } from './flightEvents'
import { useAircraftTrack } from './useAircraftTrack'
import { isAircraft, type Aircraft, type Bounds } from './aircraft'
import { apiBase, mockMode, useAircraftStream } from './useAircraftStream'
import { sourceCredits } from './sourceCredits'

const importSource = import.meta.env.VITE_DATA_SOURCE
const map = ref<InstanceType<typeof MapView>>()
const altitude = ref(0)
type Panel = 'events' | 'traffic' | 'ai' | 'auth'
const auth =
  import.meta.env.DEV && mockMode && new URLSearchParams(location.search).get('auth') === 'mock'
    ? createMockAuth()
    : undefined
const session = ref<PreviewSession>()
const continueToAi = ref(false)
const sessionExpired = ref(false)
const panel = ref<Panel>()
const now = ref(Date.now())
const detail = ref<Aircraft>()
const detailState = ref('')
const {
  observations,
  revision,
  status,
  streamTime,
  lastReceived,
  truncated,
  selected,
  selectedId,
  freezeTime,
  setViewport,
  select,
} = useAircraftStream()
const {
  hours: trackHours,
  paths: trackPaths,
  simplified: trackSimplified,
  state: trackState,
  refresh: refreshTrack,
} = useAircraftTrack(selectedId, streamTime)
const credits = computed(() => {
  void revision.value
  return sourceCredits([...observations.values()].map(({ aircraft }) => aircraft.source))
})
const count = computed(() => {
  void revision.value
  return observations.size
})
const current = computed(() => selected.value?.aircraft ?? detail.value)
let viewport: Bounds | null = null
let timer: number

function updateViewport(bounds: Bounds | null) {
  viewport = bounds
  setViewport(bounds, altitude.value)
}

function showAircraft(id: string) {
  panel.value = undefined
  select(id)
}

function showEvent(event: FlightEvent) {
  const { lat, lon } = event
  if (
    typeof lat === 'number' &&
    Math.abs(lat) <= 90 &&
    typeof lon === 'number' &&
    Math.abs(lon) <= 180
  ) {
    map.value?.focusAircraft(lon, lat)
  }
  showAircraft(event.icao24)
}

function closeAuth() {
  continueToAi.value = false
  panel.value = undefined
}

function updateSession(value?: PreviewSession) {
  session.value = value
  if (!value) return
  sessionExpired.value = false
  if (continueToAi.value) {
    continueToAi.value = false
    panel.value = 'ai'
  }
}

function openAi() {
  if (auth && !auth.current()) {
    sessionExpired.value = Boolean(session.value) || sessionExpired.value
    session.value = undefined
    continueToAi.value = true
    panel.value = 'auth'
    select()
    return
  }
  togglePanel('ai')
}

watch(session, (value, _, cleanup) => {
  if (!value) return
  const timer = window.setTimeout(
    () => {
      if (auth?.current()) return
      session.value = undefined
      sessionExpired.value = true
      if (panel.value === 'ai') {
        continueToAi.value = true
        panel.value = 'auth'
      }
    },
    Math.max(0, value.expiresAt - Date.now()),
  )
  cleanup(() => window.clearTimeout(timer))
})

function togglePanel(next: Panel) {
  continueToAi.value = false
  panel.value = panel.value === next ? undefined : next
  if (panel.value) select()
}

function focusAircraft(aircraft: { icao24: string; lat: number; lon: number }) {
  map.value?.focusAircraft(aircraft.lon, aircraft.lat)
  showAircraft(aircraft.icao24)
}

watch(altitude, () => setViewport(viewport, altitude.value))
watch(selectedId, async (id, _, cleanup) => {
  detail.value = selected.value?.aircraft
  detailState.value = ''
  if (!id) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  detailState.value = '현재 상태 확인 중'
  try {
    const response = await fetch(apiBase + '/aircraft/' + encodeURIComponent(id), {
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    if (!response.ok) {
      detailState.value =
        response.status === 404
          ? '현재 추적 정보 없음'
          : response.status === 503
            ? '서버 준비 중'
            : '상세 정보를 불러오지 못했습니다.'
      return
    }
    const aircraft: unknown = await response.json()
    if (!isAircraft(aircraft) || aircraft.icao24 !== id) throw new Error('Invalid aircraft')
    if (controller.signal.aborted) return
    detail.value = aircraft
    detailState.value = ''
  } catch {
    if (!controller.signal.aborted) detailState.value = '상세 정보를 불러오지 못했습니다.'
  }
})

const clock = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 })
function measure(value: number | undefined, unit: string) {
  return value == null ? '—' : number.format(value) + ' ' + unit
}

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onUnmounted(() => window.clearInterval(timer))
</script>

<template>
  <main class="workspace">
    <header class="header">
      <div class="identity">
        <span class="brand-mark" aria-hidden="true">↗</span>
        <h1>scope1090</h1>
      </div>
      <div class="header-controls">
        <AircraftSearch @select="focusAircraft" />
        <button
          type="button"
          class="reset"
          :aria-pressed="panel === 'events'"
          @click="togglePanel('events')"
        >
          이벤트
        </button>
        <button
          type="button"
          class="reset"
          :aria-pressed="panel === 'traffic'"
          @click="togglePanel('traffic')"
        >
          공항 통행량
        </button>
        <button
          v-if="mockMode"
          type="button"
          class="reset"
          :aria-pressed="panel === 'ai'"
          @click="openAi"
        >
          AI 질의
        </button>
        <button
          v-if="auth"
          type="button"
          class="reset"
          :aria-pressed="panel === 'auth'"
          @click="togglePanel('auth')"
        >
          {{ session ? '모의 계정' : '테스트 로그인' }}
        </button>
        <label class="altitude">
          <span>최저 고도</span>
          <input
            v-model.number="altitude"
            type="range"
            min="0"
            max="40000"
            step="1000"
            :aria-valuetext="altitude ? measure(altitude, 'ft') : '전체'"
          />
          <output>{{ altitude ? measure(altitude, 'ft') : '전체' }}</output>
        </label>
        <button class="reset" @click="map?.reset()">초기 위치</button>
      </div>
    </header>
    <div class="body">
      <MapView
        ref="map"
        :observations="observations"
        :revision="revision"
        :selected-id="selectedId"
        :freeze-time="freezeTime"
        :track-paths="trackPaths"
        @viewport="updateViewport"
        @select="showAircraft"
      />
      <EventPanel
        v-if="panel === 'events'"
        :stream-time="streamTime"
        @select="showEvent"
        @close="panel = undefined"
      />
      <AirportTrafficPanel
        v-else-if="panel === 'traffic'"
        @select="focusAircraft"
        @close="panel = undefined"
      />
      <AuthPreviewPanel
        v-else-if="panel === 'auth' && auth"
        :auth="auth"
        :session="session"
        :required="continueToAi"
        :expired="sessionExpired"
        @session="updateSession"
        @close="closeAuth"
      />
      <AiQueryPanel v-else-if="panel === 'ai'" @close="panel = undefined" />
      <aside v-else-if="selectedId" class="details" aria-label="항공기 상세">
        <div class="details-heading">
          <div>
            <p>항공기 상세</p>
            <h2>{{ current?.callsign || selectedId.toUpperCase() }}</h2>
          </div>
          <button aria-label="상세 닫기" class="close" @click="select()">×</button>
        </div>
        <p v-if="detailState" class="notice" role="status">{{ detailState }}</p>
        <p v-else-if="!selected && detail" class="notice">
          현재 지도 구독 범위에서 표시되지 않습니다.
        </p>
        <dl v-if="current">
          <div>
            <dt>ICAO24</dt>
            <dd>{{ selectedId.toUpperCase() }}</dd>
          </div>
          <div>
            <dt>
              고도{{
                current?.alt_baro_ft == null && current?.alt_geom_ft != null ? ' (GNSS)' : ''
              }}
            </dt>
            <dd>{{ measure(current?.alt_baro_ft ?? current?.alt_geom_ft, 'ft') }}</dd>
          </div>
          <div>
            <dt>지상 속도</dt>
            <dd>{{ measure(current?.gs_kt, 'kt') }}</dd>
          </div>
          <div>
            <dt>수직 속도</dt>
            <dd>{{ measure(current?.vrate_fpm, 'fpm') }}</dd>
          </div>
          <div>
            <dt>침로</dt>
            <dd>{{ measure(current?.track_deg, '°') }}</dd>
          </div>
          <div>
            <dt>비행 상태</dt>
            <dd>{{ current?.phase ?? '—' }}</dd>
          </div>
          <div>
            <dt>데이터 경과</dt>
            <dd>{{ measure(current?.age_sec, '초') }}</dd>
          </div>
          <div>
            <dt>품질</dt>
            <dd>
              {{
                current?.quality === 'SUSPECT' ? '주의' : current?.quality === 'OK' ? '정상' : '—'
              }}
            </dd>
          </div>
        </dl>
        <section class="track-controls" aria-label="과거 항적">
          <h3>과거 항적</h3>
          <label
            >조회 범위
            <select v-model.number="trackHours">
              <option :value="1">최근 1시간</option>
              <option :value="3">최근 3시간</option>
              <option :value="6">최근 6시간</option>
              <option :value="12">최근 12시간</option>
              <option :value="24">최근 24시간</option>
            </select>
          </label>
          <button type="button" @click="refreshTrack">다시 조회</button>
          <p v-if="trackState" class="notice" role="status">{{ trackState }}</p>
          <p v-else-if="trackSimplified" class="notice">항적 간소화 적용</p>
        </section>
      </aside>
    </div>
    <footer class="statusbar">
      <span class="connection" :class="{ live: status === '실시간' }" role="status">{{
        status
      }}</span>
      <span>표시 {{ number.format(count) }}대</span>
      <span v-if="truncated" class="warning">표시 상한 도달</span>
      <span v-if="freezeTime !== undefined">이전 데이터</span>
      <span v-if="lastReceived !== undefined"
        >마지막 수신 {{ Math.max(0, Math.floor((now - lastReceived) / 1000)) }}초 전</span
      >
      <span v-if="streamTime !== undefined">데이터 기준 {{ clock.format(streamTime) }} KST</span>
      <span class="source">
        출처 ·
        <template v-if="mockMode">모의 데이터</template>
        <template v-else-if="importSource">{{ String(importSource) }}</template>
        <template v-else-if="credits.length">
          <template v-for="(credit, index) in credits" :key="credit.name">
            <template v-if="index">, </template>
            <a :href="credit.href" target="_blank" rel="noopener noreferrer">{{ credit.name }}</a>
            <template v-if="credit.license">
              (<a :href="credit.license.href" target="_blank" rel="noopener noreferrer">{{
                credit.license.name
              }}</a
              >)
            </template>
          </template>
        </template>
        <template v-else>확인 중</template>
      </span>
    </footer>
  </main>
</template>
