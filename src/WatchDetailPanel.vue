<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { eventTime } from './flightEvents'
import { useWatchStore } from './stores/watch'
import { watchProblem } from './watchFeedback'
import { watchMemoMax, watchMessages, type WatchFailure } from './watchItems'

const emit = defineEmits<{ close: []; unauthorized: []; select: [string] }>()
const route = useRoute()
const router = useRouter()
const store = useWatchStore()
const id = computed(() => Number(route.params.id))
const item = computed(() => (store.selected?.id === id.value ? store.selected : undefined))
const feedback = ref('')
const loading = ref(true)
const pending = ref(false)
const editing = ref(false)
const deleting = ref(false)
const editMemo = ref('')

function fail(kind: WatchFailure, param?: string) {
  if (kind === 'unauthorized') emit('unauthorized')
  else feedback.value = watchProblem(kind, param)
}

async function load() {
  loading.value = true
  feedback.value = ''
  editing.value = false
  deleting.value = false
  const result = await store.open(id.value)
  if (!result) return
  loading.value = false
  if (result.kind !== 'ready') fail(result.kind, result.param)
}

function startEdit() {
  editMemo.value = item.value?.memo ?? ''
  editing.value = true
  deleting.value = false
  feedback.value = ''
}

async function saveEdit() {
  if (pending.value) return
  if (editMemo.value.trim().length > watchMemoMax) {
    feedback.value = watchProblem('invalid', 'memo')
    return
  }
  pending.value = true
  const result = await store.updateMemo(id.value, editMemo.value)
  pending.value = false
  if (result.kind !== 'ready') return fail(result.kind, result.param)
  editing.value = false
  feedback.value = '메모를 수정했습니다.'
}

async function confirmDelete() {
  if (pending.value) return
  pending.value = true
  const result = await store.remove(id.value)
  pending.value = false
  deleting.value = false
  if (result.kind !== 'ready' && result.kind !== 'missing') return fail(result.kind, result.param)
  store.notice = result.kind === 'ready' ? '삭제했습니다.' : watchMessages.missing
  await router.replace({ name: 'watch' })
}

watch(id, load, { immediate: true })
</script>

<template>
  <aside class="details" aria-label="관심 항공기 상세">
    <div class="details-heading">
      <div>
        <p>관심 항공기 상세</p>
        <h2 class="callsign">{{ item?.icao24.toUpperCase() ?? '—' }}</h2>
      </div>
      <button type="button" class="close" aria-label="상세 닫기" @click="emit('close')">×</button>
    </div>
    <div class="row-actions">
      <button type="button" @click="router.push({ name: 'watch' })">목록</button>
      <button v-if="item" type="button" @click="emit('select', item.icao24)">지도에서 보기</button>
    </div>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
    <p v-if="!item && loading" class="notice" role="status">불러오는 중</p>
    <p v-else-if="!item && !feedback" class="notice" role="status">항목을 표시할 수 없습니다.</p>
    <template v-if="item">
      <dl>
        <div>
          <dt>작성자</dt>
          <dd>{{ item.authorName }}</dd>
        </div>
        <div>
          <dt>등록 시각</dt>
          <dd>{{ eventTime(item.createdMs) }}</dd>
        </div>
        <div>
          <dt>수정 시각</dt>
          <dd>{{ eventTime(item.updatedMs) }}</dd>
        </div>
      </dl>
      <form v-if="editing" class="inline-form" @submit.prevent="saveEdit">
        <textarea v-model="editMemo" rows="3" :maxlength="watchMemoMax" aria-label="메모" />
        <div class="row-actions">
          <button type="submit" :disabled="pending">저장</button>
          <button type="button" :disabled="pending" @click="editing = false">취소</button>
        </div>
      </form>
      <p v-else-if="item.memo" class="memo">{{ item.memo }}</p>
      <div v-if="item.mine && !editing" class="row-actions">
        <template v-if="deleting">
          <span class="confirm">삭제하면 되돌릴 수 없습니다.</span>
          <button type="button" class="danger" :disabled="pending" @click="confirmDelete">
            삭제 확인
          </button>
          <button type="button" :disabled="pending" @click="deleting = false">취소</button>
        </template>
        <template v-else>
          <button type="button" @click="startEdit">메모 수정</button>
          <button type="button" class="danger" @click="deleting = true">삭제</button>
        </template>
      </div>
    </template>
  </aside>
</template>

<style scoped>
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
.memo {
  margin: 0.6rem 0 0;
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
.confirm {
  color: var(--err);
  font-size: 0.78rem;
}
</style>
