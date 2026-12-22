<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import logo from './assets/scope1090-logo.png'
import MapView from './MapView.vue'
import AircraftSearch from './AircraftSearch.vue'
import EventPanel from './EventPanel.vue'
import AirportTrafficPanel from './AirportTrafficPanel.vue'
import AiQueryPanel from './AiQueryPanel.vue'
import AuthPanel from './AuthPanel.vue'
import WatchPanel from './WatchPanel.vue'
import ThemeMenu from './ThemeMenu.vue'
import { createAuth, type AuthUser } from './auth'
import type { FlightEvent } from './flightEvents'
import { useAircraftTrack } from './useAircraftTrack'
import type { Aircraft, Bounds } from './aircraft'
import { loadAircraftDetail } from './aircraftDetail'
import { apiBase, mockMode, useAircraftStream } from './useAircraftStream'
import { sourceCredits } from './sourceCredits'

const importSource = import.meta.env.VITE_DATA_SOURCE
const aiQuery = mockMode || import.meta.env.VITE_AI_QUERY === 'on'
const watchItems = mockMode || import.meta.env.VITE_WATCH_ITEMS === 'on'
const map = ref<InstanceType<typeof MapView>>()
const altitude = ref(0)
type Panel = 'events' | 'traffic' | 'ai' | 'auth' | 'watch'
const user = ref<AuthUser>()
const auth = createAuth({
  base: apiBase,
  onChange: (value) => {
    user.value = value
  },
})
const continueTo = ref<'ai' | 'watch'>()
const watchPrefill = ref('')
const aiQuestion = ref('')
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
  continueTo.value = undefined
  panel.value = undefined
}

watch(user, (value) => {
  if (!value) return
  sessionExpired.value = false
  if (continueTo.value && panel.value === 'auth') {
    panel.value = continueTo.value
    continueTo.value = undefined
  }
})

watch(user, (value) => {
  if (value || panel.value !== 'ai') return
  continueTo.value = 'ai'
  panel.value = 'auth'
})

async function openAi() {
  if (panel.value !== 'ai' && !auth.current() && !(await auth.restore())) {
    continueTo.value = 'ai'
    panel.value = 'auth'
    select()
    return
  }
  togglePanel('ai')
}

async function openWatch(icao24 = '') {
  watchPrefill.value = icao24
  if (panel.value !== 'watch' && !auth.current() && !(await auth.restore())) {
    continueTo.value = 'watch'
    panel.value = 'auth'
    select()
    return
  }
  if (icao24) {
    continueTo.value = undefined
    panel.value = 'watch'
    select()
  } else togglePanel('watch')
}

async function requireLogin() {
  await auth.logout()
  sessionExpired.value = true
  continueTo.value = panel.value === 'watch' ? 'watch' : 'ai'
  panel.value = 'auth'
}

function syncAuth(event: StorageEvent) {
  auth.handleStorage(event.key, event.newValue)
}

function togglePanel(next: Panel) {
  continueTo.value = undefined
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
  const result = await loadAircraftDetail(apiBase, id, controller.signal)
  if (!result) return
  if ('aircraft' in result) {
    detail.value = result.aircraft
    detailState.value = ''
  } else detailState.value = result.notice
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
const altitudeText = computed(() =>
  altitude.value ? measure(altitude.value, 'ft') + ' 이상' : '모든 고도',
)

onMounted(() => {
  void auth.restore()
  window.addEventListener('storage', syncAuth)
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onUnmounted(() => {
  window.clearInterval(timer)
  window.removeEventListener('storage', syncAuth)
})
</script>

<template>
  <main class="workspace">
    <header class="header">
      <div class="identity">
        <img class="brand-logo" :src="logo" alt="" width="32" height="32" />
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
          운항 이벤트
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
          v-if="aiQuery"
          type="button"
          class="reset"
          aria-label="AI 질의"
          :aria-pressed="panel === 'ai'"
          @click="openAi"
        >
          <span class="ai-icon" aria-hidden="true"></span>AI
        </button>
        <button
          v-if="watchItems"
          type="button"
          class="reset"
          :aria-pressed="panel === 'watch'"
          @click="openWatch()"
        >
          관심 항공기
        </button>
        <button
          type="button"
          class="reset"
          :aria-pressed="panel === 'auth'"
          @click="togglePanel('auth')"
        >
          {{ user ? user.displayName : '로그인' }}
        </button>
        <div class="altitude" :class="{ active: altitude > 0 }">
          <label for="altitude-min">최저 고도</label>
          <output for="altitude-min">{{ altitudeText }}</output>
          <input
            id="altitude-min"
            v-model.number="altitude"
            type="range"
            min="0"
            max="40000"
            step="1000"
            :aria-valuetext="altitudeText"
          />
        </div>
        <button class="reset" @click="map?.reset()">기본 위치로</button>
        <ThemeMenu />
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
      <AuthPanel
        v-else-if="panel === 'auth'"
        :auth="auth"
        :user="user"
        :required="continueTo"
        :expired="sessionExpired"
        @close="closeAuth"
      />
      <WatchPanel
        v-else-if="panel === 'watch'"
        :auth="auth"
        :prefill="watchPrefill"
        @unauthorized="requireLogin"
        @select="showAircraft"
        @close="panel = undefined"
      />
      <AiQueryPanel
        v-else-if="panel === 'ai'"
        v-model="aiQuestion"
        :auth="auth"
        @unauthorized="requireLogin"
        @close="panel = undefined"
      />
      <aside v-else-if="selectedId" class="details" aria-label="항공기 상세">
        <div class="details-heading">
          <div>
            <p>항공기 상세</p>
            <h2 class="callsign">{{ current?.callsign || selectedId.toUpperCase() }}</h2>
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
        <button v-if="watchItems" type="button" class="watch-add" @click="openWatch(selectedId)">
          관심 항공기에 담기
        </button>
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
      <span
        class="connection"
        :class="{
          live: status === '실시간',
          error: status === '재연결 중' || status === '지도 범위 오류',
        }"
        role="status"
        >{{ status }}</span
      >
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
