<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AccountResult, AuthResult } from './auth'
import { useAuthStore } from './stores/auth'
import { mockMode } from './useAircraftStream'
import { passwordProblem, passwordRuleText } from './passwordRule'

const emit = defineEmits<{ close: [] }>()
const accountManage = mockMode || import.meta.env.VITE_ACCOUNT_MANAGE === 'on'
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const auth = authStore.client
const user = computed(() => authStore.user)
const expired = computed(() => authStore.sessionExpired)
const required = computed(() => {
  const target = String(route.query.redirect ?? '')
  if (target.startsWith('/watch')) return 'watch'
  return target.startsWith('/ai') ? 'ai' : undefined
})
const mode = computed(() => (route.name === 'register' ? 'register' : 'login'))
const email = ref('')
const password = ref('')
const displayName = ref('')
const feedback = ref('')
const pending = ref(false)
const view = ref<'show' | 'edit' | 'withdraw'>('show')
const nameDraft = ref('')
const withdrawPassword = ref('')
const nameMax = 50
const messages = {
  duplicate: '이미 가입된 이메일입니다.',
  credentials: '이메일 또는 비밀번호를 다시 확인하세요.',
  limited: '시도 횟수가 많습니다. 잠시 후 다시 시도하세요.',
  unavailable: '서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.',
  password: '비밀번호가 맞지 않습니다.',
  unauthorized: '세션이 만료됐습니다. 다시 로그인하세요.',
}
const nameProblem = `닉네임은 1~${nameMax}자로 입력하세요.`
const invalidParams: Record<string, string> = {
  email: '이메일 형식을 확인하세요.',
  password: passwordRuleText,
  display_name: nameProblem,
}

function localProblem() {
  if (mode.value === 'login') return ''
  const weak = passwordProblem(password.value)
  if (weak) return weak
  const name = displayName.value.trim()
  if (!name || name.length > nameMax) return invalidParams.display_name
  return ''
}

function describe(result: AuthResult) {
  if (result.kind === 'ready') return ''
  if (result.kind === 'invalid')
    return (result.param && invalidParams[result.param]) || '입력한 내용을 확인하세요.'
  return messages[result.kind]
}

async function submit() {
  if (pending.value) return
  const problem = localProblem()
  if (problem) {
    feedback.value = problem
    return
  }
  pending.value = true
  feedback.value = ''
  const result =
    mode.value === 'login'
      ? await auth.login(email.value, password.value)
      : await auth.signup(email.value, password.value, displayName.value)
  pending.value = false
  password.value = ''
  if (result.kind === 'ready') email.value = ''
  feedback.value = describe(result)
}

function switchMode(next: 'login' | 'register') {
  feedback.value = ''
  password.value = ''
  void router.push({ name: next, query: route.query })
}

async function logout() {
  await auth.logout()
  await router.replace('/login')
  email.value = ''
  feedback.value = '로그아웃했습니다.'
}

function describeAccount(result: AccountResult) {
  if (result.kind === 'ready') return ''
  if (result.kind === 'invalid')
    return (result.param && invalidParams[result.param]) || '입력한 내용을 확인하세요.'
  return messages[result.kind]
}

function startEdit() {
  nameDraft.value = user.value?.displayName ?? ''
  feedback.value = ''
  view.value = 'edit'
}

function startWithdraw() {
  withdrawPassword.value = ''
  feedback.value = ''
  view.value = 'withdraw'
}

function cancel() {
  view.value = 'show'
  withdrawPassword.value = ''
  feedback.value = ''
}

async function saveName() {
  if (pending.value) return
  const name = nameDraft.value.trim()
  if (!name || name.length > nameMax) {
    feedback.value = nameProblem
    return
  }
  if (name === user.value?.displayName) {
    cancel()
    return
  }
  pending.value = true
  feedback.value = ''
  const result = await auth.updateName(name)
  pending.value = false
  if (result.kind === 'ready') {
    view.value = 'show'
    feedback.value = '닉네임을 변경했습니다.'
  } else feedback.value = describeAccount(result)
}

async function withdraw() {
  if (pending.value) return
  if (!withdrawPassword.value) {
    feedback.value = messages.password
    return
  }
  pending.value = true
  feedback.value = ''
  const result = await auth.deleteAccount(withdrawPassword.value)
  pending.value = false
  withdrawPassword.value = ''
  if (result.kind === 'ready') {
    view.value = 'show'
    email.value = ''
    feedback.value = '탈퇴했습니다. 계정이 삭제됐습니다.'
  } else feedback.value = describeAccount(result)
}

