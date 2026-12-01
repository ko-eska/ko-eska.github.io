// ESKA Modül Rehberi — Katalog (ana sayfa): ESKA / External / Odoo standart ayrımı, arama ve filtreler
import { $, $$, esc, debounce, fmtInt, store, trCompare, focusKey, refocus } from './util.js'
import { search } from './search.js'
import { ctx, moduleCard, moduleRow, sortItems } from './ui.js'

const STATE_KEY = 'eska-rehber:katalog'
const DEFAULT = {
  q: '',
  kaynak: 'hepsi',
  seviye: [],
  alan: [],
  faaliyet: [],
  sektor: [],
  ihtiyac: [],
  ulke: [],
  gizliTeknik: true,
  eeGizle: false,
  genelSektor: false,
  gorunum: 'kart',
  sirala: 'ilgili',
}
const PAGE = 60

const KAYNAK_NOTU = {
  hepsi: 'Üç kaynağın tamamı. Kartın sağ üstündeki etiket modülün nereden geldiğini gösterir.',
  eska: 'ESKA’nın kendi geliştirdiği modüller (eska_addons deposu). Destek, hata düzeltme ve güncellemeden ESKA sorumludur.',
  external: 'OCA (Odoo Community Association) ve diğer geliştiricilerin modülleri (external_addons deposu). ESKA tarafından seçilip pakete alınmıştır; kaynak kodu topluluğa aittir.',
  odoo: 'Odoo’nun kendi uygulamaları (Community ve Enterprise). Yeni kurulumda önce bunlar seçilir, depolarımızdaki modüller bunların üzerine kurulur.',
}

const ORNEKLER = [
  'teklif satırında ürün görseli',
  'dövizli fatura ve kur farkı',
  'e-irsaliye',
  'satın alma onay akışı',
  'lot ve son kullanma tarihi',
  'yıllık izin hakedişi',
  'kargo entegrasyonu',
  'çoklu iskonto',
]

const FACETS = [
  { key: 'seviye', title: 'Kurulum seviyesi', open: true },
  { key: 'alan', title: 'Alan', open: true },
  { key: 'faaliyet', title: 'Faaliyet', open: false },
  { key: 'sektor', title: 'Sektör', open: false },
  { key: 'ihtiyac', title: 'İhtiyaç', open: false },
  { key: 'ulke', title: 'Ülke', open: false },
]

