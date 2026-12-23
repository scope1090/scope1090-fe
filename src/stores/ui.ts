import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useAuthStore } from './auth'

export const useUiStore = defineStore('ui', () => {
  const auth = useAuthStore()
  const watchPrefill = ref('')
  const aiQuestion = ref('')

  watch(
    () => auth.user?.id,
    (_, previous) => {
      if (previous === undefined) return
      watchPrefill.value = ''
      aiQuestion.value = ''
    },
  )

  return { watchPrefill, aiQuestion }
})
