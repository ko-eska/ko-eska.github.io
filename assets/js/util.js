// ESKA Modül Rehberi — genel yardımcılar
export const $ = (sel, root = document) => root.querySelector(sel)
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c])

// Türkçe karakterleri ASCII'ye katlar: arama ve karşılaştırma için.
const FOLD = { ı: 'i', İ: 'i', ş: 's', Ş: 's', ğ: 'g', Ğ: 'g', ü: 'u', Ü: 'u', ö: 'o', Ö: 'o', ç: 'c', Ç: 'c', â: 'a', Â: 'a', î: 'i', Î: 'i', û: 'u', Û: 'u' }
export function fold(s) {
  return String(s ?? '').replace(/[ıİşŞğĞüÜöÖçÇâÂîÎûÛ]/g, (c) => FOLD[c]).toLowerCase()
}

export const trCompare = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'tr')
export const fmtInt = (n) => new Intl.NumberFormat('tr-TR').format(n)

export function debounce(fn, ms = 160) {
  let t
  return (...args) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), ms)
  }
}

// Tarayıcı depolaması gizli pencerede veya engellenmiş olabilir: her erişim korumalı.
function area(name) {
  try {
    return name === 'session' ? window.sessionStorage : window.localStorage
  } catch {
    return null
  }
}
export const store = {
  get(key, fallback = null, where = 'local') {
    try {
      const v = area(where)?.getItem(key)
      return v == null ? fallback : JSON.parse(v)
    } catch {
      return fallback
    }
  },
  set(key, value, where = 'local') {
    try {
      area(where)?.setItem(key, JSON.stringify(value))
      return true
    } catch {
      return false
    }
  },
  del(key, where = 'local') {
    try {
      area(where)?.removeItem(key)
    } catch {
      /* yok say */
    }
  },
}

let toastTimer
export function toast(message, kind = 'info') {
  let el = document.getElementById('toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toast'
    el.setAttribute('role', 'status')
    el.setAttribute('aria-live', 'polite')
    document.body.append(el)
  }
  el.textContent = message
  el.className = `toast toast--${kind} is-visible`
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2800)
}

export async function copyText(text, message = 'Panoya kopyalandı') {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.append(ta)
    ta.select()
    try {
      document.execCommand('copy')
    } catch {
      /* yok say */
    }
    ta.remove()
  }
  toast(message)
}

export function download(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.append(a)
  a.click()
  setTimeout(() => {
    URL.revokeObjectURL(a.href)
    a.remove()
  }, 1000)
}

// Paylaşılabilir bağlantılar için base64url JSON
export function encodeState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj))
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function decodeState(s) {
  try {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4))
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))))
  } catch {
    return null
  }
}

// #/yol/parca?anahtar=deger
export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  const safe = (s) => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  }
  const parts = path.split('/').filter(Boolean).map(safe)
  const params = Object.fromEntries(new URLSearchParams(query))
  return { parts, params }
}

// Yeniden çizim sonrası klavye odağını aynı denetime geri vermek için
export function focusKey(el) {
  if (!el || el === document.body || !el.tagName) return null
  if (el.id) return `#${CSS.escape(el.id)}`
  const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'value')
  if (!attrs.length) return null
  return el.tagName.toLowerCase() + attrs.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join('')
}
export function refocus(key, root = document) {
  if (!key) return
  try {
    root.querySelector(key)?.focus({ preventScroll: true })
  } catch {
    /* geçersiz seçici: yok say */
  }
}

let vendorPromise
export function loadVendor() {
  vendorPromise ??= import('../vendor/vendor.bundle.mjs')
  return vendorPromise
}

export function plural(n, word) {
  return `${fmtInt(n)} ${word}`
}
