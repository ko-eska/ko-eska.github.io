// ESKA Modül Rehberi — ortak arayüz parçaları (etiketler, kartlar, ayrıntı paneli, kurulum listesi)
import { $, esc, store, copyText, toast, trCompare } from './util.js'
import { normalizeProfile, BOS_PROFIL } from './engine.js'

export const ctx = { D: null, user: null }

// ---------------------------------------------------------------- kurulum profili (sihirbaz durumu)
const PROFILE_KEY = 'eska-rehber:sihirbaz'
const listeners = new Set()
export function getProfile() {
  return normalizeProfile(store.get(PROFILE_KEY, BOS_PROFIL))
}
export function setProfile(p) {
  store.set(PROFILE_KEY, normalizeProfile(p))
  for (const fn of listeners) fn()
}
export function onProfileChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function isInList(id) {
  return getProfile().secim[id] === true
}
export function toggleInList(id) {
  const p = getProfile()
  if (p.secim[id] === true) delete p.secim[id]
  else p.secim[id] = true
  setProfile(p)
  const on = p.secim[id] === true
  toast(on ? 'Kurulum listesine eklendi' : 'Kurulum listesinden çıkarıldı')
  return on
}

// ---------------------------------------------------------------- küçük parçalar
export const tn = (name) => `<code class="tn">${esc(name)}</code>`

export function levelTag(seviye) {
  const s = ctx.D?.T.seviye.get(seviye)
  if (!s) return ''
  return `<span class="lvl lvl--${esc(seviye)}" title="${esc(s.aciklama)}">${esc(s.ad)}</span>`
}

export function sourceLabel(item) {
  if (item.repo === 'odoo') return item.edition === 'enterprise' ? 'Odoo Enterprise' : 'Odoo Community'
  if (item.repo === 'eska') return 'ESKA'
  return item.kaynak || 'External'
}

export function sourceTag(item) {
  const cls = item.repo === 'odoo' ? 'odoo' : item.repo === 'eska' ? 'eska' : 'external'
  return `<span class="src src--${cls}">${esc(sourceLabel(item))}</span>`
}

export function eeTag(item) {
  if (item.repo === 'odoo') return ''
  return item.enterprise ? '<span class="tag tag--ee" title="Odoo Enterprise gerektirir">Enterprise</span>' : ''
}

export function countryTags(item) {
  return (item.ulkeler || []).map((c) => `<span class="tag tag--country" title="${esc(ctx.D.countryNames[c] || c)}">${esc((ctx.D.countryNames[c] || c).replace(/ \(.*\)$/, ''))}</span>`).join('')
}

function labelList(map, keys) {
  return (keys || []).map((k) => ctx.D.lbl(map, k))
}

export function itemLink(item, label) {
  return `<button type="button" class="linklike" data-open="${esc(item.id)}">${label ?? esc(item.ad_tr || item.name)}</button>`
}

export function nameRef(name, preferRepo) {
  const it = ctx.D.resolve(name, preferRepo)
  if (!it) return tn(name)
  return `<button type="button" class="linklike linklike--tn" data-open="${esc(it.id)}">${tn(name)}</button>`
}

