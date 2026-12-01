// ESKA Modül Rehberi — kurulum öneri motoru (saf fonksiyonlar; arayüzden ve asistandan çağrılır)
//
// Profil (p):
//   ulke           : 'tr'            surum : 'enterprise' | 'community'
//   faaliyetler    : ['uretim', …]   sektorler : ['otomotiv', …]
//   ihtiyacEkle    : müşterinin ÖZELLİKLE istediği ihtiyaçlar (güçlü)
//   ihtiyacCikar   : profilden gelen ama istenmeyen ihtiyaçlar
//   appEkle/appCikar : Odoo uygulaması elle ekleme/çıkarma
//   secim          : { 'eska:modul': true|false } elle işaretleme
//   l10nSecim      : { l10n_modul: true|false }
import { odooClosure } from './data.js'
import { trCompare } from './util.js'

export const BOS_PROFIL = Object.freeze({
  ulke: 'tr',
  surum: 'enterprise',
  faaliyetler: [],
  sektorler: [],
  ihtiyacEkle: [],
  ihtiyacCikar: [],
  appEkle: [],
  appCikar: [],
  secim: {},
  l10nSecim: {},
})

export const HAZIR_PROFILLER = [
  { ad: 'Jant fabrikası', aciklama: 'Üretim, toptan satış, e-ticaret ve ihracat', faaliyetler: ['uretim', 'toptan_satis', 'eticaret', 'ihracat'], sektorler: ['otomotiv', 'metal'] },
  { ad: 'Gıda üreticisi', aciklama: 'Üretim, dağıtım ve depo', faaliyetler: ['uretim', 'toptan_satis', 'depolama', 'lojistik'], sektorler: ['gida'] },
  { ad: 'Medikal ithalatçı', aciklama: 'İthalat, toptan satış ve depo', faaliyetler: ['ithalat', 'toptan_satis', 'depolama'], sektorler: ['medikal'] },
  { ad: 'Tekstil (fasonlu)', aciklama: 'Üretim, fason ve ihracat', faaliyetler: ['uretim', 'fason', 'ihracat'], sektorler: ['tekstil'] },
  { ad: 'Mobilya e-ticaret', aciklama: 'Üretim, web mağazası ve pazaryeri', faaliyetler: ['uretim', 'eticaret', 'pazaryeri', 'lojistik'], sektorler: ['mobilya', 'ev_yasam'] },
  { ad: 'Distribütör', aciklama: 'İthalat, bayi ağı ve depo', faaliyetler: ['distributorluk', 'toptan_satis', 'ithalat', 'depolama'], sektorler: [] },
  { ad: 'Yazılım / danışmanlık', aciklama: 'Hizmet, proje ve abonelik', faaliyetler: ['hizmet', 'proje', 'abonelik'], sektorler: ['bilisim'] },
  { ad: 'İnşaat taahhüt', aciklama: 'Proje ve satın alma', faaliyetler: ['proje', 'satin_alma'], sektorler: ['insaat'] },
]

const NON_APPS = new Set(['base', 'product', 'mail', 'web', 'uom', 'base_setup'])

export function normalizeProfile(p) {
  const x = { ...BOS_PROFIL, ...(p || {}) }
  for (const k of ['faaliyetler', 'sektorler', 'ihtiyacEkle', 'ihtiyacCikar', 'appEkle', 'appCikar']) {
    x[k] = Array.isArray(x[k]) ? [...new Set(x[k].filter((v) => typeof v === 'string'))] : []
  }
  x.ulke = typeof x.ulke === 'string' && /^[a-z]{2}$/.test(x.ulke) ? x.ulke : 'tr'
  x.surum = x.surum === 'community' ? 'community' : 'enterprise'
  x.secim = x.secim && typeof x.secim === 'object' && !Array.isArray(x.secim) ? { ...x.secim } : {}
  x.l10nSecim = x.l10nSecim && typeof x.l10nSecim === 'object' && !Array.isArray(x.l10nSecim) ? { ...x.l10nSecim } : {}
  return x
}

// Profilden (faaliyet, sektör, ülke) gelen ihtiyaçlar ve kaynakları
export function impliedNeeds(D, p) {
  const out = new Map()
  const add = (k, src) => {
    if (!D.T.ihtiyac.has(k)) return
    if (!out.has(k)) out.set(k, [])
    out.get(k).push(src)
  }
  for (const f of p.faaliyetler) for (const k of D.T.faaliyet.get(f)?.ihtiyaclar || []) add(k, { tip: 'faaliyet', key: f, ad: D.lbl(D.T.faaliyet, f) })
  for (const s of p.sektorler) for (const k of D.T.sektor.get(s)?.ihtiyaclar || []) add(k, { tip: 'sektor', key: s, ad: D.lbl(D.T.sektor, s) })
  for (const k of D.tx.ulke_on_ayarlari?.[p.ulke]?.ihtiyaclar || []) add(k, { tip: 'ulke', key: p.ulke, ad: D.countryNames[p.ulke] || p.ulke })
  return out
}

