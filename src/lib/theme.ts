// Préférence d'apparence : 'light' | 'dark' | 'system'. Gardée sur l'appareil (localStorage).
export type ThemePref = 'light' | 'dark' | 'system'
export const THEME_KEY = 'xaf_theme'

export function getThemePref(): ThemePref {
  if (typeof window === 'undefined') return 'system'
  const v = window.localStorage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

export function applyTheme(pref: ThemePref) {
  if (typeof document === 'undefined') return
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function setThemePref(pref: ThemePref) {
  window.localStorage.setItem(THEME_KEY, pref)
  applyTheme(pref)
}

// Script exécuté avant l'affichage (évite le flash clair au démarrage)
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_KEY}');var d=p==='dark'||((p!=='light')&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`
