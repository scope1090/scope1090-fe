<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { Auth } from './auth'
import { eventTime } from './flightEvents'
import {
  createWatchApi,
  normalizeIcao24,
  watchMemoMax,
  watchMessages,
  watchPageSize,
  type WatchFailure,
  type WatchItem,
} from './watchItems'

const props = defineProps<{ auth: Auth; prefill?: string }>()
const emit = defineEmits<{ close: []; unauthorized: []; select: [string] }>()
const api = createWatchApi(props.auth)
const items = ref<WatchItem[]>([])
const mineOnly = ref(false)
const offset = ref(0)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const feedback = ref('')
const pending = ref(false)
const icao = ref(props.prefill ?? '')
const memo = ref('')
const editingId = ref<number>()
const editMemo = ref('')
const deletingId = ref<number>()
let loadCount = 0

function fail(kind: WatchFailure, param?: string) {
  if (kind === 'unauthorized') {
    emit('unauthorized')
    return
  }
  if (kind === 'invalid' && param === 'icao24') {
    feedback.value = 'ICAO24는 6자리 16진수로 입력하세요.'
    return
  }
  if (kind === 'invalid' && param === 'memo') {
    feedback.value = `메모는 ${watchMemoMax}자 이내로 입력하세요.`
    return
  }
  feedback.value = watchMessages[kind]
}

async function load() {
  const current = ++loadCount
  state.value = 'loading'
  const result = await api.list(mineOnly.value, offset.value)
  if (current !== loadCount) return
  if (result.kind !== 'ready') {
    state.value = 'error'
    fail(result.kind, result.param)
    return
  }
  items.value = result.value
  state.value = 'ready'
}

function changeScope() {
  offset.value = 0
  editingId.value = undefined
  deletingId.value = undefined
  void load()
}

function page(step: number) {
  offset.value = Math.max(0, offset.value + step * watchPageSize)
  void load()
}

async function add() {
  if (pending.value) return
  const id = normalizeIcao24(icao.value)
  feedback.value = ''
  if (!id) {
    feedback.value = 'ICAO24는 6자리 16진수로 입력하세요.'
    return
  }
  if (memo.value.trim().length > watchMemoMax) {
    feedback.value = `메모는 ${watchMemoMax}자 이내로 입력하세요.`
    return
  }
  pending.value = true
  const result = await api.add(id, memo.value)
  pending.value = false
  if (result.kind !== 'ready') return fail(result.kind, result.param)
  icao.value = ''
  memo.value = ''
  feedback.value = '관심 항공기에 담았습니다.'
  offset.value = 0
  await load()
}

function startEdit(item: WatchItem) {
  editingId.value = item.id
  editMemo.value = item.memo ?? ''
  deletingId.value = undefined
  feedback.value = ''
}

async function saveEdit(item: WatchItem) {
  if (pending.value) return
  if (editMemo.value.trim().length > watchMemoMax) {
    feedback.value = `메모는 ${watchMemoMax}자 이내로 입력하세요.`
    return
  }
  pending.value = true
  const result = await api.updateMemo(item.id, editMemo.value)
  pending.value = false
  if (result.kind !== 'ready') {
    if (result.kind === 'missing') await load()
    return fail(result.kind, result.param)
  }
  editingId.value = undefined
  feedback.value = '메모를 수정했습니다.'
  await load()
}

function startDelete(item: WatchItem) {
  deletingId.value = item.id
  editingId.value = undefined
  feedback.value = ''
}

async function confirmDelete(item: WatchItem) {
  if (pending.value) return
  pending.value = true
  const result = await api.remove(item.id)
  pending.value = false
  deletingId.value = undefined
  if (result.kind !== 'ready' && result.kind !== 'missing') return fail(result.kind, result.param)
  feedback.value = result.kind === 'ready' ? '삭제했습니다.' : watchMessages.missing
  if (items.value.length === 1 && offset.value > 0) offset.value -= watchPageSize
  await load()
}

watch(
  () => props.prefill,
  (value) => {
    if (value) icao.value = value
  },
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
      <button type="submit" :disabled="pending">담기</button>
    </form>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
    <label class="scope">
      <input v-model="mineOnly" type="checkbox" @change="changeScope" /> 내가 담은 항공기만 보기
    </label>
    <p class="notice">전체 회원의 항목이 보이고, 메모는 작성자 본인에게만 보입니다.</p>
    <p v-if="state === 'loading'" class="notice" role="status">불러오는 중</p>
    <p v-else-if="state === 'error'" class="notice" role="status">
      목록을 불러오지 못했습니다.
      <button type="button" @click="load">다시 시도</button>
    </p>
    <p v-else-if="!items.length" class="notice" role="status">담은 항공기가 없습니다.</p>
    <ol v-else class="aviation-rows">
      <li v-for="item in items" :key="item.id">
        <strong>
          <button
            type="button"
            :aria-label="item.icao24 + ' 지도에서 보기'"
            @click="emit('select', item.icao24)"
          >
            {{ item.icao24.toUpperCase() }}
          </button>
          <span v-if="item.mine" class="badge">내 항목</span>
        </strong>
        <small>{{ item.authorName }} · {{ eventTime(item.updatedMs) }}</small>
        <form v-if="editingId === item.id" class="inline-form" @submit.prevent="saveEdit(item)">
          <textarea v-model="editMemo" rows="2" :maxlength="watchMemoMax" aria-label="메모" />
          <div class="row-actions">
            <button type="submit" :disabled="pending">저장</button>
            <button type="button" :disabled="pending" @click="editingId = undefined">취소</button>
          </div>
        </form>
        <p v-else-if="item.memo" class="memo">{{ item.memo }}</p>
        <div v-if="item.mine && editingId !== item.id" class="row-actions">
          <template v-if="deletingId === item.id">
            <span class="confirm">삭제하면 되돌릴 수 없습니다.</span>
            <button type="button" class="danger" :disabled="pending" @click="confirmDelete(item)">
              삭제 확인
            </button>
            <button type="button" :disabled="pending" @click="deletingId = undefined">취소</button>
          </template>
          <template v-else>
            <button type="button" @click="startEdit(item)">메모 수정</button>
            <button type="button" class="danger" @click="startDelete(item)">삭제</button>
          </template>
        </div>
      </li>
    </ol>
    <div
      v-if="state === 'ready' && (offset > 0 || items.length === watchPageSize)"
      class="row-actions"
    >
      <button type="button" :disabled="offset === 0" @click="page(-1)">이전</button>
      <button type="button" :disabled="items.length < watchPageSize" @click="page(1)">다음</button>
    </div>
  </aside>
</template>

<style scoped>
.watch-form {
  grid-template-columns: 1fr;
}
.watch-form textarea,
.inline-form textarea {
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
.memo {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  margin-top: 0.3rem;
}
.row-actions button {
  min-height: 1.8rem;
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--control-border);
  border-radius: 5px;
  background: var(--bg);
  color: var(--text);
  font-size: 0.78rem;
  text-decoration: none;
}
.row-actions button.danger {
  border-color: var(--err);
  color: var(--err);
}
.confirm {
  color: var(--err);
  font-size: 0.78rem;
}
</style>
