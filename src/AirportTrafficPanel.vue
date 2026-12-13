<script setup lang="ts">
import { ref } from 'vue'
import { airports, parseAirportTraffic } from './airportTraffic'
import { eventLabel, eventTime } from './flightEvents'
import { apiBase } from './useAircraftStream'
import { usePanelRequest } from './usePanelRequest'
import type { Aircraft } from './aircraft'

const emit = defineEmits<{ close: []; select: [Aircraft] }>()
const airport = ref('RKSI')
const minutes = ref(60)
const {
  value: traffic,
  state,
  refresh,
} = usePanelRequest(
  () =>
    apiBase +
    '/airports/' +
    airport.value +
    '/traffic?' +
    new URLSearchParams({ window_min: String(minutes.value) }),
  parseAirportTraffic,
)
</script>

<template>
  <aside class="details" aria-label="공항 통행량">
    <div class="details-heading">
      <h2>공항 통행량</h2>
      <button type="button" class="close" aria-label="공항 통행량 닫기" @click="emit('close')">
        ×
      </button>
    </div>
    <form class="aviation-filters" @submit.prevent="refresh">
      <label
        >공항
        <select v-model="airport">
          <option v-for="(name, code) in airports" :key="code" :value="code">
            {{ name }} ({{ code }})
          </option>
        </select>
      </label>
      <label
        >조회 기간
        <select v-model.number="minutes">
          <option :value="30">최근 30분</option>
          <option :value="60">최근 1시간</option>
          <option :value="360">최근 6시간</option>
          <option :value="1440">최근 24시간</option>
        </select>
      </label>
      <button type="submit">다시 조회</button>
    </form>
    <p v-if="state === 'loading'" class="notice" role="status">통행량 불러오는 중</p>
    <p v-else-if="state === 'missing'" class="notice" role="status">공항 통행량 자료가 없습니다.</p>
    <p v-else-if="state === 'unavailable'" class="notice" role="status">
      통행량 서버 준비 중입니다.
    </p>
    <p v-else-if="state === 'error'" class="notice" role="status">통행량을 불러오지 못했습니다.</p>
    <template v-else-if="traffic">
      <dl>
        <div>
          <dt>구역 내 항공기</dt>
          <dd>{{ traffic.aircraft.length }}대</dd>
        </div>
        <div v-if="traffic.counts">
          <dt>이륙</dt>
          <dd>{{ traffic.counts.takeoffs }}건</dd>
        </div>
        <div v-if="traffic.counts">
          <dt>착륙</dt>
          <dd>{{ traffic.counts.landings }}건</dd>
        </div>
      </dl>
      <ul v-if="traffic.aircraft.length" class="aviation-rows" aria-label="구역 내 항공기">
        <li v-for="aircraft in traffic.aircraft" :key="aircraft.icao24">
          <button type="button" @click="emit('select', aircraft)">
            {{ aircraft.callsign || aircraft.icao24.toUpperCase() }}
          </button>
          <small
            >{{ aircraft.icao24.toUpperCase()
            }}{{ aircraft.phase ? ' · ' + aircraft.phase : '' }}</small
          >
        </li>
      </ul>
      <h3>최근 이착륙</h3>
      <p v-if="!traffic.events.length" class="notice">이 기간의 이착륙 기록이 없습니다.</p>
      <ol v-else class="aviation-rows">
        <li v-for="event in traffic.events" :key="event.event_id">
          <strong>{{ eventLabel(event.type) }}</strong>
          <span>{{ event.callsign || event.icao24.toUpperCase() }}</span>
          <small>{{ eventTime(event.ts_event_ms) }}</small>
        </li>
      </ol>
    </template>
  </aside>
</template>
