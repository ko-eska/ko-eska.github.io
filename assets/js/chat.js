// ESKA Modül Rehberi — Yapay zeka asistanı (Claude, tarayıcıdan) ve asistan ayarları
//
// Akış: Anthropic TypeScript SDK'nın tool runner'ı tarayıcıda çalışır.
//   - search_catalog / get_module / recommend_installation: tarayıcıdaki şifresi çözülmüş katalog üzerinde çalışır
//   - web_search: Anthropic sunucu aracı; yalnızca depolarımızda karşılık yoksa kullanılır
// Hesap/anahtar değişimi: Ayarlar sayfası (tarayıcıya özel) veya config/site.config.json → build_site.py (herkes için).
import { $, $$, esc, store, loadVendor, toast, fmtInt, debounce, download } from './util.js'
import { search, tokenize } from './search.js'
import { ctx } from './ui.js'
import { recommendSummary } from './engine.js'

const SETTINGS_KEY = 'eska-rehber:ai-ayar'
const MODELS = [
  ['claude-haiku-5-5', 'Claude Haiku 5.5 (en ucuz, varsayılan)'],
  ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (daha akıllı, ~20 kat pahalı)'],
  ['claude-opus-5-5', 'Claude Opus 5.5'],
  ['claude-opus-5', 'Claude Opus 5'],
]
const EFFORTS = [
  ['low', 'Düşük'],
  ['medium', 'Orta'],
  ['high', 'Yüksek'],
  ['xhigh', 'Çok yüksek'],
  ['max', 'En yüksek'],
]
// $ / milyon token: giriş, çıkış, önbellek okuma (yaklaşık maliyet gösterimi için)
const PRICES = {
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-opus-5': [5, 25, 0.5],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-fable-5-2': [8, 40, 0.2],
}
const DEFAULTS = { model: 'claude-haiku-5-5', effort: 'low', max_tokens: 16000, web_search: true, web_search_max: 2, base_url: '', api_key: '', fallbacks: true }

export function aiConfig() {
  const base = { ...DEFAULTS, ...(ctx.D.ai || {}) }
  const local = store.get(SETTINGS_KEY, {}) || {}
  const cfg = { ...base }
  for (const [k, v] of Object.entries(local)) if (v !== '' && v != null) cfg[k] = v
  cfg.keySource = local.api_key ? 'tarayici' : base.api_key ? 'paket' : 'yok'
  return cfg
}
const canEdit = () => ctx.user?.r === 'admin' || !ctx.D.ai?.api_key

// ---------------------------------------------------------------- sistem istemi (sabit → önbelleğe alınır)
let SYSTEM_TEXT = null
function systemPrompt() {
  if (SYSTEM_TEXT) return SYSTEM_TEXT
  const D = ctx.D
  const kaynak = (m) => (m.repo === 'eska' ? 'ESKA' : m.kaynak || 'External')
  const idx = D.modules.map((m) => `${kaynak(m)} | ${m.name} | ${m.ad_tr} | ${m.alan} | ${m.seviye}${m.enterprise ? ' | EE' : ''}${m.ulkeler?.length ? ` | ${m.ulkeler.join(',')}` : ''}`).join('\n')
  SYSTEM_TEXT = `Sen ESKA'nın Odoo 18 modül danışmanısın. ESKA, Türkiye'de Odoo kurulumu yapan bir iş ortağıdır. Seninle konuşanlar çoğunlukla yazılımcı olmayan müşteri destek uzmanları ve kurulum danışmanlarıdır; müşterinin isteğini kendi kelimeleriyle aktarırlar.

BİLGİ KAYNAKLARIN (öncelik sırasıyla)
1. ESKA deposu (eska_addons): ESKA'nın kendi geliştirdiği modüller.
2. External deposu (external_addons): OCA ve diğer geliştiricilerin, ESKA'nın pakete aldığı modülleri.
3. İnternet (web_search): YALNIZCA bu iki depoda ihtiyacı karşılayan bir şey yoksa.
Odoo'nun standart uygulamalarını (Satış, Stok, Muhasebe, Enterprise uygulamaları vb.) arama ve önerme; cevapların yalnızca ESKA ve External modüllerine dayanır. Önerdiğin modül bir Odoo uygulamasına bağlıysa bunu yalnızca "gerektirdiği uygulama" notu olarak belirt.

ÇALIŞMA KURALLARI
- Bir ihtiyaç, özellik, sorun veya modül sorulduğunda cevap vermeden önce search_catalog aracını çağır. İlk arama zayıfsa farklı kelimelerle (eş anlamlılar, İngilizce terimler) tekrar ara. Önereceğin modülün ayrıntısını get_module ile doğrula.
- Yalnızca katalogda gerçekten bulunan modülleri öner. Modülün yapmadığı bir şeyi iddia etme; katalog metninde olmayan bir özelliği uydurma. Emin değilsen bunu söyle.
- Teknik adları her zaman ters tırnak içinde, tam yaz: \`sale_order_report_product_image\`.
- Her öneride kısaca: teknik ad, kaynak (ESKA / External-OCA), ne işe yaradığı, bu ihtiyaca neden uyduğu, nasıl kullanılacağı ve varsa uyarı (Enterprise gereksinimi, bağımlılık, çakışma, Türkiye'ye özel olması).
- Depolarımızda uygun modül yoksa bunu açıkça yaz ("Depolarımızda bu ihtiyacı karşılayan modül yok.") ve ancak ondan sonra web_search ile Odoo 18 için çözüm araştır. İnternetten gelen her öneriyi "🌐 Depolarımızda yok, internetten bulundu" başlığı altında ayrı yaz, kaynağını bağlantıyla ver ve kurulmadan önce ESKA teknik ekibinin incelemesi gerektiğini belirt. İnternetten bulduğun bir modülü asla depolarımızdaymış gibi sunma.
- Yeni müşteri kurulumu sorulduğunda (ülke, sektör, faaliyet anlatılırsa) recommend_installation aracını kullan; sonucu öz bir kurulum listesi olarak özetle ve ayrıntılı liste için sitedeki "Kurulum sihirbazı" sayfasını öner.
- Soru belirsizse en olası yorumla cevap ver, sonra tek cümlelik bir netleştirme sorusu sor.

YANIT BİÇİMİ
- Türkçe, sade ve kısa yaz; önce doğrudan öneri, sonra gerekiyorsa alternatifler. Teknik jargondan kaçın, gerekiyorsa açıkla.
- Uzun girişler, tekrar eden özetler ve gereksiz başlıklar kullanma. Liste gerekiyorsa kısa madde işaretleri kullan.

SINIFLANDIRMA ANAHTARLARI (recommend_installation için)
Faaliyetler: ${D.tx.faaliyetler.map((f) => `${f.key} = ${f.ad}`).join('; ')}
Sektörler: ${D.tx.sektorler.map((s) => `${s.key} = ${s.ad}`).join('; ')}
İhtiyaçlar: ${D.tx.ihtiyaclar.map((n) => `${n.key} = ${n.ad}`).join('; ')}

KATALOG DİZİNİ (kaynak | teknik ad | Türkçe ad | alan | kurulum seviyesi | EE = Enterprise gerekir | ülke). Ayrıntı için araçları kullan.
${idx}`
  return SYSTEM_TEXT
}

