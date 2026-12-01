// ESKA Modül Rehberi — giriş ve veri şifre çözme
//
// data/bundle.json şifreli gelir (tools/build_site.py üretir):
//   payload : gzip(JSON katalog) → AES-256-GCM (rastgele veri anahtarı, DEK)
//   slots   : her kullanıcı için DEK, PBKDF2-SHA256(şifre, tuz) ile türetilen anahtarla AES-GCM sarılı
//   slot.id : SHA-256(pepper + küçük harf e-posta) → e-posta listesi dosyada açık durmaz
// Şifre veya veri anahtarı hiçbir yere gönderilmez; çözme tamamen tarayıcıda yapılır.
import { store } from './util.js'

const enc = new TextEncoder()
const dec = new TextDecoder()
const FORMAT = 'eska-rehber/1'
const AAD_SLOT = enc.encode(`${FORMAT}:slot`)
const AAD_PAYLOAD = enc.encode(`${FORMAT}:payload`)
const SESSION_KEY = 'eska-rehber:oturum'

const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export class LoginError extends Error {}

export const normalizeEmail = (e) => String(e ?? '').trim().toLocaleLowerCase('tr').replace(/ı/g, 'i')

export async function fetchBundle() {
  let res
  try {
    res = await fetch('data/bundle.json', { cache: 'no-cache' })
  } catch {
    throw new Error('Veri dosyasına ulaşılamadı. İnternet bağlantınızı kontrol edin.')
  }
  if (!res.ok) throw new Error(`Veri dosyası alınamadı (HTTP ${res.status}).`)
  const bundle = await res.json()
  if (bundle.format !== FORMAT) throw new Error('Veri dosyasının biçimi bu sürümle uyumlu değil. Sayfayı yenileyin.')
  if (!globalThis.crypto?.subtle || typeof DecompressionStream === 'undefined') {
    throw new Error('Tarayıcınız gerekli şifreleme özelliklerini desteklemiyor. Chrome, Edge, Firefox veya Safari\'nin güncel sürümünü kullanın.')
  }
  return bundle
}

async function slotId(bundle, email) {
  const pepper = b64d(bundle.pepper)
  const mail = enc.encode(normalizeEmail(email))
  const data = new Uint8Array(pepper.length + mail.length)
  data.set(pepper)
  data.set(mail, pepper.length)
  return toHex(await crypto.subtle.digest('SHA-256', data))
}

async function deriveKek(password, saltB64, kdf) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: b64d(saltB64), iterations: kdf.iterations, hash: kdf.hash },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function openPayload(bundle, rawKey) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt'])
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64d(bundle.payload.iv), additionalData: AAD_PAYLOAD },
    key,
    b64d(bundle.payload.data),
  )
  return JSON.parse(dec.decode(await gunzip(new Uint8Array(plain))))
}

// Girişsiz (açık) paket: yalnızca gzip + base64; şifre çözme yok.
export async function openPublic(bundle) {
  return JSON.parse(dec.decode(await gunzip(b64d(bundle.payload.data))))
}

export async function login(bundle, email, password, remember) {
  const id = await slotId(bundle, email)
  const slot = bundle.slots.find((s) => s.id === id)
  // E-posta kayıtlı olmasa da aynı süreyi harcamak için anahtar türetilir.
  const probe = slot || bundle.slots[0]
  let profile = null
  try {
    const kek = await deriveKek(password, probe.salt, bundle.kdf)
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(probe.iv), additionalData: AAD_SLOT }, kek, b64d(probe.data))
    profile = JSON.parse(dec.decode(raw))
  } catch {
    profile = null
  }
  if (!slot || !profile || normalizeEmail(profile.e) !== normalizeEmail(email)) {
    throw new LoginError('E-posta veya şifre hatalı.')
  }
  const data = await openPayload(bundle, b64d(profile.k))
  const days = remember ? 14 : 1
  const session = {
    k: profile.k,
    e: profile.e,
    n: profile.n || '',
    r: profile.r || 'kullanici',
    exp: Date.now() + days * 86400000,
  }
  logout()
  store.set(SESSION_KEY, session, remember ? 'local' : 'session')
  return { data, user: session }
}

// Kayıtlı oturumla yeniden açma. Veri dosyası yeni anahtarla yeniden üretildiyse çözülemez → tekrar giriş.
export async function resume(bundle) {
  const session = store.get(SESSION_KEY, null, 'session') || store.get(SESSION_KEY, null, 'local')
  if (!session?.k || !(session.exp > Date.now())) {
    logout()
    return null
  }
  try {
    const data = await openPayload(bundle, b64d(session.k))
    return { data, user: session }
  } catch {
    logout()
    return null
  }
}

export function logout() {
  store.del(SESSION_KEY, 'session')
  store.del(SESSION_KEY, 'local')
}