export function needSets(D, p) {
  const implied = impliedNeeds(D, p)
  const strong = new Set(p.ihtiyacEkle)
  const removed = new Set(p.ihtiyacCikar)
  const weak = new Set([...implied.keys()].filter((k) => !removed.has(k) && !strong.has(k)))
  const all = new Set([...weak, ...strong])
  return { implied, strong, weak, all }
}

export function suggestedApps(D, p, needsAll) {
  const out = new Map()
  const add = (name, reason) => {
    if (NON_APPS.has(name)) return
    if (!out.has(name)) out.set(name, [])
    if (reason && !out.get(name).includes(reason)) out.get(name).push(reason)
  }
  for (const a of D.apps) if (a.seviye === 'temel' && !a.otomatik_gelen) add(a.name, 'Hemen her kurulumda kullanılır')
  for (const f of p.faaliyetler) for (const a of D.T.faaliyet.get(f)?.uygulamalar || []) add(a, `Faaliyet: ${D.lbl(D.T.faaliyet, f)}`)
  for (const k of needsAll) for (const a of D.T.ihtiyac.get(k)?.uygulamalar || []) add(a, `İhtiyaç: ${D.lbl(D.T.ihtiyac, k)}`)
  return out
}

export function appLabel(D, name) {
  return D.appByName.get(name)?.ad_tr || D.odoo.ad?.[name] || name
}

export function isEnterpriseName(D, name) {
  const app = D.appByName.get(name)
  if (app) return app.edition === 'enterprise'
  return D.odoo.ed?.[name] === 'e'
}

function l10nTypeLabel(D, name, cc) {
  if (name === `l10n_${cc}`) return 'Temel yerelleştirme: hesap planı, vergiler, mali pozisyonlar'
  const rest = name.slice(`l10n_${cc}`.length)
  const hit = (D.l10n.tipler || []).find((t) => t.desen && !t.desen.includes('<') && rest.includes(t.desen.replace(/^l10n_/, '')))
  return hit?.aciklama || ''
}

function buildL10n(D, p, selectedApps, isCE) {
  const cc = p.ulke
  const sel = p.l10nSecim || {}
  const base = odooClosure(D, selectedApps)
  const out = []
  const seen = new Set()
  if (cc === 'tr' && D.l10n.tr_plan?.adimlar?.length) {
    for (const step of D.l10n.tr_plan.adimlar) {
      for (const x of step.moduller || []) {
        if (x.kaynak !== 'core' && x.kaynak !== 'enterprise') continue
        const name = x.technical_name
        if (seen.has(name)) continue
        seen.add(name)
        const ee = x.kaynak === 'enterprise' || D.odoo.ed?.[name] === 'e'
        const reasons = [x.neden, x.kosul ? `Koşul: ${x.kosul}` : ''].filter(Boolean)
        if (ee && isCE) {
          out.push({ name, ee, unavailable: true, reasons: [...reasons, 'Enterprise gerektirir'], checked: false, def: false, zorunluluk: x.zorunluluk })
          continue
        }
        const deps = D.odoo.deps?.[name] || []
        const depsOk = deps.every((d) => base.has(d) || d.startsWith('l10n_'))
        const def = x.zorunluluk === 'zorunlu' || (x.zorunluluk === 'kosullu' && depsOk)
        out.push({ name, ee, reasons, zorunluluk: x.zorunluluk, adim: step.baslik, def, checked: sel[name] ?? def })
      }
    }
    return out
  }
  const mods = (D.l10n.moduller || []).filter((m) => (m.ulkeler || []).includes(cc))
  for (const m of mods.sort((a, b) => trCompare(a.name, b.name))) {
    const ee = m.edition === 'enterprise'
    const isBase = m.name === `l10n_${cc}`
    const tip = l10nTypeLabel(D, m.name, cc)
    const reasons = [tip || m.ad || ''].filter(Boolean)
    if (ee && isCE) {
      out.push({ name: m.name, ee, unavailable: true, reasons: [...reasons, 'Enterprise gerektirir'], checked: false, def: false })
      continue
    }
    if (m.auto && !isBase) {
      out.push({ name: m.name, ee, auto: true, reasons: [...reasons, 'Bağımlılıkları kuruluysa Odoo kendiliğinden kurar'], checked: false, def: false })
      continue
    }
    const deps = D.odoo.deps?.[m.name] || []
    const depsOk = deps.every((d) => base.has(d) || d.startsWith('l10n_'))
    const def = isBase || (depsOk && /_reports$/.test(m.name))
    out.push({ name: m.name, ee, reasons, zorunluluk: isBase ? 'zorunlu' : depsOk ? 'kosullu' : 'opsiyonel', def, checked: sel[m.name] ?? def })
  }
  return out
}