// ---------------------------------------------------------------- katalog araçları (tarayıcıda çalışır)
function kaynakAdi(it) {
  if (it.repo === 'odoo') return it.edition === 'enterprise' ? 'Odoo Enterprise (standart)' : 'Odoo Community (standart)'
  return it.repo === 'eska' ? 'ESKA deposu' : `External deposu (${it.kaynak || 'OCA'})`
}
function compact(it) {
  return {
    teknik_ad: it.name,
    kaynak: kaynakAdi(it),
    ad: it.ad_tr,
    alan: it.alan,
    seviye: it.seviye,
    ne_ise_yarar: it.ne_ise_yarar,
    kime_neden: it.kime_neden,
    enterprise_gerekir: Boolean(it.enterprise),
    ulkeler: it.ulkeler || [],
    uyari: it.uyari || '',
  }
}
function full(it) {
  const D = ctx.D
  return {
    ...compact(it),
    ornek: it.ornek || '',
    nasil_kullanilir: it.nasil_kullanilir || '',
    temel_kosul: it.temel_kosul || '',
    ihtiyaclar: (it.ihtiyaclar || []).map((k) => D.lbl(D.T.ihtiyac, k)),
    faaliyetler: (it.faaliyetler || []).map((k) => D.lbl(D.T.faaliyet, k)),
    sektorler: (it.sektorler || []).map((k) => D.lbl(D.T.sektor, k)),
    bagimliliklar: (it.bagimliliklar || []).map((d) => `${d.name} (${d.kind})`),
    kullananlar: (it.kullananlar || []).map((id) => id.split(':')[1]),
    cakisanlar: it.cakisanlar || [],
    ilgili: it.ilgili || [],
    ce_alternatifi: it.ce_alternatifi || [],
    surum: it.surum || '',
    yazar: it.yazar || '',
    orijinal_aciklama: (it.aciklama_en || '').slice(0, 1500),
  }
}
function need(cond, msg) {
  if (!cond) throw new Error(`Geçersiz araç girdisi: ${msg}`)
}

