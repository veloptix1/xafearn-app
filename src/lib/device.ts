// Identifiant stable de cet appareil (créé une fois, gardé dans le stockage local)
export function getDeviceKey(): string {
  const k = 'xaf_device_key'
  try {
    let v = window.localStorage.getItem(k)
    if (!v || v.length < 8) {
      v = (crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)) as string
      window.localStorage.setItem(k, v)
    }
    return v
  } catch {
    return 'no-storage-' + Math.random().toString(36).slice(2)
  }
}

// Nom lisible de l'appareil : « Android · Chrome » ou « iPhone · Safari »
export function getDeviceLabel(): string {
  const ua = navigator.userAgent
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'Appareil'
  const br = /Edg/i.test(ua) ? 'Edge' : /Chrome/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : /Safari/i.test(ua) ? 'Safari' : 'Navigateur'
  return `${os} · ${br}`
}
