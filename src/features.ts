import { mockMode } from './useAircraftStream'

export const aiQueryEnabled = mockMode || import.meta.env.VITE_AI_QUERY === 'on'
export const watchItemsEnabled = mockMode || import.meta.env.VITE_WATCH_ITEMS === 'on'