function topoSort(D, mods) {
  const byName = new Map(mods.map((m) => [m.name, m]))
  const out = []
  const state = new Map()
  const visit = (m) => {
    if (state.get(m.name) === 2) return
    if (state.get(m.name) === 1) return // döngü: yok say
    state.set(m.name, 1)
    for (const d of m.bagimliliklar || []) {
      const dm = byName.get(d.name)
      if (dm) visit(dm)
    }
    state.set(m.name, 2)
    out.push(m)
  }
  for (const m of [...mods].sort((a, b) => trCompare(a.name, b.name))) visit(m)
  return out
}

export const BOLUMLER = [
  { key: 'temel', ad: 'Temel modüller', aciklama: 'Koşulu sağlanan her yeni kurulumda kurulur.' },
  { key: 'onerilen', ad: 'Önerilen modüller', aciklama: 'Seçilen faaliyet ve ihtiyaçlara göre kurulması tavsiye edilir.' },
  { key: 'ihtiyac', ad: 'Müşterinin istekleri için', aciklama: 'Özellikle işaretlediğiniz ihtiyaçları karşılar.' },
  { key: 'sektor', ad: 'Sektöre özel', aciklama: 'Seçilen sektörde öne çıkan modüller.' },
  { key: 'alternatif', ad: 'Community alternatifleri', aciklama: 'Enterprise uygulamalarının yerine depolarımızdaki karşılıkları.' },
  { key: 'manuel', ad: 'Elle eklenenler', aciklama: 'Katalogdan listeye eklediğiniz modüller.' },
  { key: 'degerlendir', ad: 'Değerlendirin', aciklama: 'Profile uyuyor ama ancak özel bir ihtiyaç varsa gerekli. Varsayılan olarak seçili değil.' },
  { key: 'ozel', ad: 'Müşteriye özel (teyit edin)', aciklama: 'Belirli bir müşteri veya entegrasyon için yazılmış; kurmadan önce uygunluğunu doğrulayın.' },
]

