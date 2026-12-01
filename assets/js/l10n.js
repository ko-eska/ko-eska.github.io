// ESKA Modül Rehberi — Yerelleştirme: ülke bazlı Odoo standart ve depo modülleri, Türkiye kurulum planı
import { $, $$, esc, trCompare, fmtInt } from './util.js'
import { ctx, moduleCard, tn, nameRef, sortItems, getProfile, setProfile } from './ui.js'

const ZORUNLULUK = { zorunlu: 'Zorunlu', kosullu: 'Koşullu', opsiyonel: 'Opsiyonel' }
const KAYNAK = { core: 'Odoo Community', enterprise: 'Odoo Enterprise', eska: 'ESKA', external: 'External' }

export function renderL10n(root, navigate, params = {}) {
  const D = ctx.D
  const stats = new Map()
  const bump = (cc, key) => {
    const s = stats.get(cc) || { odoo: 0, repo: 0 }
    s[key]++
    stats.set(cc, s)
  }
  for (const m of D.l10n.moduller || []) for (const c of m.ulkeler || []) bump(c, 'odoo')
  for (const m of D.modules) for (const c of m.ulkeler || []) bump(c, 'repo')
  const list = [...stats.entries()]
    .map(([cc, s]) => ({ cc, ad: D.countryNames[cc] || cc.toUpperCase(), ...s }))
    .sort((a, b) => (a.cc === 'tr' ? -1 : b.cc === 'tr' ? 1 : b.repo - a.repo || trCompare(a.ad, b.ad)))
  const cc = stats.has(params.cc) ? params.cc : 'tr'

  root.innerHTML = `
  <div class="l10n">
    <header class="page-head">
      <h1 class="page-head__title">Yerelleştirme</h1>
      <p class="page-head__lead">Ülkeye göre kurulması gereken Odoo yerelleştirme modülleri ve depolarımızdaki ülkeye özel modüller.</p>
    </header>
    <div class="l10n__layout">
      <nav class="l10n__nav" aria-label="Ülkeler">
        <label class="sr-only" for="cc-q">Ülke ara</label>
        <input type="search" id="cc-q" class="facet__filter" placeholder="Ülke ara">
        <ul class="cclist">${list.map((x) => `<li><a class="cc${x.cc === cc ? ' is-active' : ''}" href="#/yerellestirme/${esc(x.cc)}" ${x.cc === cc ? 'aria-current="page"' : ''}><span class="cc__name">${esc(x.ad)}</span><span class="cc__n" title="Depolarımızda / Odoo standart">${x.repo ? `${x.repo} / ` : ''}${x.odoo}</span></a></li>`).join('')}</ul>
      </nav>
      <section class="l10n__main" id="l10n-main"></section>
    </div>
  </div>`

  const main = $('#l10n-main', root)
  const ad = D.countryNames[cc] || cc.toUpperCase()
  const repoMods = sortItems(D.modules.filter((m) => (m.ulkeler || []).includes(cc)), 'seviye')
  const odooMods = (D.l10n.moduller || []).filter((m) => (m.ulkeler || []).includes(cc)).sort((a, b) => trCompare(a.name, b.name))
  const note = D.tx.ulke_on_ayarlari?.[cc]?.not || D.l10n.notlar?.[cc] || ''
  const plan = cc === 'tr' ? D.l10n.tr_plan : null

  const typeOf = (name) => {
    if (name === `l10n_${cc}`) return 'Temel yerelleştirme: hesap planı, vergiler ve mali pozisyonlar'
    const rest = name.slice(`l10n_${cc}`.length)
    return (D.l10n.tipler || []).find((t) => t.desen && !t.desen.includes('<') && rest.includes(t.desen.replace(/^l10n_/, '')))?.aciklama || ''
  }

  const planHtml = plan?.adimlar?.length
    ? `<section class="l10n__plan">
        <h2 class="sec-title">Yeni kurulum planı</h2>
        <p class="hint">Sırasıyla uygulanacak adımlar. “Koşullu” modüller yanındaki koşul sağlanıyorsa kurulur.</p>
        <ol class="plan">${plan.adimlar
          .slice()
          .sort((a, b) => a.sira - b.sira)
          .map((s) => `<li class="plan__step">
            <h3 class="plan__title">${esc(s.baslik)}</h3>
            ${s.aciklama ? `<p class="plan__desc">${esc(s.aciklama)}</p>` : ''}
            <ul class="plan__mods">${(s.moduller || []).map((m) => `<li class="pmod pmod--${esc(m.zorunluluk)}">
              <span class="pmod__name">${m.kaynak === 'eska' || m.kaynak === 'external' ? nameRef(m.technical_name, m.kaynak) : tn(m.technical_name)}</span>
              <span class="tag tag--${esc(m.zorunluluk)}">${esc(ZORUNLULUK[m.zorunluluk] || m.zorunluluk)}</span>
              <span class="tag">${esc(KAYNAK[m.kaynak] || m.kaynak)}</span>
              <span class="pmod__why">${esc(m.neden)}${m.kosul ? ` <em>Koşul: ${esc(m.kosul)}</em>` : ''}</span>
            </li>`).join('')}</ul>
          </li>`)
          .join('')}</ol>
        ${plan.cakismalar?.length ? `<div class="callout callout--warn"><h3>Birlikte kurulmamalı</h3><ul>${plan.cakismalar.map((c) => `<li><strong>${c.moduller.map((n) => tn(n)).join(' ve ')}</strong>: ${esc(c.aciklama)} <span class="callout__rec">Öneri: ${esc(c.oneri)}</span></li>`).join('')}</ul></div>` : ''}
        ${plan.notlar?.length ? `<div class="callout"><h3>Uygulama notları</h3><ul>${plan.notlar.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
      </section>`
    : ''

  main.innerHTML = `
    <h2 class="l10n__country">${esc(ad)}</h2>
    ${note ? `<p class="l10n__note">${esc(note)}</p>` : ''}
    <p class="l10n__actions"><a class="btn btn--primary" href="#/sihirbaz" data-wiz-country="${esc(cc)}">Bu ülke için kurulum sihirbazını aç</a></p>
    ${planHtml}
    <section>
      <h2 class="sec-title">Depolarımızdaki ${esc(ad)} modülleri <span class="sec-title__n">${fmtInt(repoMods.length)}</span></h2>
      ${repoMods.length ? `<div class="cards">${repoMods.map((m) => moduleCard(m)).join('')}</div>` : '<p class="muted">Depolarımızda bu ülkeye özel modül yok; Odoo standart yerelleştirmesi kullanılır.</p>'}
    </section>
    <section>
      <h2 class="sec-title">Odoo standart yerelleştirme modülleri <span class="sec-title__n">${fmtInt(odooMods.length)}</span></h2>
      ${odooMods.length ? `<div class="tablewrap"><table class="mtable"><thead><tr><th scope="col">Modül</th><th scope="col">Sürüm</th><th scope="col">Ne içerir</th><th scope="col">Kurulum</th></tr></thead><tbody>${odooMods.map((m) => `<tr>
        <td class="cell-name">${tn(m.name)}<div class="cell-sub">${esc(m.ad || '')}</div></td>
        <td>${m.edition === 'enterprise' ? '<span class="tag tag--ee">Enterprise</span>' : '<span class="tag">Community</span>'}</td>
        <td class="cell-what">${esc(typeOf(m.name) || m.ozet || '')}</td>
        <td>${m.auto ? 'Bağımlılıkları kuruluysa kendiliğinden gelir' : m.name === `l10n_${cc}` ? 'Muhasebe kullanılıyorsa kurulur' : 'İhtiyaca göre'}</td>
      </tr>`).join('')}</tbody></table></div>` : '<p class="muted">Odoo’da bu ülke için ayrı yerelleştirme modülü yok.</p>'}
    </section>`

  $('#cc-q', root).addEventListener('input', (e) => {
    const t = e.target.value.toLocaleLowerCase('tr')
    for (const li of $$('.cclist li', root)) li.hidden = Boolean(t) && !li.textContent.toLocaleLowerCase('tr').includes(t)
  })
  main.addEventListener('click', (e) => {
    const a = e.target.closest('[data-wiz-country]')
    if (!a) return
    e.preventDefault()
    const p = getProfile()
    if (p.ulke !== a.dataset.wizCountry) setProfile({ ...p, ulke: a.dataset.wizCountry, l10nSecim: {} })
    navigate('#/sihirbaz')
  })
}