// ---------------------------------------------------------------- kart ve satır
export function moduleCard(item, opts = {}) {
  const D = ctx.D
  const sectors = (item.sektorler || []).slice(0, 3).map((k) => D.lbl(D.T.sektor, k))
  const more = (item.sektorler || []).length > 3 ? ` +${item.sektorler.length - 3}` : ''
  const inList = item.kind === 'module' && isInList(item.id)
  return `<article class="mcard" data-level="${esc(item.seviye)}" data-kind="${esc(item.kind)}">
    <header class="mcard__head">
      <button type="button" class="mcard__name" data-open="${esc(item.id)}">${tn(item.name)}</button>
      <span class="mcard__src">${sourceTag(item)}</span>
    </header>
    <h3 class="mcard__title"><button type="button" data-open="${esc(item.id)}">${esc(item.ad_tr || item.manifest_ad || item.name)}</button></h3>
    <p class="mcard__what">${esc(item.ne_ise_yarar || item.ozet || '')}</p>
    ${item.kime_neden ? `<p class="mcard__who"><span class="mcard__who-label">Kime:</span> ${esc(item.kime_neden)}</p>` : ''}
    ${opts.reasons?.length ? `<ul class="reasons">${opts.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    <footer class="mcard__foot">
      ${levelTag(item.seviye)}
      <span class="tag tag--area">${esc(item.alan || '')}</span>
      ${eeTag(item)}${countryTags(item)}
      ${sectors.length ? `<span class="mcard__sectors" title="Önerilen sektörler">${esc(sectors.join(', '))}${more}</span>` : ''}
      ${item.uyari ? `<span class="mcard__warn" title="${esc(item.uyari)}">Uyarı var</span>` : ''}
      ${item.kind === 'module' ? `<button type="button" class="iconbtn${inList ? ' is-on' : ''}" data-toggle-list="${esc(item.id)}" aria-pressed="${inList}" title="${inList ? 'Kurulum listesinden çıkar' : 'Kurulum listesine ekle'}">${inList ? 'Listede' : 'Listeye ekle'}</button>` : ''}
    </footer>
  </article>`
}

export function moduleRow(item) {
  return `<tr data-level="${esc(item.seviye)}">
    <td class="cell-name"><button type="button" class="linklike linklike--tn" data-open="${esc(item.id)}">${tn(item.name)}</button><div class="cell-sub">${esc(item.ad_tr || '')}</div></td>
    <td>${sourceTag(item)}</td>
    <td>${levelTag(item.seviye)}</td>
    <td>${esc(item.alan || '')}</td>
    <td class="cell-what">${esc(item.ne_ise_yarar || '')}</td>
  </tr>`
}

// ---------------------------------------------------------------- ayrıntı paneli
let lastFocus = null
let closeTimer = null
// Panel açıkken arka plan klavye ve ekran okuyucu için devre dışı (odak panelde kalır)
function setInert(on) {
  for (const sel of ['.skip', '.topbar', '#main', '.foot']) {
    const el = $(sel)
    if (el) el.inert = on
  }
}

export function openItem(id) {
  const D = ctx.D
  const item = D.byId.get(id)
  if (!item) return
  clearTimeout(closeTimer)
  const drawer = $('#drawer')
  if (drawer.hidden || !drawer.classList.contains('is-open')) lastFocus = document.activeElement
  drawer.innerHTML = item.kind === 'app' ? appDetail(item) : moduleDetail(item)
  drawer.hidden = false
  document.body.classList.add('has-drawer')
  setInert(true)
  requestAnimationFrame(() => {
    drawer.classList.add('is-open')
    $('.drawer__close', drawer)?.focus()
  })
}

export function closeDrawer() {
  const drawer = $('#drawer')
  if (!drawer || drawer.hidden) return
  drawer.classList.remove('is-open')
  document.body.classList.remove('has-drawer')
  setInert(false)
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => {
    drawer.hidden = true
    drawer.innerHTML = ''
  }, 180)
  const f = lastFocus
  lastFocus = null
  if (f?.isConnected) f.focus({ preventScroll: true })
}

function section(title, body) {
  if (!body) return ''
  return `<section class="dsec"><h3 class="dsec__title">${esc(title)}</h3>${body}</section>`
}

function chipsFor(map, keys) {
  const list = labelList(map, keys)
  if (!list.length) return ''
  return `<ul class="taglist">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
}

function depKind(kind) {
  return { core: 'Odoo Community', enterprise: 'Odoo Enterprise', eska: 'ESKA', external: 'External', missing: 'Paket dışında', 'eska+external': 'İki depoda' }[kind] || kind
}

function moduleDetail(m) {
  const D = ctx.D
  const deps = (m.bagimliliklar || [])
    .map((d) => `<li>${d.kind === 'eska' || d.kind === 'external' || d.kind === 'eska+external' ? nameRef(d.name, m.repo) : tn(d.name)} <span class="muted">${esc(depKind(d.kind))}</span></li>`)
    .join('')
  const users = (m.kullananlar || []).map((ref) => {
    const it = D.byId.get(ref)
    return it ? `<li>${itemLink(it, tn(it.name))} <span class="muted">${esc(it.ad_tr || '')}</span></li>` : ''
  }).join('')
  const refs = (arr) => (arr || []).map((n) => `<li>${nameRef(n, m.repo)}${D.resolve(n, m.repo) ? ` <span class="muted">${esc(D.resolve(n, m.repo).ad_tr || '')}</span>` : ''}</li>`).join('')
  const inList = isInList(m.id)
  const tags = [
    m.ihtiyaclar?.length ? `<div class="dtags"><span class="dtags__label">İhtiyaçlar</span>${chipsFor(D.T.ihtiyac, m.ihtiyaclar)}</div>` : '',
    m.faaliyetler?.length ? `<div class="dtags"><span class="dtags__label">Faaliyetler</span>${chipsFor(D.T.faaliyet, m.faaliyetler)}</div>` : '',
    `<div class="dtags"><span class="dtags__label">Sektörler</span>${m.sektorler?.length ? chipsFor(D.T.sektor, m.sektorler) : '<p class="muted">Tüm sektörlerde kullanılabilir.</p>'}</div>`,
    m.ulkeler?.length ? `<div class="dtags"><span class="dtags__label">Ülke</span><ul class="taglist">${m.ulkeler.map((c) => `<li>${esc(D.countryNames[c] || c)}</li>`).join('')}</ul></div>` : '',
  ].join('')
  const facts = [
    ['Modül adı (manifest)', m.manifest_ad],
    ['Özet (manifest)', m.ozet],
    ['Kullanım tipi', m.kullanim_tipi],
    ['Gerektirdiği uygulama', (m.gereken_uygulamalar || []).map((a) => D.appByName.get(a)?.ad_tr || D.odoo.ad?.[a] || a).join(', ')],
    ['Sürüm', m.surum],
    ['Yazar', m.yazar],
    ['Lisans', m.lisans],
    ['Kategori', m.kategori],
    ['Enterprise zinciri', (m.ee_zincir || []).join(', ')],
    ['Bilgi güveni', m.guven ? { yuksek: 'Yüksek', orta: 'Orta', dusuk: 'Düşük — kodla doğrulayın' }[m.guven] : ''],
    ['İnceleme', m.incelendi ? 'Kod ve açıklama ile incelendi' : 'Henüz incelenmedi (otomatik özet)'],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
    .join('')
  return `<div class="drawer__panel" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
    <div class="drawer__bar">
      <button type="button" class="drawer__close" data-close-drawer aria-label="Paneli kapat">Kapat</button>
    </div>
    <header class="dhead" data-level="${esc(m.seviye)}">
      <div class="dhead__tn">${tn(m.name)}<button type="button" class="iconbtn" data-copy="${esc(m.name)}" title="Teknik adı kopyala">Kopyala</button></div>
      <h2 id="drawer-title" class="dhead__title">${esc(m.ad_tr || m.manifest_ad || m.name)}</h2>
      <div class="dhead__tags">${sourceTag(m)}${levelTag(m.seviye)}<span class="tag tag--area">${esc(m.alan || '')}</span>${eeTag(m)}${countryTags(m)}</div>
      <div class="dhead__actions">
        <button type="button" class="btn ${inList ? 'btn--ghost' : 'btn--primary'}" data-toggle-list="${esc(m.id)}">${inList ? 'Kurulum listesinden çıkar' : 'Kurulum listesine ekle'}</button>
        <button type="button" class="btn btn--ghost" data-ask="${esc(`${m.name} modülü ne işe yarar, kime ve neden kurulmalı? Benzer veya alternatif modüller var mı?`)}">Asistana sor</button>
        <button type="button" class="btn btn--ghost" data-copy-link="${esc(`#/modul/${m.repo}/${m.name}`)}">Bağlantıyı kopyala</button>
      </div>
    </header>
    <div class="drawer__body">
      ${section('Ne işe yarar', `<p>${esc(m.ne_ise_yarar)}</p>`)}
      ${section('Kime ve neden kurulmalı', m.kime_neden ? `<p>${esc(m.kime_neden)}</p>` : '')}
      ${section('Örnek kullanım', m.ornek ? `<p>${esc(m.ornek)}</p>` : '')}
      ${section('Nasıl kullanılır', m.nasil_kullanilir ? `<p>${esc(m.nasil_kullanilir)}</p>` : '')}
      ${m.uyari ? `<section class="dsec dsec--warn"><h3 class="dsec__title">Kurulum uyarısı</h3><p>${esc(m.uyari)}</p></section>` : ''}
      ${m.seviye === 'temel' && m.temel_kosul ? section('Ne zaman temel?', `<p>${esc(m.temel_kosul)}</p>`) : ''}
      ${section('Etiketler', tags)}
      ${section('Bağımlılıklar', deps ? `<ul class="reflist">${deps}</ul>` : '<p class="muted">Yalnızca Odoo çekirdeğine bağlı.</p>')}
      ${section('Bu modüle bağlı olanlar', users ? `<ul class="reflist">${users}</ul>` : '')}
      ${section('Çakışan veya alternatif', m.cakisanlar?.length ? `<ul class="reflist">${refs(m.cakisanlar)}</ul>` : '')}
      ${section('Birlikte düşünülebilir', m.ilgili?.length ? `<ul class="reflist">${refs(m.ilgili)}</ul>` : '')}
      ${section('Teknik bilgiler', `<dl class="facts">${facts}</dl>`)}
      ${m.aciklama_en ? `<details class="dsec"><summary class="dsec__title">Orijinal açıklama (İngilizce)</summary><p class="pre">${esc(m.aciklama_en)}</p></details>` : ''}
    </div>
  </div>`
}

function appDetail(a) {
  const D = ctx.D
  const alts = (a.ce_alternatifi || []).map((n) => `<li>${nameRef(n)}${D.resolve(n) ? ` <span class="muted">${esc(D.resolve(n).ad_tr || '')}</span>` : ''}</li>`).join('')
  const tags = [
    a.ihtiyaclar?.length ? `<div class="dtags"><span class="dtags__label">İhtiyaçlar</span>${chipsFor(D.T.ihtiyac, a.ihtiyaclar)}</div>` : '',
    a.faaliyetler?.length ? `<div class="dtags"><span class="dtags__label">Faaliyetler</span>${chipsFor(D.T.faaliyet, a.faaliyetler)}</div>` : '',
    a.sektorler?.length ? `<div class="dtags"><span class="dtags__label">Sektörler</span>${chipsFor(D.T.sektor, a.sektorler)}</div>` : '',
  ].join('')
  return `<div class="drawer__panel" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
    <div class="drawer__bar"><button type="button" class="drawer__close" data-close-drawer aria-label="Paneli kapat">Kapat</button></div>
    <header class="dhead" data-level="${esc(a.seviye)}">
      <div class="dhead__tn">${tn(a.name)}<button type="button" class="iconbtn" data-copy="${esc(a.name)}" title="Teknik adı kopyala">Kopyala</button></div>
      <h2 id="drawer-title" class="dhead__title">${esc(a.ad_tr)}</h2>
      <div class="dhead__tags">${sourceTag(a)}${levelTag(a.seviye)}<span class="tag tag--area">${esc(a.grup || '')}</span>${a.otomatik_gelen ? '<span class="tag">Otomatik kurulur</span>' : ''}</div>
      <div class="dhead__actions">
        <button type="button" class="btn btn--ghost" data-ask="${esc(`Odoo standart ${a.name} (${a.ad_tr}) uygulaması ne işe yarar? Bizim depolarımızda bunu tamamlayan hangi modüller var?`)}">Asistana sor</button>
      </div>
    </header>
    <div class="drawer__body">
      ${section('Ne işe yarar', `<p>${esc(a.ne_ise_yarar)}</p>`)}
      ${section('Kime ve neden kurulmalı', a.kime_neden ? `<p>${esc(a.kime_neden)}</p>` : '')}
      ${a.notlar ? `<section class="dsec dsec--warn"><h3 class="dsec__title">Not</h3><p>${esc(a.notlar)}</p></section>` : ''}
      ${section('Community alternatifi (depolarımızda)', alts ? `<ul class="reflist">${alts}</ul>` : '')}
      ${section('Etiketler', tags)}
      ${section('Teknik bilgiler', `<dl class="facts"><div><dt>Sürüm türü</dt><dd>${a.edition === 'enterprise' ? 'Odoo Enterprise' : 'Odoo Community'}</dd></div>${a.manifest_ad ? `<div><dt>Modül adı (manifest)</dt><dd>${esc(a.manifest_ad)}</dd></div>` : ''}${a.ozet ? `<div><dt>Özet</dt><dd>${esc(a.ozet)}</dd></div>` : ''}</dl>`)}
    </div>
  </div>`
}

// ---------------------------------------------------------------- genel olay yakalayıcılar
export function installGlobalHandlers(navigate) {
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-open],[data-close-drawer],[data-copy],[data-copy-link],[data-toggle-list],[data-ask]')
    if (!t) {
      if (ev.target.id === 'drawer') closeDrawer()
      return
    }
    if (t.dataset.open) {
      ev.preventDefault()
      openItem(t.dataset.open)
    } else if (t.hasAttribute('data-close-drawer')) {
      closeDrawer()
    } else if (t.dataset.copy) {
      copyText(t.dataset.copy, 'Teknik ad kopyalandı')
    } else if (t.dataset.copyLink) {
      copyText(`${location.origin}${location.pathname}${t.dataset.copyLink}`, 'Bağlantı kopyalandı')
    } else if (t.dataset.toggleList) {
      const on = toggleInList(t.dataset.toggleList)
      for (const el of document.querySelectorAll(`[data-toggle-list="${CSS.escape(t.dataset.toggleList)}"]`)) {
        el.classList.toggle('is-on', on)
        el.setAttribute('aria-pressed', String(on))
        if (el.classList.contains('iconbtn')) el.textContent = on ? 'Listede' : 'Listeye ekle'
        else {
          el.textContent = on ? 'Kurulum listesinden çıkar' : 'Kurulum listesine ekle'
          el.classList.toggle('btn--primary', !on)
          el.classList.toggle('btn--ghost', on)
        }
      }
    } else if (t.dataset.ask) {
      closeDrawer()
      navigate(`#/asistan?soru=${encodeURIComponent(t.dataset.ask)}`)
    }
  })
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeDrawer()
  })
}

const LEVEL_ORDER = { temel: 0, onerilen: 1, ihtiyaca_gore: 2, ozel: 3, teknik: 4, gecici: 5 }
export function sortItems(items, how) {
  const lv = (x) => LEVEL_ORDER[x.seviye] ?? 9
  const arr = [...items]
  if (how === 'ad') arr.sort((a, b) => trCompare(a.ad_tr || a.name, b.ad_tr || b.name))
  else if (how === 'teknik') arr.sort((a, b) => trCompare(a.name, b.name))
  else if (how === 'alan') arr.sort((a, b) => trCompare(a.alan, b.alan) || lv(a) - lv(b) || trCompare(a.name, b.name))
  else arr.sort((a, b) => lv(a) - lv(b) || trCompare(a.alan, b.alan) || trCompare(a.name, b.name))
  return arr
}
