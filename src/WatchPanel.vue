<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { eventTime } from './flightEvents'
import { useUiStore } from './stores/ui'
import { useWatchStore } from './stores/watch'
import { watchProblem } from './watchFeedback'
import { normalizeIcao24, watchMemoMax, watchPageSize, type WatchFailure } from './watchItems'

const emit = defineEmits<{ close: []; unauthorized: []; select: [string] }>()
const router = useRouter()
const store = useWatchStore()
const ui = useUiStore()
const feedback = ref(store.notice)
store.notice = ''
const pending = ref(false)
const icao = ref('')
const memo = ref('')

function fail(kind: WatchFailure, param?: string) {
  if (kind === 'unauthorized') emit('unauthorized')
  else feedback.value = watchProblem(kind, param)
}

async function load() {
  const result = await store.load()
  if (result && result.kind !== 'ready') fail(result.kind, result.param)
}

function changeScope() {
  store.offset = 0
  void load()
}

function page(step: number) {
  store.offset = Math.max(0, store.offset + step * watchPageSize)
  void load()
}

async function add() {
  if (pending.value) return
  const id = normalizeIcao24(icao.value)
  feedback.value = ''
  if (!id) {
    feedback.value = watchProblem('invalid', 'icao24')
    return
  }
  if (memo.value.trim().length > watchMemoMax) {
    feedback.value = watchProblem('invalid', 'memo')
    return
  }
  pending.value = true
  const result = await store.add(id, memo.value)
  pending.value = false
  if (result.kind !== 'ready') return fail(result.kind, result.param)
  icao.value = ''
  memo.value = ''
  feedback.value = '관심 항공기로 등록했습니다.'
  await load()
}

watch(
  () => ui.watchPrefill,
  (value) => {
    if (!value) return
    icao.value = value
    ui.watchPrefill = ''
  },
  { immediate: true },
)
onMounted(load)
</script>

<template>
  <aside class="details" aria-label="관심 항공기">
    <div class="details-heading">
      <h2>관심 항공기</h2>
      <button type="button" class="close" aria-label="관심 항공기 닫기" @click="emit('close')">
        ×
      </button>
    </div>
    <form class="aviation-filters watch-form" @submit.prevent="add">
      <label
        >ICAO24 <input v-model="icao" maxlength="6" placeholder="71be12" autocomplete="off"
      /></label>
      <label
        >메모 (선택)
        <textarea v-model="memo" rows="2" :maxlength="watchMemoMax" />
      </label>
      <button type="submit" :disabled="pending">등록</button>
    </form>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
    <label class="scope">
      <input v-model="store.mineOnly" type="checkbox" @change="changeScope" /> 내가 등록한 항공기만
      보기
    </label>
    <p class="notice">전체 회원의 항목이 보이고, 메모는 작성자 본인에게만 보입니다.</p>
    <p v-if="store.state === 'loading'" class="notice" role="status">불러오는 중</p>
    <p v-else-if="store.state === 'error'" class="notice" role="status">
      목록을 불러오지 못했습니다.
      <button type="button" @click="load">다시 시도</button>
    </p>
    <p v-else-if="!store.items.length" class="notice" role="status">등록한 항공기가 없습니다.</p>
    <ol v-else class="aviation-rows">
      <li v-for="item in store.items" :key="item.id">
        <strong>
          <button
            type="button"
            :aria-label="item.icao24 + ' 상세 보기'"
            @click="router.push({ name: 'watch-detail', params: { id: item.id } })"
          >
            {{ item.icao24.toUpperCase() }}
          </button>
          <span v-if="item.mine" class="badge">내 항목</span>
        </strong>
        <small>{{ item.authorName }} · {{ eventTime(item.updatedMs) }}</small>
      </li>
    </ol>
    <div
      v-if="store.state === 'ready' && (store.offset > 0 || store.items.length === watchPageSize)"
      class="row-actions"
    >
      <button type="button" :disabled="store.offset === 0" @click="page(-1)">이전</button>
      <button type="button" :disabled="store.items.length < watchPageSize" @click="page(1)">
        다음
      </button>
    </div>
  </aside>
</template>

<style scoped>
.watch-form {
  grid-template-columns: 1fr;
}
.watch-form textarea {
  width: 100%;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--control-border);
  border-radius: 5px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  resize: vertical;
}
.scope {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  font-size: 0.8rem;
}
.badge {
  margin-left: 0.4rem;
  padding: 0.05rem 0.35rem;
  border: 1px solid var(--accent);
  border-radius: 4px;
  color: var(--accent);
  font-size: 0.7rem;
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  margin-top: 0.3rem;
}
</style>
