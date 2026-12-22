<script setup lang="ts">
import { ref } from 'vue'
import { apiBase } from './useAircraftStream'
import { eventLabel, eventLabels, eventTime, parseEvents, type FlightEvent } from './flightEvents'
import { usePanelRequest } from './usePanelRequest'

const props = defineProps<{ streamTime?: number }>()
const emit = defineEmits<{ close: []; select: [FlightEvent] }>()
const type = ref('')
const aircraft = ref('')
const airport = ref('')
const hours = ref(0)
const query = ref('limit=100')
const inputError = ref('')
const {
  value: events,
  state,
  refresh,
} = usePanelRequest(() => apiBase + '/events?' + query.value, parseEvents)

function apply() {
  const id = aircraft.value.trim().toLowerCase()
  const code = airport.value.trim().toUpperCase()
  inputError.value = ''
  if (id && !/^[0-9a-f]{6}$/.test(id)) {
    inputError.value = 'ICAO24는 6자리 16진수로 입력하세요.'
    return
  }
  if (code && !/^[A-Z]{4}$/.test(code)) {
    inputError.value = '공항 ICAO 코드는 영문 4자로 입력하세요.'
    return
  }

  const params = new URLSearchParams({ limit: '100' })
  if (type.value) params.set('type', type.value)
  if (id) params.set('icao24', id)
  if (code) params.set('airport', code)
  if (hours.value) {
    if (props.streamTime === undefined) {
      inputError.value = '데이터 기준 시각을 기다리고 있습니다.'
      return
    }
    params.set('to_ms', String(props.streamTime))
    params.set('from_ms', String(Math.max(0, props.streamTime - hours.value * 3_600_000)))
  }
  if (query.value === params.toString()) refresh()
  else query.value = params.toString()
}
</script>

<template>
  <aside class="details" aria-label="운항 이벤트">
    <div class="details-heading">
      <h2>운항 이벤트</h2>
      <button type="button" class="close" aria-label="운항 이벤트 닫기" @click="emit('close')">
        ×
      </button>
    </div>
    <p class="panel-description">
      이륙·착륙, 공항 구역 출입, 비상 신호, 급강하, 신호 소실을 자동 감지한 기록입니다.
    </p>
    <form class="aviation-filters" @submit.prevent="apply">
      <label
        >이벤트 유형
        <select v-model="type">
          <option value="">전체</option>
          <option v-for="(name, key) in eventLabels" :key="key" :value="key">{{ name }}</option>
        </select>
      </label>
      <label>ICAO24 <input v-model="aircraft" maxlength="6" placeholder="71be12" /></label>
      <label>공항 ICAO <input v-model="airport" maxlength="4" placeholder="RKSI" /></label>
      <label
        >조회 기간
        <select v-model.number="hours">
          <option :value="0">최신 100건</option>
          <option :value="1">최근 1시간</option>
          <option :value="6">최근 6시간</option>
          <option :value="24">최근 24시간</option>
        </select>
      </label>
      <button type="submit">조회</button>
    </form>
    <p v-if="inputError" class="notice" role="alert">{{ inputError }}</p>
    <p v-if="state === 'loading'" class="notice" role="status">이벤트 불러오는 중</p>
    <p v-else-if="state === 'unavailable'" class="notice" role="status">
      이벤트 서버 준비 중입니다.
    </p>
    <p v-else-if="state === 'error' || state === 'missing'" class="notice" role="status">
      이벤트를 불러오지 못했습니다.
    </p>
    <p v-else-if="!events?.length" class="notice" role="status">
      조건에 해당하는 이벤트가 없습니다.
    </p>
    <ol v-else class="aviation-rows">
      <li v-for="event in events" :key="event.event_id">
        <strong>{{ eventLabel(event.type) }}</strong>
        <button type="button" @click="emit('select', event)">
          {{ event.callsign || event.icao24.toUpperCase() }}
        </button>
        <small
          >{{ eventTime(event.ts_event_ms)
          }}{{ event.airport_icao ? ' · ' + event.airport_icao : '' }}</small
        >
        <details v-if="event.details && Object.keys(event.details).length">
          <summary>이벤트 상세</summary>
          <pre>{{ JSON.stringify(event.details, null, 2) }}</pre>
        </details>
      </li>
    </ol>
  </aside>
</template>