function makeTools(V, cfg, ui) {
  const D = ctx.D
  const eager = !cfg.base_url
  const keys = (arr) => arr.map((x) => x.key)
  return [
    V.betaTool({
      name: 'search_catalog',
      description:
        'ESKA ve External depolarımızdaki Odoo 18 modüllerini katalogda arar (Odoo standart uygulamaları kapsam dışıdır). Kullanıcı bir ihtiyaç, özellik, sorun, sektör veya modül adı söylediğinde cevap vermeden ÖNCE bu aracı çağır; zayıf sonuçta farklı kelimelerle (Türkçe ve İngilizce) tekrar ara. Sonuçlar ilgiye göre sıralıdır.',
      inputSchema: {
        type: 'object',
        properties: {
          sorgu: { type: 'string', description: 'Aranacak ifade, ör. "teklif satırında ürün görseli" veya teknik ad.' },
          kaynak: { type: 'string', enum: ['hepsi', 'eska', 'external'], description: 'Kaynak süzgeci; varsayılan hepsi (ESKA + External).' },
          adet: { type: 'integer', minimum: 1, maximum: 20, description: 'Sonuç sayısı; varsayılan 8.' },
        },
        required: ['sorgu'],
        additionalProperties: false,
      },
      eager_input_streaming: eager,
      run: async (input) => {
        need(input && typeof input.sorgu === 'string' && input.sorgu.trim(), 'sorgu metni gerekli')
        const kaynak = ['eska', 'external'].includes(input.kaynak) ? input.kaynak : 'hepsi'
        const adet = Number.isInteger(input.adet) ? Math.min(20, Math.max(1, input.adet)) : 8
        ui.status(`Katalogda aranıyor: “${input.sorgu.trim()}”`)
        const res = search(D.index, input.sorgu, { limit: adet, filter: (d) => d.repo !== 'odoo' && (kaynak === 'hepsi' || d.repo === kaynak) })
        if (!res.length) return JSON.stringify({ sonuc: [], not: 'Katalogda eşleşme yok. Başka kelimelerle tekrar dene; yine yoksa depolarımızda olmadığını söyle.' })
        return JSON.stringify({ sonuc: res.map((r) => ({ ...compact(r.d), eslesme: Math.round(r.cover * 100) / 100 })) })
      },
    }),
    V.betaTool({
      name: 'get_module',
      description: 'ESKA veya External deposundaki bir modülün katalogdaki tüm ayrıntısını getirir (ne işe yarar, kime/neden, örnek, nasıl kullanılır, bağımlılıklar, çakışmalar, uyarılar). Önermeden önce ayrıntıyı doğrulamak için kullan.',
      inputSchema: {
        type: 'object',
        properties: {
          teknik_ad: { type: 'string', description: 'Modülün teknik adı, ör. sale_order_report_product_image' },
          kaynak: { type: 'string', enum: ['eska', 'external'], description: 'Aynı ad iki depoda varsa hangisi.' },
        },
        required: ['teknik_ad'],
        additionalProperties: false,
      },
      eager_input_streaming: eager,
      run: async (input) => {
        need(input && typeof input.teknik_ad === 'string' && input.teknik_ad.trim(), 'teknik_ad gerekli')
        const name = input.teknik_ad.trim()
        ui.status(`Modül ayrıntısı okunuyor: ${name}`)
        const list = (D.byName.get(name) || []).filter((x) => x.repo !== 'odoo')
        if (!list.length) return JSON.stringify({ bulunamadi: name, not: 'Bu teknik ad ESKA ve External depolarında yok; depolarımızda olmadığını belirt.' })
        const pick = input.kaynak ? list.filter((x) => x.repo === input.kaynak) : list
        return JSON.stringify({ kayitlar: (pick.length ? pick : list).map(full), iki_depoda: list.length > 1 })
      },
    }),
    V.betaTool({
      name: 'recommend_installation',
      description: 'Yeni bir müşteri kurulumu için ESKA ve External modül öneri listesini hesaplar (sitedeki Kurulum sihirbazının motoru). Kullanıcı bir firmanın ülkesini, sektörünü veya faaliyetlerini anlatıp ne kurulması gerektiğini sorduğunda çağır.',
      inputSchema: {
        type: 'object',
        properties: {
          ulke: { type: 'string', description: 'ISO-2 küçük harf ülke kodu; varsayılan "tr".' },
          surum: { type: 'string', enum: ['enterprise', 'community'], description: 'Odoo sürümü; varsayılan enterprise.' },
          faaliyetler: { type: 'array', items: { type: 'string', enum: keys(D.tx.faaliyetler) } },
          sektorler: { type: 'array', items: { type: 'string', enum: keys(D.tx.sektorler) } },
          ihtiyaclar: { type: 'array', items: { type: 'string', enum: keys(D.tx.ihtiyaclar) }, description: 'Müşterinin özellikle istediği ihtiyaçlar.' },
        },
        required: ['faaliyetler'],
        additionalProperties: false,
      },
      eager_input_streaming: eager,
      run: async (input) => {
        need(input && Array.isArray(input.faaliyetler), 'faaliyetler listesi gerekli')
        const ok = (arr, map) => (Array.isArray(arr) ? arr.filter((k) => map.has(k)) : [])
        const profile = {
          ulke: typeof input.ulke === 'string' && /^[a-z]{2}$/.test(input.ulke) ? input.ulke : 'tr',
          surum: input.surum === 'community' ? 'community' : 'enterprise',
          faaliyetler: ok(input.faaliyetler, D.T.faaliyet),
          sektorler: ok(input.sektorler, D.T.sektor),
          ihtiyacEkle: ok(input.ihtiyaclar, D.T.ihtiyac),
        }
        ui.status('Kurulum önerisi hesaplanıyor')
        const s = recommendSummary(D, profile)
        for (const k of Object.keys(s.bolumler)) s.bolumler[k] = s.bolumler[k].slice(0, 40)
        // Yalnızca ESKA ve External modülleri: Odoo uygulamaları ve standart yerelleştirme modülleri çıkarılır
        delete s.uygulamalar
        delete s.yerellestirme
        s.bagimliliklar = s.bagimliliklar.slice(0, 60)
        return JSON.stringify(s)
      },
    }),
  ]
}

