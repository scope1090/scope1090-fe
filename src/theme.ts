export type ThemeMode = 'dark' | 'light' | 'system'
export type Theme = 'dark' | 'light'
type Rgb = [number, number, number]

export const themeStorageKey = 'scope1090.theme'

export const themeModes: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: '관제 다크' },
  { mode: 'light', label: '주간 라이트' },
  { mode: 'system', label: '시스템 설정 따르기' },
]

export const themeLabels: Record<Theme, string> = { dark: '관제 다크', light: '주간 라이트' }

export const mapThemes: Record<
  Theme,
  { style: string; plane: Rgb; selected: Rgb; outline: Rgb; suspect: Rgb }
> = {
  dark: {
    style: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    plane: [203, 213, 225],
    selected: [34, 214, 233],
    outline: [241, 245, 249],
    suspect: [251, 191, 36],
  },
  light: {
    style: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    plane: [51, 65, 85],
    selected: [0, 103, 125],
    outline: [20, 34, 56],
    suspect: [217, 119, 6],
  },
}

export function parseThemeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'system' ? value : 'dark'
}

export function resolveTheme(mode: ThemeMode, systemLight: boolean): Theme {
  if (mode === 'system') return systemLight ? 'light' : 'dark'
  return mode
}

export function loadThemeMode(storage?: Pick<Storage, 'getItem'>): ThemeMode {
  try {
    return parseThemeMode((storage ?? localStorage).getItem(themeStorageKey))
  } catch {
    return 'dark'
  }
}

export function saveThemeMode(mode: ThemeMode, storage?: Pick<Storage, 'setItem'>) {
  try {
    ;(storage ?? localStorage).setItem(themeStorageKey, mode)
  } catch {
    /* Keep the choice for this session only. */
  }
}
