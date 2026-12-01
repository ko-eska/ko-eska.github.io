// ESKA Modül Rehberi — giriş, uygulama iskeleti ve sayfa yönlendirme
import { $, $$, esc, parseHash, fmtInt } from './util.js'
import { fetchBundle, login, resume, logout, LoginError, openPublic } from './crypto.js'
import { prepare } from './data.js'
import { ctx, installGlobalHandlers, openItem, closeDrawer, getProfile, onProfileChange } from './ui.js'
import { renderCatalog } from './catalog.js'
import { renderWizard } from './wizard.js'
import { renderL10n } from './l10n.js'
import { renderChat, renderSettings } from './chat.js'

const app = document.getElementById('app')
let bundle = null

const PAGES = {
  katalog: 'Katalog',
  modul: 'Katalog',
  sihirbaz: 'Kurulum sihirbazı',
  yerellestirme: 'Yerelleştirme',
  asistan: 'Asistan',
  ayarlar: 'Asistan ayarları',
}

function navigate(hash) {
  if (location.hash === hash) route()
  else location.hash = hash
}

function fatal(message) {
  app.innerHTML = `<main class="fatal"><h1>Rehber açılamadı</h1><p>${esc(message)}</p><button type="button" class="btn btn--primary" id="retry">Yeniden dene</button></main>`
  $('#retry').addEventListener('click', () => location.reload())
}

function showLogin() {
  document.title = 'Giriş | ESKA Modül Rehberi'
  app.innerHTML = `
  <main class="login">
    <div class="login__card">
      <p class="login__brand">ESKA</p>
      <h1 class="login__title">Modül Rehberi</h1>
      <p class="login__lead">Danışman ve destek ekibi için Odoo 18 modül kataloğu, kurulum sihirbazı ve asistan.</p>
      <form id="login-form" novalidate>
        <label class="field"><span class="field__label">E-posta</span><input type="email" id="login-email" autocomplete="username" required></label>
        <label class="field"><span class="field__label">Şifre</span><input type="password" id="login-pass" autocomplete="current-password" required></label>
        <label class="check"><input type="checkbox" id="login-remember"> Bu cihazda 14 gün açık kalsın</label>
        <p class="login__error" id="login-error" role="alert"></p>
        <button type="submit" class="btn btn--primary btn--block" id="login-btn">Giriş yap</button>
      </form>
      <p class="login__foot">Erişim için ESKA yöneticinize başvurun.</p>
    </div>
  </main>`
  const form = $('#login-form')
  $('#login-email').focus()
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const email = $('#login-email').value
    const pass = $('#login-pass').value
    const err = $('#login-error')
    const btn = $('#login-btn')
    if (!email.trim() || !pass) {
      err.textContent = 'E-posta ve şifreyi girin.'
      return
    }
    err.textContent = ''
    btn.disabled = true
    btn.textContent = 'Kontrol ediliyor…'
    try {
      const r = await login(bundle, email, pass, $('#login-remember').checked)
      start(r)
    } catch (ex) {
      err.textContent = ex instanceof LoginError ? ex.message : `Giriş yapılamadı: ${ex.message}`
      btn.disabled = false
      btn.textContent = 'Giriş yap'
      $('#login-pass').select()
    }
  })
}

function shell() {
  const D = ctx.D
  const u = ctx.user
  const date = D.meta.olusturma ? new Date(D.meta.olusturma).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  app.innerHTML = `
  <a class="skip" href="#main">İçeriğe geç</a>
  <header class="topbar">
    <a class="brand" href="#/katalog"><span class="brand__mark">ESKA</span><span class="brand__name">Modül Rehberi</span></a>
    <nav class="nav" aria-label="Ana menü">
      <a href="#/katalog" data-nav="katalog">Katalog</a>
      <a href="#/sihirbaz" data-nav="sihirbaz">Kurulum sihirbazı<span class="nav__badge" id="nav-count" hidden></span></a>
      <a href="#/yerellestirme" data-nav="yerellestirme">Yerelleştirme</a>
      <a href="#/asistan" data-nav="asistan">Asistan</a>
    </nav>
    <div class="userbox">
      <a href="#/ayarlar" data-nav="ayarlar" class="userbox__settings">Ayarlar</a>
      ${u.acik ? '' : `<span class="userbox__name" title="${esc(u.e)}">${esc(u.n || u.e)}</span>
      <button type="button" class="linklike" id="logout">Çıkış</button>`}
    </div>
  </header>
  <main id="main" class="main" tabindex="-1"></main>
  <footer class="foot">Katalog ${esc(date)} tarihinde ${fmtInt(D.modules.length)} modülden derlendi. Odoo 18.</footer>
  <div id="drawer" class="drawer" hidden></div>`
  $('#logout')?.addEventListener('click', () => {
    logout()
    location.hash = ''
    location.reload()
  })
  updateCount()
  onProfileChange(updateCount)
}

function updateCount() {
  const el = $('#nav-count')
  if (!el) return
  const n = Object.values(getProfile().secim).filter((v) => v === true).length
  el.hidden = n === 0
  el.textContent = n ? String(n) : ''
  el.title = n ? `Kurulum listesine elle eklenen ${n} modül` : ''
}

let firstRoute = true
function route() {
  const { parts, params } = parseHash()
  const page = Object.hasOwn(PAGES, parts[0] || '') ? parts[0] : 'katalog'
  closeDrawer()
  for (const a of $$('[data-nav]')) {
    const on = a.dataset.nav === page || (page === 'modul' && a.dataset.nav === 'katalog')
    if (on) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  const main = $('#main')
  const view = document.createElement('div')
  view.className = `view view--${page}`
  main.replaceChildren(view)
  document.title = `${PAGES[page]} | ESKA Modül Rehberi`
  switch (page) {
    case 'modul': {
      renderCatalog(view, navigate, {})
      const id = `${parts[1]}:${parts[2]}`
      if (ctx.D.byId.has(id)) openItem(id)
      break
    }
    case 'sihirbaz':
      renderWizard(view, navigate, params)
      break
    case 'yerellestirme':
      renderL10n(view, navigate, { cc: parts[1] })
      break
    case 'asistan':
      renderChat(view, navigate, params)
      break
    case 'ayarlar':
      renderSettings(view, navigate)
      break
    default:
      renderCatalog(view, navigate, params)
  }
  if (!firstRoute) {
    window.scrollTo(0, 0)
    main.focus({ preventScroll: true })
  }
  firstRoute = false
}

function start({ data, user }) {
  ctx.D = prepare(data)
  ctx.user = user
  shell()
  installGlobalHandlers(navigate)
  window.addEventListener('hashchange', route)
  route()
}

async function boot() {
  try {
    bundle = await fetchBundle()
  } catch (e) {
    fatal(e.message)
    return
  }
  if (bundle.acik) {
    try {
      start({ data: await openPublic(bundle), user: { e: '', n: '', r: 'kullanici', acik: true } })
    } catch (e) {
      fatal(`Veri açılamadı: ${e.message}`)
    }
    return
  }
  const r = await resume(bundle)
  if (r) start(r)
  else showLogin()
}

boot()
