import { defineStore } from 'pinia'
import { computed, markRaw, ref } from 'vue'
import { createAuth, type AuthUser } from '../auth'
import { apiBase } from '../useAircraftStream'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser>()
  const sessionExpired = ref(false)
  const client = markRaw(
    createAuth({
      base: apiBase,
      onChange: (value) => {
        user.value = value
        if (value) sessionExpired.value = false
      },
    }),
  )
  const isLoggedIn = computed(() => Boolean(user.value))

  async function expire() {
    sessionExpired.value = true
    await client.logout()
  }

  return { user, isLoggedIn, sessionExpired, client, expire }
})
