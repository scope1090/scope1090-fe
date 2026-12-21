<script setup lang="ts">
import { ref } from 'vue'
import type { Auth, AuthResult, AuthUser } from './auth'
import { mockMode } from './useAircraftStream'

const props = defineProps<{
  auth: Auth
  user?: AuthUser
  required: boolean
  expired: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const displayName = ref('')
const feedback = ref('')
const pending = ref(false)
const passwordMin = 10
const passwordMaxBytes = 72
const nameMax = 50
const messages = {
  duplicate: '이미 가입된 이메일입니다.',
  credentials: '이메일 또는 비밀번호를 다시 확인하세요.',
  limited: '시도 횟수가 많습니다. 잠시 후 다시 시도하세요.',
  unavailable: '서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.',
}
const invalidParams: Record<string, string> = {
  email: '이메일 형식을 확인하세요.',
  password: `비밀번호는 ${passwordMin}자 이상, ${passwordMaxBytes}바이트 이하여야 합니다.`,
  display_name: `표시 이름은 1~${nameMax}자로 입력하세요.`,
}

function localProblem() {
  if (mode.value === 'login') return ''
  if (
    password.value.length < passwordMin ||
    new TextEncoder().encode(password.value).length > passwordMaxBytes
  )
    return invalidParams.password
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
      ? await props.auth.login(email.value, password.value)
      : await props.auth.signup(email.value, password.value, displayName.value)
  pending.value = false
  password.value = ''
  feedback.value = describe(result)
}

function switchMode(next: typeof mode.value) {
  mode.value = next
  feedback.value = ''
  password.value = ''
}

async function logout() {
  await props.auth.logout()
  feedback.value = '로그아웃했습니다.'
}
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
          <dt>표시 이름</dt>
          <dd>{{ user.displayName }}</dd>
        </div>
        <div>
          <dt>이메일</dt>
          <dd>{{ user.email }}</dd>
        </div>
      </dl>
      <div class="account-actions">
        <button type="button" @click="logout">로그아웃</button>
      </div>
    </template>
    <template v-else>
      <p v-if="required && !expired" class="notice" role="status">AI 질의를 열려면 로그인하세요.</p>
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
          >표시 이름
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
          비밀번호는 {{ passwordMin }}자 이상 {{ passwordMaxBytes }}바이트 이하로 입력하세요.
        </p>
        <p v-if="mockMode" class="notice">
          모의 서버 예시 계정: pilot@example.test / scope1090-demo
        </p>
        <button type="submit" :disabled="pending">
          {{ mode === 'login' ? '로그인' : '가입하고 로그인' }}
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
.account-actions button {
  min-height: 2rem;
  padding: 0.25rem 0.45rem;
  border: 1px solid var(--control-border);
  border-radius: 5px;
  background: var(--bg);
  color: var(--text);
  font-size: 0.8rem;
}
</style>
