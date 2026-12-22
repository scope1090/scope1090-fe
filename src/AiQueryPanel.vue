<script setup lang="ts">
import { onUnmounted, ref, shallowRef } from 'vue'
import { claimText } from './aiClaimLabels'
import { aiQuestionLimit, requestAiQuery, type AiQueryOutcome } from './aiQuery'
import { eventTime } from './flightEvents'
import type { Auth } from './auth'
import { apiBase, mockMode } from './useAircraftStream'

const props = defineProps<{ auth: Auth }>()
const emit = defineEmits<{ close: []; unauthorized: [] }>()
const example = '현재 추적 중인 항공기는 몇 대야?'
const question = defineModel<string>({ default: '' })
const submitted = ref('')
const pending = ref(false)
const outcome = shallowRef<AiQueryOutcome>()
let active: AbortController | undefined
const errorMessages = {
  limited: '요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.',
  dailyLimit: '오늘 사용할 수 있는 AI 질의 횟수를 모두 썼습니다. 내일 다시 이용해 주세요.',
  unavailable: 'AI 질의 서버가 준비 중입니다.',
  disabled: 'AI 질의 기능이 꺼져 있습니다.',
  timeout: '30초 안에 응답을 받지 못했습니다. 다시 시도할 수 있습니다.',
  cancelled: '질의를 취소했습니다.',
  invalid: '질문을 입력하거나 500자 이내로 줄여 주세요.',
  unauthorized: '로그인이 필요합니다.',
  forbidden: 'AI 질의를 사용할 권한이 없습니다.',
  error: '질의 응답을 불러오지 못했습니다.',
}

const incomplete: Record<string, string> = {
  unverified: '검증을 통과하지 못해 확인된 사실을 제공할 수 없습니다.',
  output_truncated: '응답이 길어 끝까지 만들지 못했습니다.',
  iteration_limit: '조회 횟수 한도에 도달해 질의를 끝내지 못했습니다.',
  token_budget: '사용량 한도에 도달해 질의를 끝내지 못했습니다.',
  timeout: '서버에서 시간이 초과돼 질의를 끝내지 못했습니다.',
  repeated_call: '같은 조회가 반복돼 질의를 중단했습니다.',
}

function incompleteNotice(status?: string) {
  if (!status || status === 'completed') return ''
  return incomplete[status] ?? '질의를 끝까지 처리하지 못했습니다.'
}

async function ask() {
  if (pending.value || !question.value.trim()) return
  const controller = new AbortController()
  active = controller
  submitted.value = question.value.trim()
  pending.value = true
  outcome.value = undefined
  const send = (token?: string) =>
    requestAiQuery(apiBase + '/agent/query', submitted.value, controller.signal, undefined, token)
  let token = await props.auth.accessToken()
  let response: AiQueryOutcome = token ? await send(token) : { kind: 'unauthorized' }
  if (response.kind === 'unauthorized' && token && active === controller) {
    token = await props.auth.accessToken(true)
    response = token ? await send(token) : response
  }
  if (active !== controller) return
  if (response.kind === 'unauthorized') {
    pending.value = false
    active = undefined
    emit('unauthorized')
    return
  }
  outcome.value = response
  pending.value = false
  active = undefined
}

function cancel() {
  active?.abort()
}

onUnmounted(() => {
  const request = active
  active = undefined
  request?.abort()
})
</script>

<template>
  <aside class="details" aria-label="AI 항공 데이터 질의">
    <div class="details-heading">
      <div>
        <p v-if="mockMode">모의 데이터</p>
        <h2>AI</h2>
      </div>
      <button type="button" class="close" aria-label="AI 질의 닫기" @click="emit('close')">
        ×
      </button>
    </div>
    <p class="panel-description">
      추적 중인 항공기, 운항 이벤트, 공항 통행량에 대해 질문해 보세요.
    </p>
    <form class="aviation-filters query-form" @submit.prevent="ask">
      <label
        >항공 데이터 질문
        <textarea
          v-model="question"
          :maxlength="aiQuestionLimit"
          rows="3"
          placeholder="현재 추적 중인 항공기는 몇 대야?"
        />
      </label>
      <div class="query-actions">
        <button type="button" :disabled="pending" @click="question = example">
          예시 질문 사용
        </button>
        <button type="submit" :disabled="pending || !question.trim()">질문하기</button>
      </div>
    </form>
    <section v-if="submitted" class="query-result" :aria-busy="pending">
      <p class="submitted-question">{{ submitted }}</p>
      <template v-if="pending">
        <p class="notice" role="status">응답을 기다리는 중입니다.</p>
        <button type="button" @click="cancel">요청 취소</button>
      </template>
      <template v-else-if="outcome?.kind === 'ready'">
        <p v-if="outcome.result.factsAsOf !== undefined" class="query-time">
          데이터 기준 {{ eventTime(outcome.result.factsAsOf) }}
        </p>
        <p v-if="incompleteNotice(outcome.result.status)" class="notice" role="status">
          {{ incompleteNotice(outcome.result.status) }}
        </p>
        <template v-if="outcome.result.status === 'completed' && outcome.result.answer">
          <h3>응답</h3>
          <p class="query-answer">{{ outcome.result.answer }}</p>
        </template>
        <h3>확인된 사실</h3>
        <ul v-if="outcome.result.claims.length">
          <li v-for="(claim, index) in outcome.result.claims" :key="index">
            {{ claimText(claim) }}
          </li>
        </ul>
        <p v-else class="notice" role="status">이 질문에서 확인된 사실이 없습니다.</p>
        <template v-if="outcome.result.confidenceNote">
          <h3>AI 추정 및 한계</h3>
          <p class="query-confidence">{{ outcome.result.confidenceNote }}</p>
        </template>
      </template>
      <p v-else-if="outcome" class="notice" role="status">{{ errorMessages[outcome.kind] }}</p>
    </section>
  </aside>
</template>

<style scoped>
.query-form {
  grid-template-columns: 1fr;
}
.query-actions {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
}
.query-form textarea {
  width: 100%;
  resize: vertical;
  min-height: 5rem;
  padding: 0.5rem;
  border: 1px solid var(--control-border);
  border-radius: 5px;
  color: var(--text);
  background: var(--bg);
  font: inherit;
}
.query-result {
  border-top: 1px solid var(--line);
  padding-top: 0.75rem;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.query-result h3 {
  margin: 1rem 0 0.4rem;
  font-size: 0.9rem;
}
.query-result ul {
  margin: 0;
  padding-left: 1.2rem;
}
.submitted-question {
  font-weight: 600;
  margin: 0 0 0.55rem;
}
.query-time {
  color: var(--muted);
  font-size: 0.75rem;
}
.query-answer {
  margin: 0;
  white-space: pre-line;
}
.query-confidence {
  margin: 0;
  padding: 0.65rem;
  border-left: 3px solid var(--warn);
  background: color-mix(in srgb, var(--warn) 12%, var(--panel));
}
</style>