watch(
  () => user.value?.id,
  () => {
    view.value = 'show'
    withdrawPassword.value = ''
  },
)
</script>

<template>
  <aside class="details" aria-label="계정">
    <div class="details-heading">
      <div>
        <p v-if="mockMode">모의 데이터</p>
        <h2>{{ user ? '내 계정' : mode === 'login' ? '로그인' : '회원가입' }}</h2>
      </div>
      <button type="button" class="close" aria-label="계정 패널 닫기" @click="emit('close')">
        ×
      </button>
    </div>

    <template v-if="user">
      <dl>
        <div>
          <dt>닉네임</dt>
          <dd>{{ user.displayName }}</dd>
        </div>
        <div>
          <dt>이메일</dt>
          <dd>{{ user.email }} <small class="fixed">변경 불가</small></dd>
        </div>
      </dl>
      <form v-if="view === 'edit'" class="aviation-filters account-form" @submit.prevent="saveName">
        <label
          >닉네임
          <input
            v-model="nameDraft"
            type="text"
            :maxlength="nameMax"
            required
            autocomplete="nickname"
          />
        </label>
        <p class="notice">이메일은 변경할 수 없습니다. 닉네임은 1~{{ nameMax }}자입니다.</p>
        <div class="account-actions">
          <button type="submit" :disabled="pending">저장</button>
          <button type="button" :disabled="pending" @click="cancel">취소</button>
        </div>
      </form>
      <form
        v-else-if="view === 'withdraw'"
        class="aviation-filters account-form"
        @submit.prevent="withdraw"
      >
        <p class="notice" role="alert">
          탈퇴하면 계정과 작성한 관심 항공기·메모가 삭제되고 되돌릴 수 없습니다. 계속하려면
          비밀번호를 입력하세요.
        </p>
        <label
          >비밀번호
          <input
            v-model="withdrawPassword"
            type="password"
            required
            autocomplete="current-password"
          />
        </label>
        <div class="account-actions">
          <button type="submit" class="danger" :disabled="pending">탈퇴하기</button>
          <button type="button" :disabled="pending" @click="cancel">취소</button>
        </div>
      </form>
      <div v-else class="account-actions">
        <button v-if="accountManage" type="button" @click="startEdit">닉네임 수정</button>
        <button type="button" @click="logout">로그아웃</button>
        <button v-if="accountManage" type="button" class="danger" @click="startWithdraw">
          회원 탈퇴
        </button>
      </div>
    </template>
    <template v-else>
      <p v-if="required && !expired" class="notice" role="status">
        {{ required === 'watch' ? '관심 항공기를' : 'AI 질의를' }} 열려면 로그인하세요.
      </p>
      <p v-if="expired" class="notice" role="status">세션이 만료됐습니다. 다시 로그인하세요.</p>
      <form class="aviation-filters account-form" @submit.prevent="submit">
        <label
          >이메일
          <input
            v-model="email"
            type="email"
            maxlength="254"
            required
            autocomplete="username"
            placeholder="pilot@example.com"
          />
        </label>
        <label v-if="mode === 'register'"
          >닉네임
          <input
            v-model="displayName"
            type="text"
            :maxlength="nameMax"
            required
            autocomplete="nickname"
          />
        </label>
        <label
          >비밀번호
          <input
            v-model="password"
            type="password"
            required
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          />
        </label>
        <p v-if="mode === 'register'" class="notice">
          {{ passwordRuleText }}
        </p>
        <p v-if="mockMode" class="notice">
          모의 서버 예시 계정: pilot@example.test / scope1090-demo
        </p>
        <button type="submit" :disabled="pending">
          {{ mode === 'login' ? '로그인' : '회원가입' }}
        </button>
      </form>
      <div class="account-actions">
        <button v-if="mode === 'login'" type="button" @click="switchMode('register')">
          회원가입
        </button>
        <button v-else type="button" @click="switchMode('login')">로그인으로 돌아가기</button>
      </div>
    </template>
    <p v-if="feedback" class="notice" role="status">{{ feedback }}</p>
  </aside>
</template>

<style scoped>
.account-form {
  grid-template-columns: 1fr;
}
.account-form p {
  margin: 0;
}
.account-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.65rem;
}
.fixed {
  margin-left: 0.35rem;
  color: var(--muted);
  font-size: 0.72rem;
}
</style>
