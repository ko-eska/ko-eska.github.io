// ESKA Modül Rehberi — katalog içi arama (tarayıcıda, BM25 benzeri puanlama)
// Türkçe ekler için önek eşleşmesi: "görselle" → "görsel", "satırda" → "satır".
import { fold } from './util.js'

// Eş anlamlı / ilişkili kelime grupları (katlanmış yazımla). Aramada düşük ağırlıkla genişletilir.
const SYN_GROUPS = [
  ['gorsel', 'resim', 'fotograf', 'foto', 'image', 'picture'],
  ['teklif', 'quotation', 'proforma'],
  ['siparis', 'order'],
  ['satis', 'sale', 'sales'],
  ['fatura', 'invoice', 'faturalama', 'invoicing'],
  ['irsaliye', 'despatch', 'sevk', 'sevkiyat', 'delivery', 'picking', 'teslimat'],
  ['doviz', 'kur', 'currency', 'exchange', 'dovizli'],
  ['stok', 'envanter', 'inventory', 'stock'],
  ['depo', 'warehouse', 'ambar', 'lokasyon', 'location'],
  ['izin', 'leave', 'holiday', 'tatil'],
  ['masraf', 'expense', 'harcama', 'harcirah'],
  ['onay', 'approval', 'tier', 'validation', 'onaylama'],
  ['kargo', 'shipping', 'carrier', 'gonderi', 'kurye'],
  ['cek', 'check', 'cheque'],
  ['senet', 'promissory'],
  ['satinalma', 'purchase', 'tedarik', 'satin'],
  ['uretim', 'mrp', 'manufacturing', 'imalat', 'production'],
  ['recete', 'bom', 'bilesen'],
  ['marka', 'brand'],
  ['varyant', 'variant', 'beden', 'renk'],
  ['lot', 'seri', 'serial', 'parti'],
  ['barkod', 'barcode'],
  ['personel', 'calisan', 'employee', 'isci'],
  ['bordro', 'payroll', 'maas', 'ucret'],
  ['avans', 'advance'],
  ['cari', 'partner', 'contact', 'kontak'],
  ['musteri', 'customer'],
  ['tedarikci', 'vendor', 'supplier'],
  ['vergi', 'tax', 'kdv', 'vat', 'stopaj'],
  ['rapor', 'report', 'cikti', 'pdf', 'dokum'],
  ['excel', 'xlsx', 'xls'],
  ['satir', 'line', 'kalem'],
  ['proje', 'project'],
  ['destek', 'helpdesk', 'ticket'],
  ['sozlesme', 'contract', 'abonelik', 'subscription', 'agreement'],
  ['banka', 'bank', 'ekstre', 'statement'],
  ['odeme', 'payment', 'tahsilat'],
  ['vade', 'maturity', 'due', 'yaslandirma'],
  ['iskonto', 'indirim', 'discount'],
  ['komisyon', 'commission', 'prim'],
  ['agirlik', 'weight'],
  ['hacim', 'volume', 'desi'],
  ['website', 'web', 'site'],
  ['eticaret', 'shop', 'magaza', 'ecommerce'],
  ['pazaryeri', 'marketplace', 'amazon', 'trendyol', 'hepsiburada', 'temu', 'entegra', 'sentos'],
  ['demirbas', 'asset', 'amortisman', 'depreciation'],
  ['analitik', 'analytic'],
  ['bakim', 'maintenance', 'ekipman', 'equipment'],
  ['zimmet', 'assignment'],
  ['kalite', 'quality'],
  ['sube', 'operating', 'unit'],
  ['sirket', 'company', 'firma'],
  ['butce', 'budget'],
  ['yazici', 'printer', 'etiket', 'label', 'zpl'],
  ['ihracat', 'export'],
  ['ithalat', 'gumruk', 'navlun', 'landed'],
  ['efatura', 'earsiv', 'gib', 'einvoice', 'ubl'],
  ['eirsaliye', 'edespatch'],
  ['edefter', 'eledger'],
  ['portal', 'portali'],
  ['yetki', 'security', 'erisim', 'access', 'kisit', 'restriction'],
  ['log', 'audit', 'denetim', 'iz'],
  ['aciklama', 'description', 'not', 'note', 'remark'],
  ['iade', 'refund', 'return'],
  ['kredi', 'loan'],
  ['teminat', 'guarantee', 'akreditif'],
]
const SYN = new Map()
for (const g of SYN_GROUPS) for (const w of g) SYN.set(w, [...(SYN.get(w) || []), ...g.filter((x) => x !== w)])

const STOP = new Set(
  ('ve veya ile icin bir bu su o da de mi mu ne nasil hangi gibi olan olarak icinde uzerinde daha cok en kadar ama fakat ' +
    'istiyor ister isteniyor istiyorum istiyoruz isterse lazim gerek gerekiyor olsun olsa yapmak yapabilir yapabilmek ' +
    'gormek gorsun gorunsun gosterilsin gostermek var yok her tum hep sey bize bizim onun onlar modul modulu modulun moduller ' +
    'odoo kurmak kurulmali kurmaliyim kurulur nedir neden kim kime the a an of to in on for with and or is are be by it this that')
    .split(' '),
)

