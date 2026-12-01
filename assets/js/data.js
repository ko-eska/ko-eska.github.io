// ESKA Modül Rehberi — çözülen katalog verisinden çalışma yapıları
import { buildIndex } from './search.js'
import { trCompare } from './util.js'

export const SEVIYE_SIRA = { temel: 0, onerilen: 1, ihtiyaca_gore: 2, ozel: 3, teknik: 4, gecici: 5 }
export const KAYNAK_ADI = { eska: 'ESKA', external: 'External', odoo: 'Odoo standart' }

export function prepare(raw) {
  const tx = raw.taxonomy
  const byKey = (arr) => new Map((arr || []).map((x) => [x.key, x]))
  const T = {
    faaliyet: byKey(tx.faaliyetler),
    sektor: byKey(tx.sektorler),
    sektorGrup: byKey(tx.sektor_gruplari),
    ihtiyac: byKey(tx.ihtiyaclar),
    ihtiyacGrup: byKey(tx.ihtiyac_gruplari),
    seviye: byKey(tx.seviyeler),
    kullanim: byKey(tx.kullanim_tipleri),
  }
  const lbl = (map, key) => map.get(key)?.ad || key
  const etiketMetni = (x) =>
    [
      ...(x.ihtiyaclar || []).map((k) => lbl(T.ihtiyac, k)),
      ...(x.faaliyetler || []).map((k) => lbl(T.faaliyet, k)),
      ...(x.sektorler || []).map((k) => lbl(T.sektor, k)),
    ].join(' . ')

  const modules = raw.modules.map((m) => ({ ...m, kind: 'module', _etiketMetni: etiketMetni(m) }))

  const apps = (raw.apps || []).map((a) => ({
    ...a,
    id: `odoo:${a.technical_name}`,
    name: a.technical_name,
    repo: 'odoo',
    kind: 'app',
    kaynak: a.edition === 'enterprise' ? 'Odoo Enterprise' : 'Odoo Community',
    alan: a.grup,
    kullanim_tipi: 'Ana modül',
    ulkeler: [],
    enterprise: a.edition === 'enterprise',
    uyari: a.notlar || '',
    gereken_uygulamalar: [],
    _etiketMetni: etiketMetni(a),
  }))

  const items = [...modules, ...apps]
  const byId = new Map(items.map((x) => [x.id, x]))
  const byName = new Map()
  for (const x of items) {
    if (!byName.has(x.name)) byName.set(x.name, [])
    byName.get(x.name).push(x)
  }

  // Bir teknik adı katalog kaydına çevirir (aynı ad iki depodaysa tercih edilen depo önce).
  function resolve(name, preferRepo) {
    const list = byName.get(name)
    if (!list?.length) return null
    return list.find((x) => x.repo === preferRepo) || list.find((x) => x.repo !== 'odoo') || list[0]
  }

  const odoo = raw.odoo || { deps: {}, ed: {}, ad: {} }
  const alanlar = tx.alanlar.slice().sort(trCompare)
  const countryNames = raw.l10n?.ulkeler || {}

  const D = {
    raw,
    meta: raw.meta || {},
    tx,
    T,
    lbl,
    modules,
    apps,
    appByName: new Map(apps.map((a) => [a.name, a])),
    items,
    byId,
    byName,
    resolve,
    odoo,
    alanlar,
    countryNames,
    l10n: raw.l10n || { moduller: [], tipler: [], notlar: {}, tr_plan: null },
    ai: raw.ai || {},
    ogrenilen: Array.isArray(raw.ogrenilen) ? raw.ogrenilen : [],
    index: buildIndex(items),
  }
  return D
}

// Odoo çekirdek bağımlılık kapanışı (seçilen uygulamaların kuracağı tüm standart modüller)
export function odooClosure(D, names) {
  const out = new Set()
  const stack = [...names]
  while (stack.length) {
    const n = stack.pop()
    if (out.has(n)) continue
    out.add(n)
    for (const d of D.odoo.deps[n] || []) stack.push(d)
  }
  // Odoo'nun kendiliğinden kurduğu köprü modüller (auto_install): tüm bağımlılıkları kuruluysa eklenir.
  let changed = true
  while (changed) {
    changed = false
    for (const n of D.odoo.auto || []) {
      if (out.has(n)) continue
      const deps = D.odoo.deps[n] || []
      if (deps.length && deps.every((d) => out.has(d))) {
        out.add(n)
        changed = true
      }
    }
  }
  return out
}

export function countryLabel(D, code) {
  return D.countryNames[code] || code?.toUpperCase() || ''
}
