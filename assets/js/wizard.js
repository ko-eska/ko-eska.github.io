// ESKA Modül Rehberi — Kurulum sihirbazı: profil seçimi (sol) ve canlı kurulum reçetesi (sağ)
import { $, $$, esc, fmtInt, copyText, download, encodeState, decodeState, toast, trCompare, focusKey, refocus } from './util.js'
import { ctx, getProfile, setProfile, tn, sourceTag, levelTag } from './ui.js'
import { recommend, needSets, HAZIR_PROFILLER, BOLUMLER, BOS_PROFIL } from './engine.js'

export function renderWizard(root, navigate, params = {}) {
  const D = ctx.D
  if (params.p) {
    const shared = decodeState(params.p)
    if (shared) {
      setProfile(shared)
      toast('Paylaşılan profil yüklendi')
    }
    history.replaceState(null, '', '#/sihirbaz')
  }
  let p = getProfile()
  let lastChecked = null
  let current = null

  const countries = Object.entries(D.countryNames)
    .filter(([cc]) => (D.l10n.moduller || []).some((m) => (m.ulkeler || []).includes(cc)) || D.modules.some((m) => (m.ulkeler || []).includes(cc)))
    .sort((a, b) => (a[0] === 'tr' ? -1 : b[0] === 'tr' ? 1 : trCompare(a[1], b[1])))

  root.innerHTML = `
  <div class="wiz">
    <header class="page-head">
      <h1 class="page-head__title">Kurulum sihirbazı</h1>
      <p class="page-head__lead">Müşterinin ülkesini, faaliyetlerini ve sektörünü seçin. Sağdaki kurulum reçetesi her seçimde güncellenir ve her modülün neden listede olduğunu gösterir.</p>
      <div class="presets" aria-label="Hazır profiller"><span class="presets__label">Hazır profil:</span>${HAZIR_PROFILLER.map((x, i) => `<button type="button" class="example" data-preset="${i}" title="${esc(x.aciklama)}">${esc(x.ad)}</button>`).join('')}</div>
    </header>
    <div class="wiz-layout">
      <form class="wiz-form" id="wiz-form" autocomplete="off">
        <section class="wstep">
          <h2 class="wstep__title"><span class="wstep__n">1</span>Ülke ve Odoo sürümü</h2>
          <div class="wstep__row">
            <label class="field"><span class="field__label">Ülke</span>
              <select id="wiz-country">${countries.map(([cc, name]) => `<option value="${esc(cc)}">${esc(name)}</option>`).join('')}</select>
            </label>
            <div class="field"><span class="field__label">Sürüm</span>
              <div class="seg" role="radiogroup" aria-label="Odoo sürümü">
                <button type="button" role="radio" data-edition="enterprise">Enterprise</button>
                <button type="button" role="radio" data-edition="community">Community</button>
              </div>
            </div>
          </div>
          <p class="hint" id="wiz-country-note"></p>
        </section>
        <section class="wstep">
          <h2 class="wstep__title"><span class="wstep__n">2</span>Faaliyetler</h2>
          <p class="hint">Müşteri ne iş yapıyor? Birden fazla seçebilirsiniz.</p>
          <div class="optgrid">${D.tx.faaliyetler.map((f) => `<label class="opt"><input type="checkbox" data-act="${esc(f.key)}"><span class="opt__body"><span class="opt__title">${esc(f.ad)}</span><span class="opt__desc">${esc(f.aciklama)}</span></span></label>`).join('')}</div>
        </section>
        <section class="wstep">
          <h2 class="wstep__title"><span class="wstep__n">3</span>Sektör</h2>
          <p class="hint">Sektöre özel modüller ve sektörün tipik ihtiyaçları eklenir.</p>
          ${D.tx.sektor_gruplari.map((g) => `<div class="chipgroup"><h3 class="chipgroup__title">${esc(g.ad)}</h3><div class="chips">${D.tx.sektorler.filter((s) => s.grup === g.key).map((s) => `<label class="chipcheck" title="${esc(s.ornekler)}"><input type="checkbox" data-sec="${esc(s.key)}"><span>${esc(s.ad)}</span></label>`).join('')}</div></div>`).join('')}
        </section>
        <section class="wstep" id="wiz-needs"></section>
        <section class="wstep" id="wiz-apps"></section>
      </form>
      <p class="sr-only" role="status" id="wiz-status"></p>
      <section class="recipe" id="recipe"></section>
    </div>
  </div>`

  const form = $('#wiz-form', root)

  function syncForm() {
    $('#wiz-country', root).value = p.ulke
    for (const b of $$('[data-edition]', root)) b.setAttribute('aria-checked', String(b.dataset.edition === p.surum))
    for (const c of $$('[data-act]', form)) c.checked = p.faaliyetler.includes(c.dataset.act)
    for (const c of $$('[data-sec]', form)) c.checked = p.sektorler.includes(c.dataset.sec)
    $('#wiz-country-note', root).textContent = D.tx.ulke_on_ayarlari?.[p.ulke]?.not || D.l10n.notlar?.[p.ulke] || ''
  }

  function renderNeeds() {
    const ns = needSets(D, p)
    const openGroups = new Set($$('#wiz-needs details[open]', root).map((d) => d.dataset.group))
    const filterText = $('#need-q', root)?.value || ''
    const implied = [...ns.implied.entries()]
    $('#wiz-needs', root).innerHTML = `
      <h2 class="wstep__title"><span class="wstep__n">4</span>İhtiyaçlar</h2>
      <p class="hint">Profilden gelen tipik ihtiyaçlar aşağıda. Müşterinin özellikle istediklerini listeden işaretleyin; o ihtiyaca özel modüller de reçeteye eklenir.</p>
      <div class="implied">${implied.length ? implied.map(([k, src]) => {
        const removed = p.ihtiyacCikar.includes(k)
        const strong = p.ihtiyacEkle.includes(k)
        const ad = D.lbl(D.T.ihtiyac, k)
        return `<span class="ichip${removed ? ' is-off' : ''}${strong ? ' is-strong' : ''}" title="${esc(`Kaynak: ${src.map((s) => s.ad).join(', ')}`)}">${esc(ad)}<button type="button" data-need-toggle="${esc(k)}" aria-label="${esc(removed ? `${ad} ihtiyacını geri al` : `${ad} ihtiyacını çıkar`)}">${removed ? 'Geri al' : '×'}</button></span>`
      }).join('') : '<span class="muted">Faaliyet veya sektör seçince tipik ihtiyaçlar burada görünür.</span>'}</div>
      <input type="search" class="facet__filter" id="need-q" placeholder="İhtiyaç ara: döviz, lot, onay…" value="${esc(filterText)}">
      ${D.tx.ihtiyac_gruplari.map((g) => {
        const list = D.tx.ihtiyaclar.filter((n) => n.grup === g.key)
        const sel = list.filter((n) => p.ihtiyacEkle.includes(n.key)).length
        return `<details class="needgroup" data-group="${esc(g.key)}" ${openGroups.has(g.key) || filterText ? 'open' : ''}>
          <summary>${esc(g.ad)}${sel ? `<span class="facet__sel">${sel}</span>` : ''}</summary>
          <ul class="needlist">${list.map((n) => `<li><label class="check" title="${esc(n.aciklama)}"><input type="checkbox" data-need="${esc(n.key)}" ${p.ihtiyacEkle.includes(n.key) ? 'checked' : ''}><span class="check__label">${esc(n.ad)}${ns.weak.has(n.key) ? ' <span class="muted">(profilde var)</span>' : ''}</span></label></li>`).join('')}</ul>
        </details>`
      }).join('')}`
    if (filterText) filterNeeds(filterText)
  }

  function filterNeeds(text) {
    const t = text.toLocaleLowerCase('tr')
    for (const li of $$('#wiz-needs .needlist li', root)) li.hidden = Boolean(t) && !li.textContent.toLocaleLowerCase('tr').includes(t)
    for (const d of $$('#wiz-needs details', root)) {
      const any = $$('li', d).some((li) => !li.hidden)
      d.hidden = Boolean(t) && !any
      if (t) d.open = true
    }
  }

  function renderAppsStep(r) {
    const shown = new Set(r.uygulamalar.map((a) => a.name))
    const isCE = p.surum === 'community'
    const others = D.apps.filter((a) => !shown.has(a.name) && !a.otomatik_gelen).sort((a, b) => trCompare(a.ad_tr, b.ad_tr))
    $('#wiz-apps', root).innerHTML = `
      <h2 class="wstep__title"><span class="wstep__n">5</span>Ek Odoo uygulamaları</h2>
      <p class="hint">Faaliyet ve ihtiyaçlardan gelen uygulamalar reçetede seçili. Müşterinin ayrıca istediği uygulamaları buradan ekleyin.</p>
      <div class="chips">${others.map((a) => {
        const off = a.edition === 'enterprise' && isCE
        return `<label class="chipcheck${off ? ' is-disabled' : ''}" title="${esc(a.ne_ise_yarar)}"><input type="checkbox" data-app-add="${esc(a.name)}" ${p.appEkle.includes(a.name) ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${esc(a.ad_tr)}${a.edition === 'enterprise' ? ' <small>EE</small>' : ''}</span></label>`
      }).join('') || '<span class="muted">Tüm uygulamalar reçetede.</span>'}</div>`
  }

  function row({ id, kind, checked, disabled, nameHtml, title, tags = '', reasons = [], level, open }) {
    return `<li class="rrow${checked ? ' is-checked' : ''}" data-level="${esc(level || '')}" data-rowid="${esc(id)}">
      <input type="checkbox" id="r-${esc(id)}" data-row="${esc(kind)}" value="${esc(id)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      <label for="r-${esc(id)}" class="rrow__main"><span class="rrow__tn">${nameHtml}</span><span class="rrow__title">${esc(title || '')}</span></label>
      <span class="rrow__tags">${tags}</span>
      ${reasons.length ? `<span class="rrow__why">${esc(reasons.join(' · '))}</span>` : ''}
      ${open ? `<button type="button" class="iconbtn rrow__more" data-open="${esc(open)}" aria-label="${esc(`${title} ayrıntıları`)}">Ayrıntı</button>` : ''}
    </li>`
  }

  function renderRecipe() {
    const r = recommend(D, p)
    const prevOpen = new Map($$('#recipe details[data-sec]', root).map((d) => [d.dataset.sec, d.open]))
    const isOpen = (k, def) => (prevOpen.has(k) ? prevOpen.get(k) : def)
    const isCE = p.surum === 'community'
    const prof = [
      D.countryNames[p.ulke] || p.ulke,
      isCE ? 'Community' : 'Enterprise',
      p.faaliyetler.map((k) => D.lbl(D.T.faaliyet, k)).join(', '),
      p.sektorler.map((k) => D.lbl(D.T.sektor, k)).join(', '),
    ].filter(Boolean)
    const appRows = r.uygulamalar.map((a) =>
      row({
        id: `app:${a.name}`,
        kind: 'app',
        checked: a.checked,
        disabled: a.unavailable,
        nameHtml: tn(a.name),
        title: a.ad,
        tags: `${a.ee ? '<span class="tag tag--ee">Enterprise</span>' : ''}${a.unavailable ? '<span class="tag tag--warn">Community’de yok</span>' : ''}`,
        reasons: a.reasons,
        open: D.appByName.has(a.name) ? `odoo:${a.name}` : '',
      }),
    )
    const l10nRows = r.l10n.map((x) =>
      row({
        id: `l10n:${x.name}`,
        kind: 'l10n',
        checked: x.checked,
        disabled: x.unavailable || x.auto,
        nameHtml: tn(x.name),
        title: D.odoo.ad?.[x.name] || x.name,
        tags: `${x.ee ? '<span class="tag tag--ee">Enterprise</span>' : ''}${x.zorunluluk ? `<span class="tag tag--${esc(x.zorunluluk)}">${esc({ zorunlu: 'Zorunlu', kosullu: 'Koşullu', opsiyonel: 'Opsiyonel' }[x.zorunluluk] || x.zorunluluk)}</span>` : ''}${x.auto ? '<span class="tag">Otomatik gelir</span>' : ''}`,
        reasons: x.reasons,
      }),
    )
    const secHtml = BOLUMLER.map((b) => {
      const items = r.bolumler[b.key]
      if (!items.length) return ''
      const n = items.filter((x) => x.checked).length
      const rows = items.map((x) =>
        row({
          id: x.m.id,
          kind: 'mod',
          checked: x.checked,
          nameHtml: tn(x.m.name),
          title: x.m.ad_tr,
          tags: `${sourceTag(x.m)}${levelTag(x.m.seviye)}${x.m.enterprise ? '<span class="tag tag--ee">Enterprise</span>' : ''}`,
          reasons: x.reasons,
          level: x.m.seviye,
          open: x.m.id,
        }),
      )
      const closed = b.key === 'degerlendir' || b.key === 'ozel'
      return `<details class="rsec rsec--${b.key}" data-sec="${b.key}" ${isOpen(b.key, !closed) ? 'open' : ''}><summary class="rsec__title">${esc(b.ad)}<span class="rsec__n">${n}/${items.length}</span></summary><p class="rsec__desc">${esc(b.aciklama)}</p><ul class="rlist">${rows.join('')}</ul></details>`
    }).join('')

    const depHtml = r.bagimliliklar.length
      ? `<details class="rsec rsec--dep" data-sec="dep" ${isOpen('dep', false) ? 'open' : ''}><summary class="rsec__title">Otomatik gelecek bağımlılıklar<span class="rsec__n">${r.bagimliliklar.length}</span></summary><p class="rsec__desc">Seçtiğiniz modüller bunları gerektirir; Odoo kurulumda kendiliğinden ekler.</p><ul class="deplist">${r.bagimliliklar.map((x) => `<li><button type="button" class="linklike linklike--tn" data-open="${esc(x.m.id)}">${tn(x.m.name)}</button> <span class="muted">${esc(x.m.ad_tr || '')}, gerektiren: ${esc([...x.for].join(', '))}</span></li>`).join('')}</ul></details>`
      : ''
    const coreHtml = r.coreEk.length ? `<p class="rnote">Seçilen modüller şu Odoo modüllerini de kuracak: ${r.coreEk.map((c) => `${tn(c.name)}${c.ee ? ' (Enterprise)' : ''}`).join(', ')}</p>` : ''
    const warnHtml = r.uyarilar.length
      ? `<section class="rsec rsec--warn"><h3 class="rsec__title">Uyarılar<span class="rsec__n">${r.uyarilar.length}</span></h3><ul class="warnlist">${r.uyarilar.map((u) => `<li><strong>${esc(u.baslik)}.</strong> ${esc(u.mesaj)}</li>`).join('')}</ul></section>`
      : ''
    const skipHtml = r.atlananlar.length
      ? `<details class="rsec rsec--skip" data-sec="skip" ${isOpen('skip', false) ? 'open' : ''}><summary class="rsec__title">Listelenmeyenler<span class="rsec__n">${r.atlananlar.length}</span></summary><p class="rsec__desc">Profile uyan ama ilgili uygulama seçilmediği veya sürüm uygun olmadığı için önerilmeyen modüller.</p><ul class="deplist">${r.atlananlar.map((x) => `<li><button type="button" class="linklike linklike--tn" data-open="${esc(x.m.id)}">${tn(x.m.name)}</button> <span class="muted">${esc(x.neden)}</span></li>`).join('')}</ul></details>`
      : ''
    const trPlan = p.ulke === 'tr' && D.l10n.tr_plan ? '<p class="rnote">Türkiye için adım adım yerelleştirme planı: <a href="#/yerellestirme/tr">Yerelleştirme sayfası</a>.</p>' : ''

    $('#recipe', root).innerHTML = `
      <div class="sheet">
        <header class="sheet__head">
          <h2 class="sheet__title">Kurulum reçetesi</h2>
          <p class="sheet__profile">${esc(prof.join(' / ')) || 'Profil seçilmedi'}</p>
          <dl class="totals">
            <div><dt>Uygulama</dt><dd>${fmtInt(r.sayilar.uygulama)}</dd></div>
            <div><dt>Yerelleştirme</dt><dd>${fmtInt(r.sayilar.l10n)}</dd></div>
            <div><dt>Modül</dt><dd>${fmtInt(r.sayilar.modul)}</dd></div>
            <div><dt>Bağımlılık</dt><dd>${fmtInt(r.sayilar.bagimlilik)}</dd></div>
          </dl>
          <div class="sheet__actions">
            <button type="button" class="btn btn--primary" data-export="cmd">Kurulum komutunu kopyala</button>
            <button type="button" class="btn btn--ghost" data-export="names">Teknik adları kopyala</button>
            <button type="button" class="btn btn--ghost" data-export="csv">Excel (CSV) indir</button>
            <button type="button" class="btn btn--ghost" data-export="print">Yazdır / PDF</button>
            <button type="button" class="btn btn--ghost" data-export="share">Bağlantıyı paylaş</button>
            <button type="button" class="linklike" data-export="reset">Sıfırla</button>
          </div>
        </header>
        ${warnHtml}
        <details class="rsec rsec--apps" data-sec="apps" ${isOpen('apps', true) ? 'open' : ''}><summary class="rsec__title">Odoo uygulamaları<span class="rsec__n">${r.sayilar.uygulama}/${r.uygulamalar.length}</span></summary><ul class="rlist">${appRows.join('') || '<li class="muted">Faaliyet seçince uygulamalar burada listelenir.</li>'}</ul></details>
        <details class="rsec rsec--l10n" data-sec="l10n" ${isOpen('l10n', true) ? 'open' : ''}><summary class="rsec__title">Yerelleştirme: ${esc(D.countryNames[p.ulke] || p.ulke)}<span class="rsec__n">${r.sayilar.l10n}/${r.l10n.length}</span></summary>${trPlan}<ul class="rlist">${l10nRows.join('') || '<li class="muted">Bu ülke için Odoo standart yerelleştirme modülü yok.</li>'}</ul></details>
        ${secHtml}
        ${depHtml}
        ${coreHtml}
        ${skipHtml}
      </div>`

    const nowChecked = new Set($$('#recipe input[type=checkbox]:checked', root).map((c) => c.closest('[data-rowid]')?.dataset.rowid))
    if (lastChecked && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const id of nowChecked) if (!lastChecked.has(id)) $(`[data-rowid="${CSS.escape(id)}"]`, root)?.classList.add('is-new')
    }
    lastChecked = nowChecked
    renderAppsStep(r)
    $('#wiz-status', root).textContent = `Reçete güncellendi: ${r.sayilar.uygulama} uygulama, ${r.sayilar.l10n} yerelleştirme, ${r.sayilar.modul} modül, ${r.sayilar.bagimlilik} bağımlılık.`
    return r
  }

  function refresh({ needs = true } = {}) {
    p = getProfile()
    syncForm()
    if (needs) renderNeeds()
    current = renderRecipe()
  }

  function update(mut, opts) {
    const fk = focusKey(document.activeElement)
    const next = getProfile()
    mut(next)
    setProfile(next)
    refresh(opts)
    if (fk && !root.contains(document.activeElement)) refocus(fk, root)
  }

  form.addEventListener('change', (e) => {
    const t = e.target
    if (t.id === 'wiz-country') update((x) => Object.assign(x, { ulke: t.value, l10nSecim: {} }))
    else if (t.dataset.act) update((x) => { x.faaliyetler = t.checked ? [...x.faaliyetler, t.dataset.act] : x.faaliyetler.filter((k) => k !== t.dataset.act) })
    else if (t.dataset.sec) update((x) => { x.sektorler = t.checked ? [...x.sektorler, t.dataset.sec] : x.sektorler.filter((k) => k !== t.dataset.sec) })
    else if (t.dataset.need) update((x) => { x.ihtiyacEkle = t.checked ? [...x.ihtiyacEkle, t.dataset.need] : x.ihtiyacEkle.filter((k) => k !== t.dataset.need) })
    else if (t.dataset.appAdd) {
      update((x) => {
        x.appEkle = t.checked ? [...x.appEkle, t.dataset.appAdd] : x.appEkle.filter((k) => k !== t.dataset.appAdd)
        x.appCikar = x.appCikar.filter((k) => k !== t.dataset.appAdd)
      }, { needs: false })
    }
  })
  form.addEventListener('input', (e) => {
    if (e.target.id === 'need-q') filterNeeds(e.target.value)
  })
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-edition],[data-preset],[data-need-toggle],[data-export]')
    if (!t) return
    if (t.dataset.edition) update((x) => { x.surum = t.dataset.edition })
    else if (t.dataset.preset) {
      const pr = HAZIR_PROFILLER[Number(t.dataset.preset)]
      update((x) => Object.assign(x, { ...BOS_PROFIL, ulke: x.ulke, surum: x.surum, faaliyetler: pr.faaliyetler, sektorler: pr.sektorler, secim: {}, l10nSecim: {} }))
      toast(`${pr.ad} profili uygulandı`)
    } else if (t.dataset.needToggle) {
      const k = t.dataset.needToggle
      update((x) => { x.ihtiyacCikar = x.ihtiyacCikar.includes(k) ? x.ihtiyacCikar.filter((v) => v !== k) : [...x.ihtiyacCikar, k] })
    } else if (t.dataset.export) exportAction(t.dataset.export)
  })
  $('#recipe', root).addEventListener('change', (e) => {
    const t = e.target
    if (!t.dataset.row) return
    const rid = t.value
    if (t.dataset.row === 'app') {
      const name = rid.slice(4)
      const sugg = current.uygulamalar.find((a) => a.name === name)?.suggested
      update((x) => {
        x.appEkle = x.appEkle.filter((k) => k !== name)
        x.appCikar = x.appCikar.filter((k) => k !== name)
        if (t.checked && !sugg) x.appEkle.push(name)
        if (!t.checked && sugg) x.appCikar.push(name)
      }, { needs: false })
    } else if (t.dataset.row === 'l10n') {
      const name = rid.slice(5)
      update((x) => { x.l10nSecim[name] = t.checked }, { needs: false })
    } else {
      const item = Object.values(current.bolumler).flat().find((x) => x.m.id === rid)
      update((x) => {
        if (item && item.def === t.checked) delete x.secim[rid]
        else x.secim[rid] = t.checked
      }, { needs: false })
    }
  })

  function checkedRows(r) {
    const rows = []
    let i = 0
    for (const a of r.uygulamalar.filter((x) => x.checked)) rows.push([++i, 'Odoo uygulaması', a.name, a.ad, a.ee ? 'Odoo Enterprise' : 'Odoo Community', a.reasons.join('; '), ''])
    for (const x of r.l10n.filter((y) => y.checked)) rows.push([++i, 'Yerelleştirme', x.name, D.odoo.ad?.[x.name] || '', x.ee ? 'Odoo Enterprise' : 'Odoo Community', x.reasons.join('; '), ''])
    for (const b of BOLUMLER) for (const x of r.bolumler[b.key].filter((y) => y.checked)) rows.push([++i, b.ad, x.m.name, x.m.ad_tr, x.m.repo === 'eska' ? 'ESKA' : x.m.kaynak || 'External', x.reasons.join('; '), x.m.uyari || ''])
    for (const x of r.bagimliliklar) rows.push([++i, 'Bağımlılık', x.m.name, x.m.ad_tr, x.m.repo === 'eska' ? 'ESKA' : x.m.kaynak || 'External', `Gerektiren: ${[...x.for].join(', ')}`, x.m.uyari || ''])
    return rows
  }

  function exportAction(kind) {
    const r = current
    if (kind === 'cmd') {
      if (!r.kurulum.length) return toast('Reçete boş')
      copyText(`./odoo-bin -c odoo.conf -d VERITABANI -i ${r.kurulum.join(',')} --stop-after-init`, 'Kurulum komutu kopyalandı')
    } else if (kind === 'names') {
      copyText(r.kurulum.join(','), 'Teknik adlar kopyalandı')
    } else if (kind === 'csv') {
      const head = ['Sıra', 'Bölüm', 'Teknik ad', 'Ad', 'Kaynak', 'Neden', 'Uyarı']
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const csv = '﻿' + [head, ...checkedRows(r)].map((rw) => rw.map(q).join(';')).join('\r\n')
      download(`kurulum-recetesi-${p.ulke}.csv`, csv, 'text/csv;charset=utf-8')
    } else if (kind === 'print') {
      for (const d of $$('#recipe details', root)) d.open = true
      window.print()
    } else if (kind === 'share') {
      copyText(`${location.origin}${location.pathname}#/sihirbaz?p=${encodeState(getProfile())}`, 'Paylaşım bağlantısı kopyalandı')
    } else if (kind === 'reset') {
      setProfile({ ...BOS_PROFIL, ulke: p.ulke, surum: p.surum })
      refresh()
      toast('Profil sıfırlandı')
    }
  }

  refresh()
}