export function tokenize(text) {
  let s = fold(text)
  s = s.replace(/\be-(fatura|arsiv|irsaliye|defter|ticaret|posta|imza|ihracat|smm|mm|tebligat)/g, 'e$1')
  s = s.replace(/\bsatin\s+alma/g, 'satinalma')
  return s.split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !STOP.has(t))
}

const FIELDS = [
  [3.0, (d) => String(d.name || '').replace(/_/g, ' ')],
  [4.0, (d) => d.ad_tr],
  [4.0, (d) => (d.anahtar_kelimeler || []).join(' . ')],
  [2.0, (d) => d.ne_ise_yarar],
  [1.2, (d) => d.kime_neden],
  [1.0, (d) => d.ornek],
  [0.8, (d) => d.nasil_kullanilir],
  [1.4, (d) => [d.manifest_ad, d.ozet, d.alan, d.grup].filter(Boolean).join(' . ')],
  [0.6, (d) => d.aciklama_en],
  [1.0, (d) => d._etiketMetni],
]

export function buildIndex(docs) {
  const postings = new Map()
  const lengths = new Array(docs.length)
  docs.forEach((d, i) => {
    const tf = new Map()
    let len = 0
    for (const [w, get] of FIELDS) {
      for (const t of tokenize(get(d) || '')) {
        tf.set(t, (tf.get(t) || 0) + w)
        len += w
      }
    }
    lengths[i] = len || 1
    for (const [t, w] of tf) {
      let p = postings.get(t)
      if (!p) postings.set(t, (p = new Map()))
      p.set(i, w)
    }
    d._fold = fold([d.name, d.ad_tr, (d.anahtar_kelimeler || []).join(' | '), d.ne_ise_yarar, d.manifest_ad].join(' | '))
  })
  const avg = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length)
  return { docs, postings, lengths, avg, vocab: [...postings.keys()], N: docs.length }
}

// Sorgu kelimesine eşleşen dizin kelimeleri: tam eşleşme veya (en az 4 harfte) önek eşleşmesi.
function matchVocab(idx, q) {
  const out = []
  for (const t of idx.vocab) {
    if (t === q) out.push([t, 1])
    else if (Math.min(t.length, q.length) >= 4 && (t.startsWith(q) || q.startsWith(t))) {
      out.push([t, 0.78 - Math.min(0.2, Math.abs(t.length - q.length) * 0.03)])
    }
  }
  return out
}

function variants(q) {
  const out = [[q, 1]]
  for (const s of SYN.get(q) || []) out.push([s, 0.55])
  for (const [key, list] of SYN) {
    if (key !== q && key.length >= 4 && q.length > key.length && q.startsWith(key)) {
      out.push([key, 0.9])
      for (const s of list) out.push([s, 0.5])
    }
  }
  return out
}

export function search(idx, query, { limit = 60, filter = null } = {}) {
  const raw = fold(query).trim()
  if (!raw) return []
  const qTokens = [...new Set(tokenize(query))]
  if (!qTokens.length) return []
  const k1 = 1.2
  const b = 0.55
  const scores = new Map()
  const hits = new Map()
  qTokens.forEach((q, qi) => {
    const best = new Map() // dizin kelimesi -> en iyi ağırlık
    for (const [v, vw] of variants(q)) {
      for (const [t, mw] of matchVocab(idx, v)) {
        const w = vw * mw
        if ((best.get(t) || 0) < w) best.set(t, w)
      }
    }
    const perDoc = new Map()
    for (const [t, w] of best) {
      const p = idx.postings.get(t)
      const idf = Math.log(1 + (idx.N - p.size + 0.5) / (p.size + 0.5))
      for (const [di, tf] of p) {
        if (filter && !filter(idx.docs[di])) continue
        const norm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * idx.lengths[di]) / idx.avg))
        const s = idf * norm * w
        if ((perDoc.get(di) || 0) < s) perDoc.set(di, s)
      }
    }
    for (const [di, s] of perDoc) {
      scores.set(di, (scores.get(di) || 0) + s)
      let h = hits.get(di)
      if (!h) hits.set(di, (h = new Set()))
      h.add(qi)
    }
  })
  const underscored = raw.replace(/\s+/g, '_')
  const res = []
  for (const [di, s] of scores) {
    const d = idx.docs[di]
    const cover = hits.get(di).size / qTokens.length
    let score = s * (0.3 + 0.7 * cover * cover)
    if (raw.length >= 4 && d._fold.includes(raw)) score *= 1.5
    if (d.name === underscored) score += 100
    else if (underscored.length >= 5 && d.name.includes(underscored)) score *= 1.5
    res.push({ d, score, cover })
  }
  res.sort((a, b2) => b2.score - a.score)
  return res.slice(0, limit)
}