export function recommend(D, profile) {
  const p = normalizeProfile(profile)
  const isCE = p.surum === 'community'
  const needs = needSets(D, p)
  const acts = new Set(p.faaliyetler)
  const secs = new Set(p.sektorler)
  const secim = p.secim

  // 1) Odoo uygulamaları
  const sugg = suggestedApps(D, p, needs.all)
  const appNames = new Set([...sugg.keys(), ...p.appEkle, ...p.appCikar])
  const uygulamalar = [...appNames]
    .map((name) => {
      const ee = isEnterpriseName(D, name)
      const unavailable = ee && isCE
      const suggested = sugg.has(name)
      const wanted = (suggested || p.appEkle.includes(name)) && !p.appCikar.includes(name)
      return {
        name,
        app: D.appByName.get(name) || null,
        ad: appLabel(D, name),
        ee,
        unavailable,
        suggested,
        reasons: sugg.get(name) || ['Elle eklendi'],
        wanted,
        checked: wanted && !unavailable,
      }
    })
    .sort((a, b) => Number(b.checked) - Number(a.checked) || trCompare(a.ad, b.ad))
  const selectedApps = uygulamalar.filter((a) => a.checked).map((a) => a.name)

  // 2) Ülke yerelleştirmesi (Odoo standart)
  const l10n = buildL10n(D, p, selectedApps, isCE)
  const l10nSelected = l10n.filter((x) => x.checked).map((x) => x.name)
  const closure = odooClosure(D, [...selectedApps, ...l10nSelected])

  // 3) Depo modülleri
  const bolumler = Object.fromEntries(BOLUMLER.map((b) => [b.key, []]))
  const atlananlar = []
  const placed = new Set()
  const push = (bolum, m, reasons, def) => {
    const checked = secim[m.id] ?? def
    bolumler[bolum].push({ m, reasons, def, checked })
    placed.add(m.id)
  }

  if (isCE) {
    for (const a of uygulamalar.filter((x) => x.unavailable && x.wanted)) {
      for (const alt of a.app?.ce_alternatifi || []) {
        const m = D.resolve(alt)
        if (m && m.kind === 'module' && !placed.has(m.id)) push('alternatif', m, [`${a.ad} (Enterprise) yerine Community alternatifi`], true)
      }
    }
  }

  const ihtiyacAd = (k) => D.lbl(D.T.ihtiyac, k)
  for (const m of D.modules) {
    if (placed.has(m.id)) continue
    const manual = secim[m.id] === true
    const res = evaluate(m)
    if (res?.bolum) {
      push(res.bolum, m, res.reasons, res.checked)
    } else if (manual) {
      push('manuel', m, ['Elle eklendi', ...(res?.skip ? [res.skip] : [])], true)
    } else if (res?.skip) {
      atlananlar.push({ m, neden: res.skip, reasons: res.reasons })
    }
  }

  function evaluate(m) {
    if (m.seviye === 'gecici' || m.seviye === 'teknik') return null
    if (m.ulkeler?.length && !m.ulkeler.includes(p.ulke)) return null
    const needAll = m.ihtiyaclar.filter((k) => needs.all.has(k))
    const needStrong = m.ihtiyaclar.filter((k) => needs.strong.has(k))
    const actM = m.faaliyetler.filter((k) => acts.has(k))
    const secM = m.sektorler.filter((k) => secs.has(k))
    const sectorSpecific = m.sektorler.length > 0
    const reasons = []
    if (m.seviye === 'temel') reasons.push(m.temel_kosul ? `Temel kurulum: ${m.temel_kosul}` : 'Temel kurulum')
    for (const k of needStrong) reasons.push(`İstenen: ${ihtiyacAd(k)}`)
    for (const k of needAll.filter((x) => !needs.strong.has(x))) reasons.push(`İhtiyaç: ${ihtiyacAd(k)}`)
    for (const k of actM) reasons.push(`Faaliyet: ${D.lbl(D.T.faaliyet, k)}`)
    for (const k of secM) reasons.push(`Sektör: ${D.lbl(D.T.sektor, k)}`)

    let bolum = null
    let checked = false
    switch (m.seviye) {
      case 'temel':
        bolum = 'temel'
        checked = true
        break
      case 'onerilen':
        if (needAll.length || actM.length) [bolum, checked] = ['onerilen', true]
        else if (secM.length) [bolum, checked] = ['sektor', true]
        break
      case 'ihtiyaca_gore':
        if (sectorSpecific) {
          if (secM.length) [bolum, checked] = ['sektor', needAll.length > 0 || needStrong.length > 0]
          else if (needStrong.length) [bolum, checked] = ['degerlendir', false]
        } else if (needStrong.length) [bolum, checked] = ['ihtiyac', true]
        else if (needAll.length || actM.length) [bolum, checked] = ['degerlendir', false]
        break
      case 'ozel':
        if (needStrong.length || secM.length || (needAll.length && actM.length)) [bolum, checked] = ['ozel', false]
        break
      default:
        break
    }
    if (!bolum) return null
    const missingApps = (m.gereken_uygulamalar || []).filter((a) => !closure.has(a))
    if (missingApps.length) return { skip: `İlgili uygulama seçilmedi: ${missingApps.map((a) => appLabel(D, a)).join(', ')}`, reasons }
    if (m.enterprise && isCE) return { skip: 'Odoo Enterprise gerektirir', reasons }
    return { bolum, reasons, checked }
  }

  for (const k of Object.keys(bolumler)) {
    bolumler[k].sort((a, b) => b.reasons.length - a.reasons.length || (a.m.repo === b.m.repo ? 0 : a.m.repo === 'eska' ? -1 : 1) || trCompare(a.m.name, b.m.name))
  }

  // 4) Bağımlılıklar, eksikler, çakışmalar
  const selected = Object.values(bolumler).flat().filter((x) => x.checked).map((x) => x.m)
  const selectedIds = new Set(selected.map((m) => m.id))
  const deps = new Map()
  const coreExtra = new Map()
  const missing = []
  const visit = (m, root, depth = 0) => {
    if (depth > 30) return
    for (const d of m.bagimliliklar || []) {
      if (d.kind === 'core' || d.kind === 'enterprise') {
        if (!closure.has(d.name)) {
          if (!coreExtra.has(d.name)) coreExtra.set(d.name, { ee: d.kind === 'enterprise', for: new Set() })
          coreExtra.get(d.name).for.add(root.name)
        }
        continue
      }
      const dm = d.kind === 'missing' ? null : D.resolve(d.name, m.repo)
      if (!dm || dm.kind !== 'module') {
        missing.push({ name: d.name, for: m.name })
        continue
      }
      if (selectedIds.has(dm.id)) continue
      const known = deps.has(dm.id)
      if (!known) deps.set(dm.id, { m: dm, for: new Set() })
      deps.get(dm.id).for.add(root.name)
      if (!known) visit(dm, root, depth + 1)
    }
  }
  for (const m of selected) visit(m, m)
  const depList = [...deps.values()].sort((a, b) => trCompare(a.m.name, b.m.name))
  const allMods = [...selected, ...depList.map((x) => x.m)]

  const uyarilar = []
  const installed = new Set([...closure, ...coreExtra.keys(), ...allMods.map((m) => m.name)])
  const pairs = new Set()
  for (const m of allMods) {
    for (const c of m.cakisanlar || []) {
      if (c === m.name || !installed.has(c)) continue
      const key = [m.name, c].sort().join('|')
      if (pairs.has(key)) continue
      pairs.add(key)
      uyarilar.push({ tip: 'cakisma', baslik: 'Çakışma', mesaj: `${m.name} ve ${c} birlikte seçili. Bu iki modül çakışabilir; yalnızca birini kurun.`, moduller: [m.name, c] })
    }
    if (m.iki_depoda && selectedIds.has(m.id)) {
      uyarilar.push({ tip: 'iki_depo', baslik: 'Aynı ad iki depoda', mesaj: `${m.name} hem ESKA hem External deposunda var. Odoo, addons_path sırasında önce bulduğunu kurar; hangisini istediğinizi kontrol edin.`, moduller: [m.name] })
    }
  }
  const missSeen = new Set()
  for (const x of missing) {
    const key = `${x.name}|${x.for}`
    if (missSeen.has(key)) continue
    missSeen.add(key)
    uyarilar.push({ tip: 'eksik', baslik: 'Eksik bağımlılık', mesaj: `${x.for} modülü ${x.name} modülüne ihtiyaç duyuyor, ancak bu modül depolarımızda yok. Kurulum hata verir; önce ${x.name} temin edilmeli.`, moduller: [x.for, x.name] })
  }
  for (const [name, info] of coreExtra) {
    if (info.ee && isCE) {
      uyarilar.push({ tip: 'enterprise', baslik: 'Enterprise bağımlılığı', mesaj: `${[...info.for].join(', ')} modülü Enterprise uygulaması ${name} gerektiriyor; Community kurulumda kurulamaz.`, moduller: [...info.for, name] })
    }
  }

  const coreEk = [...coreExtra.entries()].map(([name, info]) => ({ name, ad: appLabel(D, name), ee: info.ee, for: [...info.for] }))
  const ordered = topoSort(D, allMods)
  const appsOk = selectedApps.filter((a) => !(isCE && isEnterpriseName(D, a)))
  const kurulum = [...new Set([...appsOk, ...l10nSelected, ...ordered.map((m) => m.name)])]

  return {
    profil: p,
    needs,
    uygulamalar,
    l10n,
    closure,
    bolumler,
    bagimliliklar: depList,
    coreEk,
    uyarilar,
    atlananlar: atlananlar.sort((a, b) => trCompare(a.m.name, b.m.name)),
    kurulum,
    sayilar: {
      uygulama: appsOk.length,
      l10n: l10nSelected.length,
      modul: selected.length,
      bagimlilik: depList.length,
      toplam: kurulum.length,
    },
  }
}

// Asistan için kısa özet
export function recommendSummary(D, profile) {
  const r = recommend(D, profile)
  const row = (x) => `${x.m.repo}:${x.m.name} — ${x.m.ad_tr} [${x.reasons.slice(0, 2).join('; ')}]`
  const sec = Object.fromEntries(
    BOLUMLER.map((b) => [b.key, r.bolumler[b.key].map((x) => ({ secili: x.checked, satir: row(x) }))]).filter(([, v]) => v.length),
  )
  return {
    uygulamalar: r.uygulamalar.map((a) => `${a.name} (${a.ad})${a.unavailable ? ' — Community’de yok' : ''}${a.checked ? '' : ' — seçili değil'}: ${a.reasons.join('; ')}`),
    yerellestirme: r.l10n.map((x) => `${x.name}${x.checked ? '' : ' (seçili değil)'}: ${x.reasons.join('; ')}`),
    bolumler: sec,
    bagimliliklar: r.bagimliliklar.map((x) => `${x.m.name} (← ${[...x.for].join(', ')})`),
    uyarilar: r.uyarilar.map((u) => `${u.baslik}: ${u.mesaj}`),
    sayilar: r.sayilar,
  }
}