export function renderCatalog(root, navigate, params = {}) {
  const D = ctx.D
  const st = { ...DEFAULT, ...store.get(STATE_KEY, {}, 'session') }
  if (params.q != null) st.q = params.q
  if (params.kaynak && KAYNAK_NOTU[params.kaynak]) st.kaynak = params.kaynak
  if (params.alan) st.alan = [params.alan]
  let shown = PAGE

  const counts = {
    hepsi: D.items.length,
    eska: D.modules.filter((m) => m.repo === 'eska').length,
    external: D.modules.filter((m) => m.repo === 'external').length,
    odoo: D.apps.length,
  }

  root.innerHTML = `
  <section class="cat-hero">
    <h1 class="cat-hero__title">Hangi modül, kime, neden?</h1>
    <p class="cat-hero__lead">ESKA’nın geliştirdiği ve dış kaynaklı (OCA ve diğer geliştiriciler) Odoo 18 modülleri: ne işe yaradıkları, hangi firmaya ve neden kuruldukları.</p>
    <form class="searchbar" role="search" id="cat-form">
      <label class="sr-only" for="cat-q">Katalogda ara</label>
      <input id="cat-q" class="searchbar__input" type="search" value="${esc(st.q)}" placeholder="Müşterinin isteğini yazın, ör. teklif satırlarında ürün görseli" autocomplete="off" spellcheck="false">
      <button type="button" class="btn btn--ghost searchbar__ask" data-act="ask">Asistana sor</button>
    </form>
    <div class="examples" aria-label="Örnek aramalar">${ORNEKLER.map((x) => `<button type="button" class="example" data-example="${esc(x)}">${esc(x)}</button>`).join('')}</div>
  </section>

  <div class="srcbar" role="tablist" aria-label="Modül kaynağı">
    ${[
      ['hepsi', 'Tümü'],
      ['eska', 'ESKA'],
      ['external', 'External'],
      ['odoo', 'Odoo standart'],
    ]
      .map(([k, label]) => `<button type="button" role="tab" class="srctab srctab--${k}" data-src="${k}" aria-selected="${st.kaynak === k}">${label}<span class="srctab__count">${fmtInt(counts[k])}</span></button>`)
      .join('')}
  </div>
  <p class="srcnote" id="srcnote"></p>

  <div class="cat-layout">
    <aside class="filters" id="filters" aria-label="Filtreler">
      <div class="filters__head">
        <h2 class="filters__title">Filtreler</h2>
        <button type="button" class="linklike" data-act="clear">Temizle</button>
        <button type="button" class="filters__close" data-act="close-filters" aria-label="Filtreleri kapat">Kapat</button>
      </div>
      <div id="facets"></div>
      <fieldset class="opts">
        <legend class="sr-only">Seçenekler</legend>
        <label class="check"><input type="checkbox" data-opt="gizliTeknik" ${st.gizliTeknik ? 'checked' : ''}> Teknik ve geçici modülleri gizle</label>
        <label class="check"><input type="checkbox" data-opt="eeGizle" ${st.eeGizle ? 'checked' : ''}> Enterprise gerektirenleri gizle</label>
        <label class="check"><input type="checkbox" data-opt="genelSektor" ${st.genelSektor ? 'checked' : ''}> Sektör filtresinde tüm sektörlere uygun olanları da göster</label>
      </fieldset>
    </aside>

    <section class="results">
      <div class="results__bar">
        <button type="button" class="btn btn--ghost results__filters-btn" data-act="open-filters">Filtreler</button>
        <p class="results__count" id="res-count" role="status"></p>
        <label class="select"><span class="sr-only">Sıralama</span>
          <select id="res-sort">
            <option value="ilgili">İlgiye göre</option>
            <option value="seviye">Kurulum seviyesine göre</option>
            <option value="alan">Alana göre</option>
            <option value="ad">Türkçe ada göre</option>
            <option value="teknik">Teknik ada göre</option>
          </select>
        </label>
        <div class="seg" role="group" aria-label="Görünüm">
          <button type="button" data-view="kart" aria-pressed="${st.gorunum === 'kart'}">Kart</button>
          <button type="button" data-view="liste" aria-pressed="${st.gorunum === 'liste'}">Liste</button>
        </div>
      </div>
      <div id="active-filters" class="activef"></div>
      <div id="areas"></div>
      <div id="res-list"></div>
      <div class="results__more"><button type="button" class="btn btn--ghost" id="res-more" hidden>Daha fazla göster</button></div>
    </section>
  </div>`

  const $q = $('#cat-q', root)
  $('#res-sort', root).value = st.sirala

  function save() {
    store.set(STATE_KEY, st, 'session')
  }

  function matches(item, skip) {
    if (st.kaynak !== 'hepsi' && item.repo !== st.kaynak) return false
    if (st.gizliTeknik && (item.seviye === 'teknik' || item.seviye === 'gecici')) return false
    if (st.eeGizle && item.enterprise) return false
    if (skip !== 'seviye' && st.seviye.length && !st.seviye.includes(item.seviye)) return false
    if (skip !== 'alan' && st.alan.length && !st.alan.includes(item.alan)) return false
    if (skip !== 'faaliyet' && st.faaliyet.length && !(item.faaliyetler || []).some((k) => st.faaliyet.includes(k))) return false
    if (skip !== 'sektor' && st.sektor.length) {
      const s = item.sektorler || []
      if (!(s.some((k) => st.sektor.includes(k)) || (st.genelSektor && s.length === 0))) return false
    }
    if (skip !== 'ihtiyac' && st.ihtiyac.length && !(item.ihtiyaclar || []).some((k) => st.ihtiyac.includes(k))) return false
    if (skip !== 'ulke' && st.ulke.length) {
      const u = item.ulkeler || []
      if (!(u.some((k) => st.ulke.includes(k)) || (st.ulke.includes('_genel') && u.length === 0))) return false
    }
    return true
  }

  function facetValues(key, pool) {
    const count = new Map()
    const inc = (k) => count.set(k, (count.get(k) || 0) + 1)
    for (const it of pool) {
      if (key === 'seviye') inc(it.seviye)
      else if (key === 'alan') inc(it.alan)
      else if (key === 'faaliyet') (it.faaliyetler || []).forEach(inc)
      else if (key === 'sektor') (it.sektorler || []).forEach(inc)
      else if (key === 'ihtiyac') (it.ihtiyaclar || []).forEach(inc)
      else if (key === 'ulke') {
        if ((it.ulkeler || []).length) it.ulkeler.forEach(inc)
        else inc('_genel')
      }
    }
    let opts = []
    if (key === 'seviye') opts = D.tx.seviyeler.map((s) => ({ k: s.key, label: s.ad }))
    else if (key === 'alan') opts = [...new Set([...D.alanlar, ...count.keys()])].filter(Boolean).sort(trCompare).map((a) => ({ k: a, label: a }))
    else if (key === 'faaliyet') opts = D.tx.faaliyetler.map((f) => ({ k: f.key, label: f.ad }))
    else if (key === 'sektor') opts = D.tx.sektorler.map((s) => ({ k: s.key, label: s.ad, group: D.lbl(D.T.sektorGrup, s.grup) }))
    else if (key === 'ihtiyac') opts = D.tx.ihtiyaclar.map((n) => ({ k: n.key, label: n.ad, group: D.lbl(D.T.ihtiyacGrup, n.grup) }))
    else if (key === 'ulke') {
      opts = [...count.keys()].filter((k) => k !== '_genel').sort((a, b) => trCompare(D.countryNames[a] || a, D.countryNames[b] || b)).map((k) => ({ k, label: D.countryNames[k] || k }))
      opts.push({ k: '_genel', label: 'Ülkeden bağımsız' })
    }
    return opts.map((o) => ({ ...o, n: count.get(o.k) || 0 }))
  }

  function renderFacets() {
    const host = $('#facets', root)
    const openState = Object.fromEntries($$('details[data-facet]', host).map((d) => [d.dataset.facet, d.open]))
    const filterText = $('#need-filter', host)?.value || ''
    host.innerHTML = FACETS.map((f) => {
      const pool = D.items.filter((it) => matches(it, f.key))
      const vals = facetValues(f.key, pool).filter((o) => o.n > 0 || st[f.key].includes(o.k))
      const sel = st[f.key]
      const open = openState[f.key] ?? (f.open || sel.length > 0)
      let lastGroup = null
      const items = vals
        .map((o) => {
          const head = o.group && o.group !== lastGroup ? `<li class="facet__group">${esc((lastGroup = o.group))}</li>` : ''
          return `${head}<li><label class="check${o.n ? '' : ' is-empty'}"><input type="checkbox" data-facet="${f.key}" value="${esc(o.k)}" ${sel.includes(o.k) ? 'checked' : ''}><span class="check__label">${f.key === 'seviye' ? `<span class="dot dot--${esc(o.k)}"></span>` : ''}${esc(o.label)}</span><span class="check__n">${o.n}</span></label></li>`
        })
        .join('')
      return `<details class="facet" data-facet="${f.key}" ${open ? 'open' : ''}>
        <summary class="facet__title">${esc(f.title)}${sel.length ? `<span class="facet__sel">${sel.length}</span>` : ''}</summary>
        ${f.key === 'ihtiyac' ? `<input type="search" class="facet__filter" id="need-filter" placeholder="İhtiyaç ara" value="${esc(filterText)}">` : ''}
        <ul class="facet__list">${items || '<li class="muted">Bu seçimde değer yok.</li>'}</ul>
      </details>`
    }).join('')
    if (filterText) applyNeedFilter(filterText)
  }

  function applyNeedFilter(text) {
    const t = text.toLocaleLowerCase('tr')
    for (const li of $$('details[data-facet="ihtiyac"] .facet__list li', root)) {
      if (li.classList.contains('facet__group')) continue
      li.hidden = t && !li.textContent.toLocaleLowerCase('tr').includes(t)
    }
  }

  function activeFilters() {
    const chips = []
    const lab = {
      seviye: (k) => D.lbl(D.T.seviye, k),
      alan: (k) => k,
      faaliyet: (k) => D.lbl(D.T.faaliyet, k),
      sektor: (k) => D.lbl(D.T.sektor, k),
      ihtiyac: (k) => D.lbl(D.T.ihtiyac, k),
      ulke: (k) => (k === '_genel' ? 'Ülkeden bağımsız' : D.countryNames[k] || k),
    }
    for (const f of FACETS) for (const k of st[f.key]) chips.push(`<button type="button" class="fchip" data-remove="${f.key}" data-value="${esc(k)}" aria-label="${esc(`${f.title} filtresini kaldır: ${lab[f.key](k)}`)}">${esc(lab[f.key](k))}<span aria-hidden="true">×</span></button>`)
    $('#active-filters', root).innerHTML = chips.join('')
  }

  function renderAreas(list) {
    const host = $('#areas', root)
    const noFilter = !st.q && FACETS.every((f) => !st[f.key].length)
    if (!noFilter || st.kaynak === 'odoo') {
      host.innerHTML = ''
      return
    }
    const byArea = new Map()
    for (const it of list) byArea.set(it.alan, (byArea.get(it.alan) || 0) + 1)
    const areas = [...byArea.entries()].filter(([a]) => a).sort((a, b) => b[1] - a[1])
    host.innerHTML = `<div class="areas"><h2 class="areas__title">Alana göre göz atın</h2><p class="areas__lead">Bir alan seçin; modüller önce “Temel”, sonra “Önerilen” sırasıyla listelenir. Örneğin muhasebe kullanan bir müşteri için “Muhasebe”yi seçin.</p>
      <div class="areas__grid">${areas.map(([a, n]) => `<button type="button" class="area" data-area="${esc(a)}"><span class="area__name">${esc(a)}</span><span class="area__n">${n}</span></button>`).join('')}</div></div>`
  }

  function compute() {
    const pool = D.items.filter((it) => matches(it))
    if (st.q.trim()) {
      const res = search(D.index, st.q, { limit: 400, filter: (d) => matches(d) })
      if (st.sirala === 'ilgili') return { list: res.map((r) => r.d), pool, searched: true }
      return { list: sortItems(res.map((r) => r.d), st.sirala), pool, searched: true }
    }
    return { list: sortItems(pool, st.sirala === 'ilgili' ? 'seviye' : st.sirala), pool, searched: false }
  }

  function renderResults() {
    const { list, pool, searched } = compute()
    $('#srcnote', root).textContent = KAYNAK_NOTU[st.kaynak]
    for (const b of $$('[data-src]', root)) b.setAttribute('aria-selected', String(b.dataset.src === st.kaynak))
    for (const b of $$('[data-view]', root)) b.setAttribute('aria-pressed', String(b.dataset.view === st.gorunum))
    const total = list.length
    $('#res-count', root).textContent = searched ? `“${st.q}” için ${fmtInt(total)} sonuç` : `${fmtInt(total)} modül`
    renderAreas(pool)
    activeFilters()
    const host = $('#res-list', root)
    if (!total) {
      host.innerHTML = `<div class="empty"><h2>Bu aramaya uyan modül bulunamadı.</h2><p>Kelimeleri sadeleştirin veya filtreleri temizleyin. İhtiyacı cümleyle anlatmak için asistanı deneyin: depolarımızda yoksa internetten araştırıp bunu açıkça belirtir.</p><button type="button" class="btn btn--primary" data-act="ask">Asistana sor</button></div>`
      $('#res-more', root).hidden = true
      return
    }
    const slice = list.slice(0, shown)
    host.innerHTML =
      st.gorunum === 'liste'
        ? `<div class="tablewrap"><table class="mtable"><thead><tr><th scope="col">Modül</th><th scope="col">Kaynak</th><th scope="col">Seviye</th><th scope="col">Alan</th><th scope="col">Ne işe yarar</th></tr></thead><tbody>${slice.map(moduleRow).join('')}</tbody></table></div>`
        : `<div class="cards">${slice.map((it) => moduleCard(it)).join('')}</div>`
    const more = $('#res-more', root)
    more.hidden = total <= shown
    more.textContent = `Daha fazla göster (${fmtInt(total - shown)} kaldı)`
  }

  function update({ facets = true } = {}) {
    const fk = focusKey(document.activeElement)
    shown = PAGE
    save()
    if (facets) renderFacets()
    renderResults()
    if (fk && !root.contains(document.activeElement)) refocus(fk, root)
  }

  const onType = debounce(() => {
    st.q = $q.value
    update()
  }, 140)

  $q.addEventListener('input', onType)
  $('#cat-form', root).addEventListener('submit', (e) => {
    e.preventDefault()
    st.q = $q.value
    update()
  })
  $('#res-sort', root).addEventListener('change', (e) => {
    st.sirala = e.target.value
    update({ facets: false })
  })
  $('#res-more', root).addEventListener('click', () => {
    shown += PAGE
    renderResults()
  })

  root.addEventListener('change', (e) => {
    const t = e.target
    if (t.dataset.facet) {
      const key = t.dataset.facet
      const set = new Set(st[key])
      if (t.checked) set.add(t.value)
      else set.delete(t.value)
      st[key] = [...set]
      update()
    } else if (t.dataset.opt) {
      st[t.dataset.opt] = t.checked
      update()
    }
  })
  root.addEventListener('input', (e) => {
    if (e.target.id === 'need-filter') applyNeedFilter(e.target.value)
  })
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-src],[data-view],[data-area],[data-example],[data-remove],[data-act]')
    if (!t) return
    if (t.dataset.src) {
      st.kaynak = t.dataset.src
      if (st.kaynak === 'odoo') st.alan = []
      update()
    } else if (t.dataset.view) {
      st.gorunum = t.dataset.view
      save()
      renderResults()
    } else if (t.dataset.area) {
      st.alan = [t.dataset.area]
      if (st.sirala === 'ilgili') st.sirala = 'seviye'
      $('#res-sort', root).value = st.sirala
      update()
      $('#res-count', root).scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (t.dataset.example) {
      st.q = t.dataset.example
      $q.value = st.q
      update()
    } else if (t.dataset.remove) {
      st[t.dataset.remove] = st[t.dataset.remove].filter((v) => v !== t.dataset.value)
      update()
    } else if (t.dataset.act === 'clear') {
      for (const f of FACETS) st[f.key] = []
      update()
    } else if (t.dataset.act === 'ask') {
      const q = $q.value.trim()
      navigate(q ? `#/asistan?soru=${encodeURIComponent(q)}` : '#/asistan')
    } else if (t.dataset.act === 'open-filters') {
      $('#filters', root).classList.add('is-open')
    } else if (t.dataset.act === 'close-filters') {
      $('#filters', root).classList.remove('is-open')
    }
  })

  update()
  if (params.q != null) $q.focus()
}