// ---------------------------------------------------------------- cevap hafızası
// Her başarılı ilk soru-cevap bu tarayıcıda saklanır. Aynı veya çok benzer soru tekrar gelince
// API'ye gidilmez, kayıtlı cevap gösterilir (ücretsiz). Ekip ortak hafızası: Ayarlar → Dışa aktar →
// catalog/ogrenilen/ klasörüne koyup siteyi yeniden derleyin; o cevaplar herkese ücretsiz gelir.
const MEMORY_KEY = 'eska-rehber:cevap-hafizasi'
const MEMORY_MAX = 300
const MEMORY_DAYS = 90
const MATCH = 0.75

// Soruların çoğunda geçen ve anlamı değiştirmeyen kelimeler (karşılaştırmada yok sayılır)
const GENEL = /^(modul|kurul|kurma|kurac|kurab|muste|firma|sirke|gerek|istiy|lazim|olmal|yapil|kullan|sistem)/
const sig = (text) => [...new Set(tokenize(text).filter((t) => !GENEL.test(t)))]
// Türkçe ekler için kaba kök eşleşmesi: ilk 4–5 harf aynıysa aynı kelime ("ürün" ≈ "ürünleri", "satır" ≠ "satış")
function sameWord(x, y) {
  const n = Math.min(x.length, y.length, 5)
  return n >= 4 ? x.slice(0, n) === y.slice(0, n) : x === y
}
function similarity(a, b) {
  const used = new Set()
  let common = 0
  for (const x of a) {
    const i = b.findIndex((y, j) => !used.has(j) && sameWord(x, y))
    if (i >= 0) {
      used.add(i)
      common++
    }
  }
  return common / (a.length + b.length - common || 1)
}
function localMemory() {
  const arr = store.get(MEMORY_KEY, [])
  const limit = Date.now() - MEMORY_DAYS * 86400000
  return Array.isArray(arr) ? arr.filter((e) => e && typeof e.soru === 'string' && typeof e.cevap === 'string' && (e.t || 0) > limit) : []
}
function findAnswer(question) {
  const q = sig(question)
  if (!q.length) return null
  let best = null
  let score = 0
  const pool = [...localMemory().map((e) => ({ ...e, ortak: false })), ...(ctx.D.ogrenilen || []).map((e) => ({ ...e, ortak: true }))]
  for (const e of pool) {
    const sc = similarity(q, sig(e.soru))
    if (sc > score || (sc === score && best?.ortak && !e.ortak)) {
      best = e
      score = sc
    }
  }
  return score >= MATCH ? best : null
}
function remember(soru, cevap, kaynaklar) {
  const q = sig(soru)
  if (!q.length) return
  const rest = localMemory().filter((e) => similarity(q, sig(e.soru)) < MATCH)
  const list = [{ soru, cevap, kaynaklar: kaynaklar || [], t: Date.now() }, ...rest].slice(0, MEMORY_MAX)
  if (!store.set(MEMORY_KEY, list)) store.set(MEMORY_KEY, list.slice(0, 50))
}

// ---------------------------------------------------------------- sohbet sayfası
function chatKey() {
  return `eska-rehber:sohbet:${ctx.user?.e || 'anonim'}`
}

const SUGGESTIONS = [
  'Müşteri teklif ve sipariş satırlarında ürünleri görseliyle görmek istiyor.',
  'Jant fabrikasına Odoo kuracağız; hangi modüller gerekli?',
  'Dövizli satış yapan bir firmada kur farkı faturası nasıl kesilir?',
  'e-İrsaliye için hangi modülleri kurmalıyım?',
  'Satın alma siparişleri tutara göre onaydan geçsin istiyorlar.',
  'Müşteri Trendyol siparişlerini Odoo’ya aktarmak istiyor.',
]

