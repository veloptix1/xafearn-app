// Téléchargement personnalisé : le logo XAFEARN est intégré à l'image ou à la vidéo.
// La vidéo est rejouée et ré-enregistrée image par image : cela prend environ la durée de la vidéo.

const LOGO = '/logo.png'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('logo'))
    img.src = src
  })
}

function drawBadge(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, w: number, h: number) {
  const pad = Math.round(w * 0.035)
  const logoH = Math.round(h * 0.07)
  const fontSize = Math.round(logoH * 0.42)
  ctx.save()
  ctx.globalAlpha = 0.92
  ctx.fillStyle = 'rgba(5,6,10,0.72)'
  const text = 'XAFEARN'
  ctx.font = `800 ${fontSize}px system-ui, sans-serif`
  const textW = ctx.measureText(text).width
  const boxW = (logo ? logoH * (logo.width / logo.height) : 0) + textW + pad * 2
  const x = w - boxW - pad
  const y = h - logoH - pad
  ctx.beginPath()
  ctx.roundRect(x, y, boxW, logoH + pad * 0.4, logoH / 2)
  ctx.fill()
  let cx = x + pad
  if (logo) {
    ctx.drawImage(logo, cx, y + pad * 0.2, logoH * (logo.width / logo.height), logoH)
    cx += logoH * (logo.width / logo.height) + pad * 0.5
  }
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, y + (logoH + pad * 0.4) / 2)
  ctx.restore()
}

/**
 * Dans l'application Android : le fichier est écrit dans le dossier de l'app,
 * puis proposé à la feuille de partage du téléphone (« Enregistrer dans la galerie »).
 * Dans un navigateur : téléchargement classique.
 */
async function saveNative(blob: Blob, filename: string): Promise<boolean> {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (!Capacitor.isNativePlatform()) return false
    // @ts-ignore -- plugin installé avec : npm install @capacitor/filesystem
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const base64: string = await new Promise((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result).split(',')[1])
      r.onerror = () => rej(r.error)
      r.readAsDataURL(blob)
    })
    const written = await Filesystem.writeFile({ path: `XAFEARN/${filename}`, data: base64, directory: Directory.Cache, recursive: true })
    // Enregistrement direct dans la galerie. Deux formats de chemin sont tentés ; sinon l'erreur exacte est remontée.
    // @ts-ignore -- plugin installé avec : npm install @capacitor-community/media@^9.1.0
    const { Media } = await import('@capacitor-community/media')
    const isVideo = /\.(webm|mp4)$/i.test(filename)
    // Le plugin exige l'identifiant d'un album : on prend l'album XAFEARN, créé s'il n'existe pas encore
    const albumId = await xafearnAlbumId(Media)
    const opts = { albumIdentifier: albumId, fileName: filename.replace(/\.[a-z0-9]+$/i, '') }
    try {
      if (isVideo) await Media.saveVideo({ path: written.uri, ...opts })
      else await Media.savePhoto({ path: written.uri, ...opts })
    } catch (e1: any) {
      try {
        const p2 = written.uri.replace(/^file:\/\//, '')
        if (isVideo) await Media.saveVideo({ path: p2, ...opts })
        else await Media.savePhoto({ path: p2, ...opts })
      } catch (e2: any) {
        throw new Error(`galerie : ${e2?.message || e1?.message || 'échec inconnu'}`)
      }
    }
    return true
  } catch (e: any) {
    // Dans l'application, on ne retombe pas sur le téléchargement du navigateur (il ne fonctionne pas ici) :
    // l'erreur exacte est remontée pour être affichée.
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) throw new Error(e?.message || String(e))
    return false
  }
}


/** Identifiant de l'album « XAFEARN » dans la galerie (créé au besoin). */
async function xafearnAlbumId(Media: any): Promise<string> {
  const find = async () => {
    const res = await Media.getAlbums()
    return (res?.albums || []).find((a: any) => a.name === 'XAFEARN')?.identifier as string | undefined
  }
  let id = await find()
  if (!id) {
    await Media.createAlbum({ name: 'XAFEARN' })
    id = await find()
  }
  if (!id) throw new Error('album XAFEARN introuvable dans la galerie')
  return id
}

export async function saveBlob(blob: Blob, filename: string) {
  if (await saveNative(blob, filename)) return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export async function downloadImage(src: string, filename: string) {
  const [blob, logo] = await Promise.all([
    fetch(src).then((r) => r.blob()),
    loadImage(LOGO).catch(() => null),
  ])
  const bmp = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp, 0, 0)
  drawBadge(ctx, logo, canvas.width, canvas.height)
  const out = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.92))
  await saveBlob(out, filename)
}

/** Vidéo : rejouée, dessinée avec le logo, puis enregistrée. onProgress reçoit 0 → 1. */
export async function downloadVideo(src: string, filename: string, onProgress: (p: number) => void) {
  const logo = await loadImage(LOGO).catch(() => null)
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.src = src
  video.muted = false
  video.playsInline = true
  await new Promise<void>((res, rej) => {
    video.onloadedmetadata = () => res()
    video.onerror = () => rej(new Error('video'))
  })
  const w = Math.min(video.videoWidth || 720, 720)
  const h = Math.round(w * ((video.videoHeight || 1280) / (video.videoWidth || 720)))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  const stream = canvas.captureStream(30)
  const audioTracks = (video as any).captureStream ? (video as any).captureStream().getAudioTracks() : []
  audioTracks.forEach((t: MediaStreamTrack) => stream.addTrack(t))
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : 'video/webm'
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }

  const done = new Promise<void>((res) => { recorder.onstop = () => res() })
  let raf = 0
  const draw = () => {
    ctx.drawImage(video, 0, 0, w, h)
    drawBadge(ctx, logo, w, h)
    if (video.duration) onProgress(Math.min(video.currentTime / video.duration, 1))
    raf = requestAnimationFrame(draw)
  }
  video.onended = () => {
    cancelAnimationFrame(raf)
    recorder.stop()
  }
  recorder.start(250)
  await video.play()
  draw()
  await done
  video.pause()
  video.removeAttribute('src')
  video.load()
  onProgress(1)
  await saveBlob(new Blob(chunks, { type: 'video/webm' }), filename.replace(/\.[a-z0-9]+$/i, '') + '.webm')
}
