import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import AiQueryPanel from './AiQueryPanel.vue'
import AirportTrafficPanel from './AirportTrafficPanel.vue'
import AuthPanel from './AuthPanel.vue'
import EventPanel from './EventPanel.vue'
import WatchDetailPanel from './WatchDetailPanel.vue'
import WatchPanel from './WatchPanel.vue'
import { aiQueryEnabled, watchItemsEnabled } from './features'
import { safeRedirect } from './redirect'
import { useAuthStore } from './stores/auth'

const home = { render: () => null }
const account = { component: AuthPanel }

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: home },
  { path: '/events', name: 'events', component: EventPanel },
  { path: '/traffic', name: 'traffic', component: AirportTrafficPanel },
  { path: '/login', name: 'login', ...account, meta: { guestOnly: true } },
  { path: '/register', name: 'register', ...account, meta: { guestOnly: true } },
  { path: '/me', name: 'me', ...account, meta: { requiresAuth: true } },
  ...(aiQueryEnabled
    ? [{ path: '/ai', name: 'ai', component: AiQueryPanel, meta: { requiresAuth: true } }]
    : []),
  ...(watchItemsEnabled
    ? [
        { path: '/watch', name: 'watch', component: WatchPanel, meta: { requiresAuth: true } },
        {
          path: '/watch/:id(\\d+)',
          name: 'watch-detail',
          component: WatchDetailPanel,
          meta: { requiresAuth: true },
        },
      ]
    : []),
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})

router.beforeEach(async (to, from) => {
  const style = from.query.style
  if (style && !to.query.style) return { ...to, query: { ...to.query, style } }
  if (!to.meta.requiresAuth && !to.meta.guestOnly) return true
  const user = await useAuthStore().client.restore()
  if (to.meta.requiresAuth && !user) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.meta.guestOnly && user) return safeRedirect(to.query.redirect)
  return true
})