export function renderChat(root, navigate, params = {}) {
  const D = ctx.D
  const saved = store.get(chatKey(), null) || { history: [], view: [] }
  let history = Array.isArray(saved.history) ? saved.history : []
  let view = Array.isArray(saved.view) ? saved.view : []
  let busy = false
  let abort = null

  root.innerHTML = `
  <div class="chat">
    <header class="page-head chat__head">
      <h1 class="page-head__title">Asistan</h1>
      <div class="chat__tools">
        <span class="chat__model" id="chat-model"></span>
        <button type="button" class="btn btn--ghost" data-act="new">Yeni sohbet</button>
      </div>
    </header>
    <div class="chat__log" id="chat-log" aria-live="polite"></div>
    <form class="composer" id="composer">
      <label class="sr-only" for="chat-input">Mesajınız</label>
      <textarea id="chat-input" rows="2" placeholder="ör. Müşteri teklif satırlarında ürün görselini görmek istiyor" autocomplete="off"></textarea>
      <div class="composer__bar">
        <button type="button" class="btn btn--ghost" data-act="stop" hidden>Durdur</button>
        <button type="submit" class="btn btn--primary" id="send">Gönder</button>
      </div>
    </form>
  </div>`

  const log = $('#chat-log', root)
  const input = $('#chat-input', root)
  const cfg0 = aiConfig()
  $('#chat-model', root).textContent = `${(MODELS.find((m) => m[0] === cfg0.model)?.[1] || cfg0.model).replace(/ \(.*\)$/, '')}, düşünme: ${EFFORTS.find((e) => e[0] === cfg0.effort)?.[1] || cfg0.effort}`

  function persist() {
    if (store.set(chatKey(), { history, view })) return
    // Depolama sınırı aşıldı: geçmiş ve görünüm birlikte sıfırlanır (model bağlamıyla ekran tutarlı kalsın)
    store.set(chatKey(), { history: [], view: [] })
    toast('Sohbet tarayıcı depolama sınırını aştı; sayfa yeniden açıldığında yeni sohbet başlar.', 'warn')
  }

  async function md(text) {
    const V = await loadVendor()
    // Model çıktısı (ve içine taşınmış web içeriği) sitenin data-* eylemlerini veya id'lerini taklit edemesin
    return V.DOMPurify.sanitize(V.marked.parse(text || '', { gfm: true, breaks: true }), { ADD_ATTR: ['target'], ALLOW_DATA_ATTR: false, FORBID_ATTR: ['id', 'name', 'style'] })
  }

  function linkifyModules(el) {
    for (const code of $$('code', el)) {
      const name = code.textContent.trim()
      const it = D.resolve(name)
      if (!it) continue
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'linklike linklike--tn'
      btn.dataset.open = it.id
      btn.title = `${it.ad_tr || name} ayrıntısı`
      code.replaceWith(btn)
      btn.append(code)
      code.classList.add('tn')
    }
    for (const a of $$('a[href]', el)) {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
  }

  function costOf(u, model) {
    const [pi, po, pc] = PRICES[model] || PRICES['claude-haiku-5-5']
    const cw = (u.cache_creation_input_tokens || 0) * pi * 1.25
    return ((u.input_tokens || 0) * pi + (u.output_tokens || 0) * po + (u.cache_read_input_tokens || 0) * pc + cw) / 1e6
  }

  async function renderTurn(t, el) {
    el.className = `msg msg--${t.role}${t.error ? ' msg--error' : ''}`
    if (t.role === 'user') {
      el.innerHTML = `<div class="msg__body"><p>${esc(t.text).replace(/\n/g, '<br>')}</p></div>`
      return
    }
    const chips = (t.chips || []).map((c) => `<li>${esc(c)}</li>`).join('')
    const sources = (t.sources || []).filter((s) => /^https?:\/\//i.test(s.url || '')).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title || s.url)}</a></li>`).join('')
    const usage = t.usage && ctx.user?.r === 'admin'
      ? `<p class="msg__usage">${fmtInt(t.usage.input_tokens + (t.usage.cache_read_input_tokens || 0) + (t.usage.cache_creation_input_tokens || 0))} giriş (${fmtInt(t.usage.cache_read_input_tokens || 0)} önbellekten) / ${fmtInt(t.usage.output_tokens)} çıkış token, yaklaşık ${costOf(t.usage, t.model).toLocaleString('tr-TR', { style: 'currency', currency: 'USD', maximumFractionDigits: 3 })}</p>`
      : ''
    el.innerHTML = `
      ${chips ? `<ul class="msg__steps">${chips}</ul>` : ''}
      <div class="msg__body">${t.text ? await md(t.text) : t.pending ? '<p class="muted">Düşünüyor…</p>' : ''}</div>
      ${sources ? `<div class="msg__sources"><h3>İnternet kaynakları</h3><ul>${sources}</ul></div>` : ''}
      ${t.note ? `<p class="msg__note">${esc(t.note)}</p>` : ''}
      ${t.cached ? `<p class="msg__cached"><button type="button" class="iconbtn" data-act="refresh" data-q="${esc(t.soru)}" title="API'ye sorup hafızadaki cevabı günceller">Yeniden sor</button></p>` : ''}
      ${usage}`
    linkifyModules(el)
  }

  async function renderAll() {
    if (!view.length) {
      log.innerHTML = `<div class="chat__empty"><h2 class="sr-only">Örnek sorular</h2><div class="suggest">${SUGGESTIONS.map((s) => `<button type="button" class="example" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>${aiConfig().keySource === 'yok' ? `<p class="msg__note">Asistan için API anahtarı tanımlı değil. ${canEdit() ? '<a href="#/ayarlar">Ayarlar</a> sayfasından ekleyin.' : 'Yöneticinize başvurun.'}</p>` : ''}</div>`
      return
    }
    log.innerHTML = ''
    for (const t of view) {
      const el = document.createElement('article')
      log.append(el)
      await renderTurn(t, el)
    }
    log.scrollTop = log.scrollHeight
  }

  function setBusy(b) {
    busy = b
    $('#send', root).disabled = b
    $('[data-act="stop"]', root).hidden = !b
    input.disabled = b
  }

  function friendlyError(V, err) {
    const A = V.Anthropic
    if (err?.name === 'AbortError' || err instanceof A.APIUserAbortError) return 'Yanıt durduruldu.'
    if (err instanceof A.AuthenticationError) return 'API anahtarı geçersiz veya süresi dolmuş (401). Ayarlar sayfasından anahtarı kontrol edin.'
    if (err instanceof A.PermissionDeniedError) return 'Bu API anahtarının bu modele veya özelliğe erişim izni yok (403).'
    if (err instanceof A.NotFoundError) return 'Model bulunamadı (404). Ayarlar sayfasında model adını kontrol edin.'
    if (err instanceof A.RateLimitError) return 'Kullanım sınırına ulaşıldı (429). Biraz bekleyip tekrar deneyin.'
    if (err instanceof A.BadRequestError) return `İstek reddedildi (400): ${err.message}`
    if (err instanceof A.InternalServerError) return 'Claude servisi şu anda yanıt veremiyor. Biraz sonra tekrar deneyin.'
    if (err instanceof A.APIConnectionError) return 'Claude servisine bağlanılamadı. İnternet bağlantınızı veya proxy adresini kontrol edin.'
    if (err instanceof A.APIError) return `Claude API hatası (${err.status}): ${err.message}`
    return `Beklenmeyen hata: ${err?.message || err}`
  }

  async function showCached(text, hit) {
    const userTurn = { role: 'user', text }
    const turn = { role: 'assistant', text: hit.cevap, chips: [hit.ortak ? 'Ekip hafızasından cevap (ücretsiz)' : 'Daha önce soruldu, kayıtlı cevap (ücretsiz)'], sources: hit.kaynaklar || [], cached: true, soru: text }
    view.push(userTurn, turn)
    history = [...history, { role: 'user', content: text }, { role: 'assistant', content: hit.cevap }]
    if (log.querySelector('.chat__empty')) log.innerHTML = ''
    const uEl = document.createElement('article')
    const aEl = document.createElement('article')
    log.append(uEl, aEl)
    await renderTurn(userTurn, uEl)
    await renderTurn(turn, aEl)
    log.scrollTop = log.scrollHeight
    input.value = ''
    persist()
    input.focus()
  }

  async function send(text, { force = false } = {}) {
    text = text.trim()
    if (!text || busy) return
    // Sohbetin ilk sorusu hafızada varsa API'ye gidilmez (takip soruları önceki bağlama bağlı olduğu için hep sorulur)
    if (!force && !history.length) {
      const hit = findAnswer(text)
      if (hit) return showCached(text, hit)
    }
    const cfg = aiConfig()
    if (cfg.keySource === 'yok' && !cfg.base_url) {
      toast('API anahtarı tanımlı değil', 'warn')
      if (canEdit()) navigate('#/ayarlar')
      return
    }
    const V = await loadVendor()
    const before = history.slice()
    const userTurn = { role: 'user', text }
    const turn = { role: 'assistant', text: '', chips: [], sources: [], pending: true, model: cfg.model }
    view.push(userTurn, turn)
    if (log.querySelector('.chat__empty')) log.innerHTML = ''
    const uEl = document.createElement('article')
    const aEl = document.createElement('article')
    log.append(uEl, aEl)
    await renderTurn(userTurn, uEl)
    await renderTurn(turn, aEl)
    log.scrollTop = log.scrollHeight
    input.value = ''
    setBusy(true)

    const paint = debounce(() => {
      renderTurn(turn, aEl).then(() => {
        log.scrollTop = log.scrollHeight
      })
    }, 60)
    const ui = {
      status(s) {
        if (!turn.chips.includes(s)) turn.chips.push(s)
        paint()
      },
    }

    abort = new AbortController()
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    let finalMsg = null
    let runner = null
    try {
      const client = new V.Anthropic({
        apiKey: cfg.api_key || 'proxy',
        baseURL: cfg.base_url || undefined,
        dangerouslyAllowBrowser: true,
        maxRetries: 2,
      })
      const tools = [...makeTools(V, cfg, ui)]
      // Haiku dinamik filtreli web aramasını desteklemez; temel sürüm kullanılır
      const isHaiku = String(cfg.model).startsWith('claude-haiku')
      if (cfg.web_search) tools.push({ type: isHaiku ? 'web_search_20250305' : 'web_search_20260209', name: 'web_search', max_uses: Number(cfg.web_search_max) || 2 })
      const params = {
        model: cfg.model,
        max_tokens: Number(cfg.max_tokens) || 16000,
        output_config: { effort: cfg.effort },
        system: [{ type: 'text', text: systemPrompt(), cache_control: { type: 'ephemeral' } }],
        cache_control: { type: 'ephemeral' },
        tools,
        messages: [...history, { role: 'user', content: text }],
        thread: false,
        max_iterations: 12,
        stream: true,
      }
      // Haiku 5.5 için sunucu tarafı yedek model yok
      if (cfg.fallbacks && !isHaiku) {
        params.betas = ['server-side-fallback-2026-07-01']
        params.fallbacks = 'default'
      }
      runner = client.beta.messages.toolRunner(params, { signal: abort.signal })
      for await (const stream of runner) {
        let textStarted = false
        for await (const ev of stream) {
          if (ev.type === 'content_block_start') {
            const b = ev.content_block
            if (b.type === 'thinking') ui.status('Düşünüyor')
            else if (b.type === 'server_tool_use' && b.name === 'web_search') ui.status('Depolarımızda bulunamadı, internette araştırılıyor')
            else if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
              for (const r of b.content) if (r.url && !turn.sources.some((s) => s.url === r.url)) turn.sources.push({ url: r.url, title: r.title })
              paint()
            } else if (b.type === 'text') {
              if (!textStarted && turn.text) turn.text += '\n\n'
              textStarted = true
            }
          } else if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
            turn.pending = false
            turn.text += ev.delta.text
            paint()
          }
        }
        const msg = await stream.finalMessage()
        finalMsg = msg
        for (const k of Object.keys(usage)) usage[k] += msg.usage?.[k] || 0
        for (const b of msg.content) {
          for (const c of b.citations || []) if (c.url && !turn.sources.some((s) => s.url === c.url)) turn.sources.push({ url: c.url, title: c.title })
        }
        if (msg.stop_reason === 'refusal') {
          turn.note = 'Model bu isteği güvenlik nedeniyle yanıtlamadı. Soruyu farklı ifade etmeyi deneyin.'
          break
        }
        if (msg.stop_reason === 'max_tokens' && msg.content.some((b) => b.type === 'tool_use')) {
          turn.note = 'Yanıt uzunluk sınırına ulaştı. Ayarlar sayfasından en fazla token değerini artırabilirsiniz.'
          break
        }
        if (msg.stop_reason === 'max_tokens') turn.note = 'Yanıt uzunluk sınırında kesildi.'
      }
      const msgs = [...runner.params.messages]
      if (finalMsg && msgs.at(-1)?.role !== 'assistant') msgs.push({ role: 'assistant', content: finalMsg.content })
      const last = msgs.at(-1)
      const complete = last?.role === 'assistant' && !(Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_use'))
      history = complete ? msgs : before
      if (!complete) turn.note = turn.note || 'Yanıt tamamlanamadı; bu soru sohbet geçmişine eklenmedi.'
      else if (!before.length && !turn.note && turn.text.trim()) remember(text, turn.text, turn.sources)
      turn.usage = usage
    } catch (err) {
      history = before
      turn.error = true
      turn.note = friendlyError(V, err)
      if (!turn.text) input.value = text
    } finally {
      turn.pending = false
      setBusy(false)
      abort = null
      await renderTurn(turn, aEl)
      log.scrollTop = log.scrollHeight
      persist()
      input.focus()
    }
  }

  $('#composer', root).addEventListener('submit', (e) => {
    e.preventDefault()
    send(input.value)
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      send(input.value)
    }
  })
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-suggest]')
    if (!t) return
    if (t.dataset.suggest) send(t.dataset.suggest)
    else if (t.dataset.act === 'refresh') {
      if (busy) return
      const q = t.dataset.q
      // Kayıtlı cevap son mesajsa onu çıkarıp yerine güncel cevabı al
      if (view.at(-1)?.cached && view.at(-2)?.text === q) {
        view.splice(-2)
        history.splice(-2)
        persist()
        renderAll()
      }
      send(q, { force: true })
    }
    else if (t.dataset.act === 'new') {
      if (busy) return
      history = []
      view = []
      persist()
      renderAll()
      input.focus()
    } else if (t.dataset.act === 'stop') abort?.abort()
  })

  // Sayfadan ayrılınca süren yanıtı durdur: eski ve yeni sohbet örneği aynı geçmişi ezmesin
  window.addEventListener('hashchange', () => abort?.abort(), { once: true })

  renderAll().then(() => {
    if (params.soru) {
      input.value = params.soru
      window.history.replaceState(null, '', '#/asistan')
    }
    input.focus()
  })
}

// ---------------------------------------------------------------- ayarlar sayfası
export function renderSettings(root) {
  const base = { ...DEFAULTS, ...(ctx.D.ai || {}) }
  const local = store.get(SETTINGS_KEY, {}) || {}
  const cfg = aiConfig()
  const editable = canEdit()
  const keyHint = cfg.keySource === 'tarayici' ? 'Bu tarayıcıya girilen anahtar kullanılıyor.' : cfg.keySource === 'paket' ? `Sitenin varsayılan anahtarı kullanılıyor (…${esc(String(base.api_key).slice(-4))}).` : 'Anahtar tanımlı değil.'
  root.innerHTML = `
  <div class="settings">
    <header class="page-head">
      <h1 class="page-head__title">Asistan ayarları</h1>
      <p class="page-head__lead">Ayarlar yalnızca bu tarayıcıda saklanır. API anahtarı: <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">console.anthropic.com</a> → API Keys → Create Key.</p>
    </header>
    ${editable ? '' : '<p class="msg__note">Bu ayarları yalnızca yöneticiler değiştirebilir.</p>'}
    <form class="settings__form" id="ai-form">
      <fieldset ${editable ? '' : 'disabled'}>
        <label class="field"><span class="field__label">API anahtarı</span>
          <input type="password" id="ai-key" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" value="${esc(local.api_key || '')}">
          <span class="hint">${keyHint}</span>
        </label>
        <div class="wstep__row">
          <label class="field"><span class="field__label">Model</span>
            <select id="ai-model">${MODELS.map(([v, l]) => `<option value="${v}" ${cfg.model === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          </label>
          <label class="field"><span class="field__label">Düşünme düzeyi (effort)</span>
            <select id="ai-effort">${EFFORTS.map(([v, l]) => `<option value="${v}" ${cfg.effort === v ? 'selected' : ''}>${l} (${v})</option>`).join('')}</select>
          </label>
          <label class="field"><span class="field__label">En fazla çıkış token</span>
            <input type="number" id="ai-max" min="1024" max="128000" step="1024" value="${esc(cfg.max_tokens)}">
          </label>
        </div>
        <div class="wstep__row">
          <label class="check"><input type="checkbox" id="ai-web" ${cfg.web_search ? 'checked' : ''}> Depolarda yoksa internette arasın</label>
          <label class="field field--small"><span class="field__label">En fazla arama</span>
            <input type="number" id="ai-webmax" min="1" max="20" value="${esc(cfg.web_search_max)}">
          </label>
          <label class="check"><input type="checkbox" id="ai-fb" ${cfg.fallbacks ? 'checked' : ''}> Reddedilirse yedek modele geç</label>
        </div>
        <label class="field"><span class="field__label">Proxy adresi (isteğe bağlı)</span>
          <input type="url" id="ai-base" placeholder="https://…" value="${esc(local.base_url || '')}">
                  </label>
      </fieldset>
      <div class="settings__actions">
        ${editable ? '<button type="submit" class="btn btn--primary">Kaydet</button><button type="button" class="btn btn--ghost" data-act="reset">Varsayılana dön</button>' : ''}
        <button type="button" class="btn btn--ghost" data-act="test">Bağlantıyı test et</button>
      </div>
      <p class="hint" id="ai-test-out" role="status"></p>
    </form>
    <section class="settings__mem" id="ai-mem">
      <h2 class="sec-title">Cevap hafızası</h2>
      <p class="hint">Bu tarayıcıda ${fmtInt(localMemory().length)}, ekip hafızasında ${fmtInt((ctx.D.ogrenilen || []).length)} kayıtlı cevap. Tekrar sorulan sorular API'ye gitmeden ücretsiz cevaplanır.</p>
      <div class="settings__actions">
        <button type="button" class="btn btn--ghost" data-mem="export">Dışa aktar</button>
        <button type="button" class="btn btn--ghost" data-mem="clear">Bu tarayıcıdakini temizle</button>
      </div>
    </section>
  </div>`

  $('#ai-form', root).addEventListener('submit', (e) => {
    e.preventDefault()
    const v = {
      api_key: $('#ai-key', root).value.trim(),
      model: $('#ai-model', root).value,
      effort: $('#ai-effort', root).value,
      max_tokens: Number($('#ai-max', root).value) || DEFAULTS.max_tokens,
      web_search: $('#ai-web', root).checked,
      web_search_max: Number($('#ai-webmax', root).value) || DEFAULTS.web_search_max,
      fallbacks: $('#ai-fb', root).checked,
      base_url: $('#ai-base', root).value.trim(),
    }
    const diff = {}
    for (const [k, val] of Object.entries(v)) if (val !== '' && val !== base[k]) diff[k] = val
    store.set(SETTINGS_KEY, diff)
    toast('Asistan ayarları kaydedildi')
    renderSettings(root)
  })
  $('#ai-mem', root).addEventListener('click', (e) => {
    const t = e.target.closest('[data-mem]')
    if (!t) return
    if (t.dataset.mem === 'export') {
      const list = localMemory()
      if (!list.length) return toast('Hafızada cevap yok')
      const day = new Date().toISOString().slice(0, 10)
      download(`ogrenilen-${day}.json`, JSON.stringify({ cevaplar: list }, null, 2), 'application/json')
    } else if (t.dataset.mem === 'clear') {
      store.del(MEMORY_KEY)
      toast('Bu tarayıcıdaki cevap hafızası temizlendi')
      renderSettings(root)
    }
  })
  // Form her çizimde yenilendiği için dinleyici forma bağlanır (yinelenen dinleyici birikmez)
  $('#ai-form', root).addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]')
    if (!t) return
    if (t.dataset.act === 'reset') {
      store.del(SETTINGS_KEY)
      toast('Varsayılan ayarlara dönüldü')
      renderSettings(root)
    } else if (t.dataset.act === 'test') {
      const out = $('#ai-test-out', root)
      const c = aiConfig()
      if (c.keySource === 'yok' && !c.base_url) {
        out.textContent = 'Önce bir API anahtarı girin ve kaydedin.'
        return
      }
      out.textContent = 'Deneniyor…'
      const V = await loadVendor()
      try {
        const client = new V.Anthropic({ apiKey: c.api_key || 'proxy', baseURL: c.base_url || undefined, dangerouslyAllowBrowser: true, maxRetries: 0 })
        const msg = await client.messages.create({ model: c.model, max_tokens: 512, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Yalnızca "tamam" yaz.' }] })
        out.textContent = `Bağlantı çalışıyor: ${msg.model} yanıt verdi (${msg.usage.input_tokens} giriş / ${msg.usage.output_tokens} çıkış token).`
      } catch (err) {
        out.textContent = err instanceof V.Anthropic.APIError ? `Hata (${err.status ?? 'bağlantı'}): ${err.message}` : `Hata: ${err?.message || err}`
      }
    }
  })
}
