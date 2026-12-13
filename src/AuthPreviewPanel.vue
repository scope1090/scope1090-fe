<script setup lang="ts">
import { ref } from 'vue'
import {
  demoEmail,
  demoPassword,
  type createMockAuth,
  type PreviewAuthResult,
  type PreviewSession,
} from './mockAuth'

const props = defineProps<{
  auth: ReturnType<typeof createMockAuth>
  session?: PreviewSession
  required: boolean
  expired: boolean
}>()
const emit = defineEmits<{ close: []; session: [PreviewSession | undefined] }>()
const mode = ref<'login' | 'register'>('login')
const email = ref('')
const password = ref('')
const feedback = ref('')
const messages = {
  invalid: '가입에는 @example.test 이메일과 테스트 비밀번호를 사용하세요.',
  duplicate: '이 테스트 계정은 이미 등록되어 있습니다.',
  credentials: '테스트 이메일 또는 비밀번호를 다시 확인하세요.',
  limited: '시도 횟수가 초과됐습니다. 30초 뒤 다시 시도하세요.',
  expired: '세션이 만료됐습니다. 다시 로그인하세요.',
}
const time = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function handle(result: PreviewAuthResult) {
  if (result.kind === 'ready') {
    feedback.value = ''
    emit('session', result.session)
  } else {
    feedback.value = messages[result.kind]
    if (result.kind === 'expired') emit('session', undefined)
  }
}

function submit() {
  const result = props.auth[mode.value](email.value, password.value)
  password.value = ''
  handle(result)
}

function switchMode(next: typeof mode.value) {
  mode.value = next
  feedback.value = ''
  password.value = ''
}

function logout() {
  props.auth.logout()
  feedback.value = '테스트 계정에서 로그아웃했습니다.'
  emit('session', undefined)
}

function useDemoAccount() {
  email.value = demoEmail
  password.value = demoPassword
  submit()
}
</script>

<template>
  <aside class="details" aria-label="모의 계정">
    <div class="details-heading">
      <div>
        <p>개발용 미리보기</p>
        <h2>
          {{ session ? '모의 계정' : mode === 'login' ? '테스트 로그인' : '테스트 회원가입' }}
        </h2>
      </div>
      <button type="button" class="close" aria-label="계정 패널 닫기" @click="emit('close')">
        ×
      </button>
    </div>

    <template v-if="session">
      <dl>
        <div>
          <dt>테스트 이메일</dt>
          <dd>{{ session.email }}</dd>
        </div>
        <div>
          <dt>세션 만료</dt>
          <dd>{{ time.format(session.expiresAt) }} KST</dd>
        </div>
      </dl>
      <div class="account-actions">
        <button type="button" @click="handle(auth.refresh())">세션 갱신</button>
        <button type="button" @click="logout">로그아웃</button>
      </div>
    </template>
    <template v-else>
      <p v-if="required && !expired" class="notice" role="status">
        AI 질의를 열려면 테스트 계정으로 로그인하세요.
      </p>
      <p v-if="expired" class="notice" role="status">
        테스트 세션이 만료됐습니다. 다시 로그인하세요.
      </p>
      <form class="aviation-filters account-form" autocomplete="off" @submit.prevent="submit">
        <label
          >테스트 이메일
          <input
            v-model="email"
            type="email"
            maxlength="77"
            required
            placeholder="pilot@example.test"
          />
        </label>
        <label
          >테스트 비밀번호
          <input v-model="password" type="password" maxlength="64" autocomplete="off" required />
        </label>
        <p v-if="mode === 'register'" class="notice">
          가입은 @example.test 이메일과 {{ demoPassword }}로 테스트할 수 있습니다.
        </p>
        <button type="submit">{{ mode === 'login' ? '로그인' : '가입하고 로그인' }}</button>
      </form>
      <div class="account-actions">
        <template v-if="mode === 'login'">
          <button type="button" @click="useDemoAccount">예시 계정으로 로그인</button>
          <button type="button" @click="switchMode('register')">테스트 회원가입</button>
        </template>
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
  border: 1px solid #8fb7b2;
  border-radius: 5px;
  background: #f9fbfa;
  color: #14262e;
  font-size: 0.8rem;
}
</style>
