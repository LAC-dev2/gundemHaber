/* BHM Gündem Takip — statik arayüz (bağımlılıksız) */
const RC = { 'Türkiye': 'var(--tr)', 'Belçika': 'var(--be)', 'Avrupa': 'var(--eu)', 'Dünya': 'var(--dn)', 'Kurumsal': 'var(--kr)' };
const PAGE = 24;   // ilk yigin: sayfa 60 kayitla 11 bin piksel uzuyordu
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => String(s).toLowerCase().replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c]));

const ic = (it) => !it.k ? `${it.url}" target="_blank" rel="noopener noreferrer`
  : window.__VERI__ ? `#k=${encodeURIComponent(it.k)}`
  : `haber.html?k=${encodeURIComponent(it.k)}`;

const state = { items: [], sources: [], feeds: {}, themes: [], stats: {}, shown: PAGE,
  region: '', lead: new Set(), kumeler: {}, health: {}, dosya: {}, sonZiyaret: 0, yeni: 0 };

/* --------------------------------------------------- tarayıcıda saklananlar */
const LS = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* özel pencere */ }
  },
};

function dosyaKaydet(it, on) {
  if (on) {
    state.dosya[it.k] = { k: it.k, baslik: it.baslik, kaynak: it.kaynak, url: it.url,
      tarih: it.tarih, bolge: it.bolge, kategori: it.kategori, eklendi: new Date().toISOString() };
  } else {
    delete state.dosya[it.k];
  }
  LS.set('bhm.dosya', state.dosya);
  const n = Object.keys(state.dosya).length;
  const tab = document.querySelector('nav.tabs button[data-view="dosyam"]');
  if (tab) tab.textContent = n ? `Dosyam (${n})` : 'Dosyam';
  document.querySelectorAll(`.yildiz[data-k="${it.k}"]`).forEach((b) => {
    b.setAttribute('aria-pressed', String(!!state.dosya[it.k]));
    b.textContent = state.dosya[it.k] ? '★' : '☆';
  });
  if (!$('#view-dosyam').hidden) drawDosyam();
}

function yildiz(it, dugme) {
  const on = !!state.dosya[it.k];
  if (dugme) {
    return `<button class="btn yildiz yildiz-btn" data-k="${esc(it.k)}" aria-pressed="${on}"
      title="${on ? 'Dosyamdan çıkar' : 'Dosyama ekle'}">${on ? '★ Dosyamda' : '☆ Dosyama ekle'}</button>`;
  }
  return `<button class="yildiz" data-k="${esc(it.k)}" aria-pressed="${on}"
    title="${on ? 'Dosyamdan çıkar' : 'Dosyama ekle'}">${on ? '★' : '☆'}</button>`;
}

function indir(name, text, type) {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const dayFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
const timeFmt = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

async function getJSON(path, fallback) {
  if (window.__VERI__) return window.__VERI__[path] ?? fallback;   // paket kipi
  try {
    const r = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) { return fallback; }
}

/* ---------------------------------------------------------------- kartlar */
/* Görsel yüklenemezse: önce kaynağın sunucusu, o da olmazsa kaynak amblemi.
   Böylece ızgarada boş sütun kalmaz. */
// Gorsel yuklenmezse once uzaktaki adresi dener; o da olmazsa gorsel
// alanini bastan kaldirir. Eskiden yerine bas harf plakasi basiyordu;
// bos bir kutu birakmaktansa kart tek kolona dussun.
window.gorselHata = function (img) {
  if (img.dataset.remote && img.src !== img.dataset.remote) { img.src = img.dataset.remote; return; }
  const kart = img.closest('.card, .bolge-lead, .manset, .bsatir');
  const bag = img.closest('.gorsel-bag, .manset-img');
  if (bag) {
    bag.remove();
    if (kart) kart.classList.add('gorselsiz');
    return;
  }
  img.closest('figure')?.remove();
};

/* Kaynaklarin gorselleri cok farkli oranlarda geliyor: haber fotografi
   genis, grafik/infografik ise dik ya da kare. Kutuya kirparak (cover)
   bir grafigi gostermek onu okunmaz hale getiriyor. Yuklendiginde gercek
   oranini kutununkiyle karsilastirip, fark buyukse kirpmak yerine
   sigdiriyoruz. */
window.gorselOran = function (img) {
  const box = img.parentElement;
  if (!box || !img.naturalWidth || !img.naturalHeight) return;
  const oran = img.naturalWidth / img.naturalHeight;

  // Manset: kutunun orani gorselin kendi oranina gore ayarlanir (21/9 ile
  // 4/3 arasinda sikistirilir). Boylece genis fotograf bant gibi durur,
  // grafik ise kirpilmadan tam gorunur.
  if (box.classList.contains('manset-img')) {
    box.style.aspectRatio = String(Math.min(21 / 9, Math.max(4 / 3, oran)));
    // Bandin yuksekligi CSS'te sinirli, istenen oran tutmayabilir. Genis bir
    // fotografin banda kirpilmasi dogru; ama dikey bir fotograf ya da kucuk
    // bir grafik kirpilinca konu tamamen kayboluyor — onlari sigdiriyoruz.
    const kutu = box.clientWidth / Math.max(1, box.clientHeight);
    const kayip = 1 - Math.min(oran, kutu) / Math.max(oran, kutu);
    if (kayip > 0.5 || img.naturalWidth < 320) box.classList.add('sigdir');
    return;
  }

  // Izgaradaki kartlarda ritmi bozmamak icin sabit oran korunur; yalnizca
  // cok asiri uyusmazlikta (gorselin üçte birinden fazlasi kirpilacaksa)
  // kirpma yerine sigdirilir.
  const kutu = box.clientWidth / Math.max(1, box.clientHeight);
  const kayip = 1 - Math.min(oran, kutu) / Math.max(oran, kutu);
  if (kayip > 0.34 || img.naturalWidth < 240) box.classList.add('sigdir');
};

/* Satir ici onload'a guvenmek yeterli degil: onbellekten gelen gorsel,
   islev tanimlanmadan once "complete" olabiliyor ve olay hic dusmuyor.
   Her cizimden sonra yuklenmis gorselleri tarayip, yuklenmemislere
   dinleyici takiyoruz. */
const GORSEL_SURE = 10000;      // gorunur alana girdikten sonraki bekleme

/* Sure sayaci ancak gorsel goruş alanina yaklastiginda baslar: tembel
   yuklenen (loading="lazy") bir gorsel daha istek atmamis olabilir ve
   onu "yuklenemedi" sayip silmek yanlis olur. */
function sureBasla(img) {
  setTimeout(() => {
    if (!img.dataset.oranli && img.isConnected && !img.naturalWidth) window.gorselHata(img);
  }, GORSEL_SURE);
}

function gorselleriAyarla(kok = document) {
  const gozlemci = window.IntersectionObserver ? new IntersectionObserver((girisler, g) => {
    girisler.forEach((giris) => {
      if (!giris.isIntersecting) return;
      g.unobserve(giris.target);
      sureBasla(giris.target);
    });
  }, { rootMargin: '500px' }) : null;

  kok.querySelectorAll('.manset-img img, .gorsel img').forEach((img) => {
    if (img.dataset.oranli) return;
    const bitti = () => {
      img.dataset.oranli = '1';
      img.parentElement?.classList.add('yuklendi');
      window.gorselOran(img);
    };
    if (img.complete && img.naturalWidth) { bitti(); return; }
    img.addEventListener('load', bitti, { once: true });
    // Kaynagin sunucusu yavas ya da hotlink'e kapali olabiliyor. Kalici
    // gri kutu birakmak yerine, suresi gecen gorseli kaldiriyoruz.
    if (gozlemci) gozlemci.observe(img);
    else sureBasla(img);
  });
}

function imgTag(it, oncelikli) {
  const local = it.yerel ? esc(it.yerel) : '';
  const remote = it.gorsel ? esc(it.gorsel) : '';
  // Manşet görseli sayfanın en görünür öğesi: bekletmeden yüklenir.
  const yukle = oncelikli ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  return `<img src="${local || remote}" alt="" ${yukle} data-remote="${remote}"
    onerror="window.gorselHata(this)" onload="window.gorselOran&&window.gorselOran(this)">`;
}

function gorselli(it) { return !!(it.gorsel || it.yerel); }

// Gorseli olmayan kayitta bos plaka basmiyoruz: bir zamanlar bastigimiz
// ~215 piksellik bas harf plakasi sayfayi uzatiyor ve bos gosteriyordu.
// Onun yerine kart tek kolona duser, sol kenarinda bolge rengi kalir.
function gorselAlani(it, cls = 'gorsel') {
  return gorselli(it) ? `<div class="${cls}">${imgTag(it)}</div>` : '';
}

function gorselBagi(it, cls = 'gorsel') {
  if (!gorselli(it)) return '';
  return `<a class="gorsel-bag" href="${ic(it)}" tabindex="-1" aria-hidden="true">${gorselAlani(it, cls)}</a>`;
}

function card(it) {
  const pr = slug(it.oncelik || '');
  const prCls = pr === 'kritik' ? 'kritik' : pr === 'yuksek' ? 'yuksek' : '';
  const d = new Date(it.tarih);
  return `<article class="card${gorselli(it) ? '' : ' gorselsiz'}" data-ic="${ic(it)}"
    style="--c:${RC[it.bolge] || 'var(--petrol)'}">
    ${gorselBagi(it)}
    <div class="govde">
    <div class="meta">
      <span class="src">${esc(it.kaynak)}</span>
      <span>${esc(it.bolge)}${it.kategori ? ' · ' + esc(it.kategori) : ''}</span>
      ${prCls ? `<span class="tag ${prCls}">${esc(it.oncelik.toLocaleLowerCase('tr'))}</span>` : ''}
      ${it.kanit && it.kanit.startsWith('Birincil') ? '<span class="tag birincil">birincil</span>' : ''}
      ${it.tip === 'arama' ? '<span class="tag arama" title="Kaynağın RSS yayını yok; alan adına kilitli haber aramasıyla bulundu">arama</span>' : ''}
      ${it.tam ? '<span class="tag" title="Tam metin yerel olarak indirildi">tam metin</span>' : ''}
      <span class="mono muted">${isNaN(d) ? '' : timeFmt.format(d)}${it.tahmini ? ' · tarih tahmini' : ''}</span>
      ${yeniMi(it) ? '<span class="tag yeni">yeni</span>' : ''}
    </div>
    <h3><a href="${ic(it)}">${esc(bas(it))}</a></h3>
    ${ozt(it) ? `<p>${esc(ozt(it))}</p>` : ''}
    ${(it.ek || []).length ? `<p class="ayrica"><span>aynı gelişme</span> ${it.ek.map((x) =>
      `<a href="${ic(x)}">${esc(x.kaynak)}</a>`).join('<i>·</i>')}</p>` : ''}
    ${(it.terimler || []).length ? `<div class="terms">${it.terimler.map((t) => `<b>${esc(t)}</b>`).join('')}</div>` : ''}
    <div class="eylemler">
      <a class="btn ana" href="${ic(it)}">Kaydı aç</a>
      <a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Kaynakta oku ↗</a>
      ${yildiz(it, true)}
    </div>
    </div>
  </article>`;
}

function renderFeed(el, rows, limit) {
  if (!rows.length) { el.innerHTML = `<div class="empty">Bu filtrelerle gelişme bulunamadı.</div>`; return; }
  const list = limit ? rows.slice(0, limit) : rows;
  const groups = [];
  list.forEach((it) => {
    const day = String(it.tarih).slice(0, 10);
    if (!groups.length || groups[groups.length - 1].day !== day) groups.push({ day, rows: [] });
    groups[groups.length - 1].rows.push(it);
  });
  const today = new Date().toISOString().slice(0, 10);
  el.innerHTML = groups.map((g) => {
    const d = new Date(g.day + 'T12:00:00Z');
    const label = g.day === today ? 'Bugün' : dayFmt.format(d);
    return `<div class="daygroup"><div class="dayhead"><h2>${esc(label)}</h2>
      <span>${g.rows.length} gelişme${g.day === today ? '' : ' · ' + dayFmt.format(d)}</span></div>
      <div class="list">${g.rows.map(card).join('')}</div></div>`;
  }).join('') + (limit && rows.length > limit
    ? `<button class="more" id="more">Daha fazla göster (${rows.length - limit} gelişme daha)</button>` : '');
  const more = $('#more', el);
  if (more) more.onclick = () => { state.shown += PAGE * 2; draw(); };
  gorselleriAyarla(el);
}


/* ------------------------------------------------------- manşet ve özet */
const DAY = 864e5;

function recent(days) {
  const t = Date.now() - days * DAY;
  return state.items.filter((i) => new Date(i.tarih).getTime() >= t);
}

function leadCard(it) {
  const d = new Date(it.tarih);
  return `<article class="manset" style="--c:${RC[it.bolge] || 'var(--petrol)'}">
    ${(it.gorsel || it.yerel) ? `<a class="manset-img" href="${ic(it)}" style="--c:${RC[it.bolge] || 'var(--accent-2)'}">${imgTag(it, true)}</a>` : ''}
    <div class="eyebrow"><span class="pin"></span>${esc(it.bolge)}<span class="sep">/</span>${esc(it.kategori || '')}</div>
    <h2><a href="${ic(it)}">${esc(bas(it))}</a></h2>
    ${ozt(it) ? `<p>${esc(ozt(it))}</p>` : ''}
    <div class="byline"><b>${esc(it.kaynak)}</b><span>${esc(it.kanit || '')}</span>
      <span class="mono">${isNaN(d) ? '' : fullFmt.format(d)}</span>
      <a class="ext" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">kaynakta oku ↗</a></div>
  </article>`;
}

function secondCard(it) {
  return `<a class="ikincil" style="--c:${RC[it.bolge] || 'var(--petrol)'}" href="${ic(it)}">
    <span class="eyebrow"><span class="pin"></span>${esc(it.bolge)}</span>
    <b>${esc(bas(it))}</b>
    <span class="src">${esc(it.kaynak)}</span></a>`;
}

/* Manşet secimi. Ham puan yetmiyordu: AML kaynaklari eklendikten sonra
   FCA gibi gunde 15-20 kayit basan kurumsal akislar dort karti birden
   dolduruyor, "Infografik koleksiyonu" AIHM kararinin ustune cikiyordu.
   Iki kural:
     1. Merkezin dosyalarina yakinlik puana ekleniyor — bolgesi Türkiye
        ya da Belçika olan +15, metninde Türkiye/AİHM gecen +8.
     2. Bir kaynak en fazla bir manşet karti alir; boylece tek akis on
        sayfayi ele geciremez. Dort kart dolmazsa kalanlar sirayla eklenir. */
const MANSET_BONUS_BOLGE = 15;
const MANSET_BONUS_METIN = 8;
const MANSET_NEXUS = /türkiye|turkey|türk\b|aihm|echr/i;
/* Dort manşet kartindan en fazla biri, metninde de bolgesinde de merkezin
   dosyalarina deger bir baglanti bulunmayan bir kayda gidebilir. FCA/ESMA
   gibi akislar yuksek puanli ama Türkiye/Belçika baglantisi olmayan onlarca
   kayit basiyor; kota olmadan sabah manşetini bunlar dolduruyordu. */
const MANSET_ILGISIZ_KOTA = 1;

function mansetYakinlik(it) {
  if (it.bolge === 'Türkiye' || it.bolge === 'Belçika') return MANSET_BONUS_BOLGE;
  const metin = `${it.baslik} ${it.baslik_tr || ''} ${it.ozet || ''}`;
  return MANSET_NEXUS.test(metin) ? MANSET_BONUS_METIN : 0;
}

function mansetSec(havuz, adet) {
  const sirali = havuz.slice().sort((a, b) =>
    (b.puan + mansetYakinlik(b)) - (a.puan + mansetYakinlik(a)));
  const secilen = [], kaynaklar = new Set(), kumeler = new Set();
  let ilgisiz = 0;                       // merkezin dosyalariyla baglantisi yok
  for (const it of sirali) {
    if (kaynaklar.has(it.kaynak)) continue;
    // Ayni gelismeyi iki kaynaktan iki kart olarak basmak manşeti harciyor.
    if (it.kume != null && kumeler.has(it.kume)) continue;
    if (mansetYakinlik(it) === 0) {
      if (ilgisiz >= MANSET_ILGISIZ_KOTA) continue;
      ilgisiz += 1;
    }
    kaynaklar.add(it.kaynak);
    if (it.kume != null) kumeler.add(it.kume);
    secilen.push(it);
    if (secilen.length === adet) return secilen;
  }
  /* Havuz dar kaldiysa (ornegin gunun kayitlarinin cevirisi henuz bitmediyse)
     kotayi gevsetiyoruz — ama kaynak ve kume kurallarini DEGIL. Yedek dongu
     eskiden ikisini de atliyordu; manşetin yarisi tek kuruma gidebiliyordu. */
  for (const esnek of [false, true]) {
    for (const it of sirali) {
      if (secilen.includes(it)) continue;
      if (!esnek && kaynaklar.has(it.kaynak)) continue;
      if (!esnek && it.kume != null && kumeler.has(it.kume)) continue;
      kaynaklar.add(it.kaynak);
      if (it.kume != null) kumeler.add(it.kume);
      secilen.push(it);
      if (secilen.length === adet) return secilen;
    }
  }
  return secilen;
}

/* Gun listesi her gun bir satir uzuyor; ay basliklariyla gruplanmis bir
   acilir liste, ayri bir ay suzgeci eklemeden aramayi kisaltiyor. */
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz',
               'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/* Once tek bir acilir listede <optgroup> ile ay basliklari vardi, ama
   optgroup katlanmiyor: liste her gun bir satir daha uzuyordu. Simdi iki
   kademe — once ay secilir, gun listesi yalnizca o ayin gunlerini tutar.
   Boylece gecmis aylar varsayilan olarak kapali, ay secilince aciliyor. */
const ayEtiketi = (g) => `${AYLAR[Number(g.slice(5, 7)) - 1]} ${g.slice(0, 4)}`;

function aySecenekleri(gunler, bosMetin) {
  if (!gunler.length) return `<option value="">${esc(bosMetin)}</option>`;
  const aylar = [];                      // dizin zaten yeniden eskiye sirali
  gunler.forEach((g) => {
    const ay = g.slice(0, 7);
    if (!aylar.includes(ay)) aylar.push(ay);
  });
  return aylar.map((ay) =>
    `<option value="${esc(ay)}">${esc(ayEtiketi(ay + '-01'))}</option>`).join('');
}

function gunSecenekleri(gunler, ay, ek = '') {
  const liste = gunler.filter((g) => g.slice(0, 7) === ay);
  if (!liste.length) return '<option value="">—</option>';
  return liste.map((g) => {
    const etiket = `${Number(g.slice(8, 10))} ${AYLAR[Number(g.slice(5, 7)) - 1]}${ek}`;
    return `<option value="${esc(g)}">${esc(etiket)}</option>`;
  }).join('');
}

/* Ay degisince gun listesi yeniden kuruluyor ve o ayin EN YENI gunu
   seciliyor; "istenen" verilirse (sentezden gun bagina tiklanmasi) o gun. */
function gunListesiKur(aySec, gunSec, gunler, ek = '', istenen = '') {
  if (istenen) aySec.value = istenen.slice(0, 7);
  gunSec.innerHTML = gunSecenekleri(gunler, aySec.value, ek);
  const secenekler = [...gunSec.options].map((o) => o.value);
  gunSec.value = (istenen && secenekler.includes(istenen)) ? istenen : (secenekler[0] || '');
}

function renderLead() {
  // Once BUGUNU dene: siteye sabah girildiginde manşette o gunun haberi
  // olmali. Bugun yeterli kayit yoksa iki, sonra bes gune genisliyor.
  const bugun = new Date().toISOString().slice(0, 10);
  const gunluk = state.items.filter((i) => i.tarih.slice(0, 10) === bugun);
  const havuz = gunluk.length >= 6 ? gunluk : (recent(2).length >= 6 ? recent(2) : recent(5));
  const pool = mansetSec(havuz, 4);
  if (!pool.length) { $('#lead').innerHTML = `<div class="empty">Henüz tarama kaydı yok.</div>`; return; }

  const day = gunluk;
  const scope = day.length ? day : recent(2);
  const termCount = new Map();
  scope.forEach((i) => (i.terimler || []).forEach((t) => termCount.set(t, (termCount.get(t) || 0) + 1)));
  const topTerms = [...termCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7);
  const srcCount = new Map();
  scope.forEach((i) => srcCount.set(i.kaynak, (srcCount.get(i.kaynak) || 0) + 1));
  const topSrc = [...srcCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const critical = scope.filter((i) => i.oncelik === 'Kritik').length;

  $('#lead').innerHTML = `
    <div class="lead-main">
      ${leadCard(pool[0])}
      <div class="lead-second">${pool.slice(1, 4).map(secondCard).join('')}</div>
      <!-- gunun analizi kutusu burada: sag sutundaki ozet paneli daha uzun
           oldugu icin solda olu alan kaliyordu -->
      <div id="analizOzet"></div>
    </div>
    <aside class="ozet">
      <div class="ozet-head">${day.length ? 'Bugünün özeti' : 'Son iki günün özeti'}
        <span class="mono">${esc(new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' }).format(new Date()))}</span></div>
      <div class="ozet-say">
        ${state.yeni ? `<div><b>${state.yeni}</b><span>son ziyaretinden beri</span></div>` : ''}
        <div><b>${scope.length}</b><span>başlık</span></div>
        <div><b>${new Set(scope.map((i) => i.id)).size}</b><span>kaynak</span></div>
        <div><b>${new Set(scope.map((i) => i.bolge)).size}</b><span>bölge</span></div>
        <div><b>${critical}</b><span>kritik kaynak</span></div>
      </div>
      ${topTerms.length ? `<div class="ozet-blok"><h4>Öne çıkan konular</h4>
        <div class="terms">${topTerms.map(([t, n]) => `<button class="term-btn" data-term="${esc(t)}"><b>${esc(t)}</b><span class="mono">${n}</span></button>`).join('')}</div></div>` : ''}
      ${topSrc.length ? `<div class="ozet-blok"><h4>En çok kayıt veren kaynaklar</h4>
        <ol class="ozet-list">${topSrc.map(([k, n]) => `<li>${esc(k)}<span class="mono">${n}</span></li>`).join('')}</ol></div>` : ''}
      <p class="ozet-not">Başlıklar kaynağın kendi yayınından alınır; dosyaya girecek gelişme birincil kaynakta doğrulanır.</p>
    </aside>`;

  state.lead = new Set(pool.slice(0, 4).map((i) => i.url));

  gorselleriAyarla($('#lead'));

  $('#lead').querySelectorAll('.term-btn').forEach((b) => b.addEventListener('click', () => {
    $('#q').value = b.dataset.term;
    state.shown = PAGE;
    draw();
    $('#akisBasi').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

/* -------------------------------------------------------- bölge blokları */
function renderRegions() {
  const order = ['Türkiye', 'Belçika', 'Avrupa', 'Dünya'];
  const html = order.map((r) => {
    const rows = state.items.filter((i) => i.bolge === r && !state.lead.has(i.url))
      .slice().sort((a, b) => b.puan - a.puan).slice(0, 4);
    if (!rows.length) return '';
    const [first, ...rest] = rows;
    const meta = (it, compact) => `<div class="meta"><span class="src">${esc(it.kaynak)}</span>
      ${!compact && it.kategori ? `<span>${esc(it.kategori)}</span>` : ''}
      ${it.oncelik === 'Kritik' ? '<span class="tag kritik">kritik</span>' : ''}
      <span class="mono">${dayShort(it.tarih)}</span></div>`;
    return `<section class="bolge" style="--c:${RC[r]}">
      <div class="rule-head"><h3>${esc(r)}</h3>
        <span class="mono">${state.items.filter((i) => i.bolge === r).length} kayıt</span>
        <button class="link" data-region="${esc(r)}">bölgenin tamamı →</button></div>
      <div class="bolge-lead${gorselli(first) ? '' : ' gorselsiz'}">
        ${gorselBagi(first, 'gorsel buyuk')}
        <div class="govde">${meta(first)}
          <h3><a href="${ic(first)}">${esc(bas(first))}</a></h3>
          ${ozt(first) ? `<p>${esc(ozt(first).slice(0, 190))}${ozt(first).length > 190 ? '…' : ''}</p>` : ''}
        </div>
      </div>
      <div class="bolge-rest">${rest.map((it) => `<article class="bsatir${gorselli(it) ? '' : ' gorselsiz'}" style="--c:${RC[r]}">
        ${gorselli(it) ? `<a class="gorsel-bag kare" href="${ic(it)}" tabindex="-1" aria-hidden="true">
          <div class="gorsel kup">${imgTag(it)}</div></a>` : ''}
        <div class="bs-govde">${meta(it, true)}
          <h3><a href="${ic(it)}">${esc(bas(it))}</a></h3>
          ${ozt(it) ? `<p>${esc(ozt(it).slice(0, 160))}${ozt(it).length > 160 ? '…' : ''}</p>` : ''}</div>
      </article>`).join('')}</div>
    </section>`;
  }).join('');
  $('#bolgeBloklari').innerHTML = html;
  gorselleriAyarla($('#bolgeBloklari'));
  $('#bolgeBloklari').querySelectorAll('.link').forEach((b) => b.addEventListener('click', () => {
    const chip = $(`#bolgeChips .chip[data-r="${b.dataset.region}"]`);
    if (chip) chip.click();
    $('#akisBasi').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

function dayShort(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' }).format(d);
}

/* ---------------------------------------------------------------- gündem */
const filterIds = ['tema', 'oncelik', 'tip', 'period', 'feedSource', 'savedOnly'];
function filterSummary() {
  const active = filterIds.filter(id => $('#' + id).value).map(id => ({id, label: $('#' + id).selectedOptions[0].textContent}));
  if (state.region) active.push({id: 'region', label: state.region});
  $('#filterToggle').textContent = 'Filtreler' + (active.length ? ` · ${active.length}` : '');
  $('#activeFilters').innerHTML = active.map(x => `<button type="button" class="chip" data-clear="${x.id}" aria-label="${esc(x.label)} filtresini kaldır">${esc(x.label)} ×</button>`).join('');
}
function clearRegion() {
  state.region = '';
  document.querySelectorAll('#bolgeChips .chip[data-r]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.r === '')));
}
function filtered() {
  filterSummary();
  const q = slug($('#q').value.trim());
  const themeId = $('#tema').value;
  const pr = $('#oncelik').value;
  const tip = $('#tip').value;
  const theme = state.themes.find((t) => t.id === themeId);
  const period = Number($('#period').value);
  const source = $('#feedSource').value;
  const saved = $('#savedOnly').value;
  const day = (date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Brussels' }).format(date);
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - Math.max(0, period - 1));
  const since = day(cutoff);
  let rows = state.items.filter((it) => {
    if (state.region && it.bolge !== state.region) return false;
    if (period && (!it.tarih || day(new Date(it.tarih)) < since)) return false;
    if (source && it.kaynak !== source) return false;
    if (saved && !state.dosya[it.k]) return false;
    if (pr && it.oncelik !== pr) return false;
    if (tip && (it.tip || 'akış') !== tip) return false;
    if (theme && !(theme.kategoriler || []).includes(it.kategori)) return false;
    if (q) {
      const hay = slug(`${it.baslik} ${it.baslik_tr || ''} ${it.kaynak} ${it.ozet} ${it.ozet_tr || ''} ${it.kategori} ${(it.terimler || []).join(' ')}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if ($('#sirala').value === 'puan') rows = rows.slice().sort((a, b) => b.puan - a.puan || (a.tarih < b.tarih ? 1 : -1));

  // aynı gelişmeyi veren kayıtları tek satırda topla
  const seen = new Map();
  const out = [];
  rows.forEach((it) => {
    if (it.kume == null) { out.push(it); return; }
    const first = seen.get(it.kume);
    if (!first) { const copy = { ...it, ek: [] }; seen.set(it.kume, copy); out.push(copy); }
    else if (first.ek.length < 5) first.ek.push(it);
  });
  return out;
}

/* Türkçe kipte sayfada yabancı metin GÖRÜNMEZ. Çevirisi olmayan ve Türkçe
   de olmayan kayıtlar listeden düşürülür; kaç tanesinin düştüğü başlık
   bandında yazar. "Özgün dil" kipine geçilince hepsi geri gelir.
   Kural sahibinden: "eğer sayfaya ekleniyorsa bir haber Türkçe olacak." */
/* Bölge rozetlerindeki sayılar bir kez basılıyor; dil kipi değişince
   liste büyüyüp küçüldüğü için yerinde güncellenmeleri gerekiyor. */
function chipSayilariYaz() {
  document.querySelectorAll('#bolgeChips .chip').forEach((c) => {
    const r = c.dataset.r, el = c.querySelector('.mono');
    if (el) el.textContent = r ? state.items.filter((i) => i.bolge === r).length : state.items.length;
  });
}

function durumYaz() {
  const ts = state.taramaZamani;
  const n = state.gizliCeviri || 0;
  $('#statusText').textContent = (ts ? `son tarama ${fullFmt.format(ts)}` : 'tarama verisi yok')
    + (n ? ` · ${n} kayıt çeviri bekliyor, listede gösterilmiyor` : '');
}

function ceviriSuz() {
  const hepsi = state.tumItems || [];
  if (!state.ceviri) { state.items = hepsi; state.gizliCeviri = 0; return; }
  state.items = hepsi.filter((i) => i.baslik_tr || i.dil === 'tr');
  state.gizliCeviri = hepsi.length - state.items.length;
}

/* Türkçe gösterim: çeviri varsa ve tercih açıksa Türkçesi, yoksa özgün metin */
const bas = (it) => (state.ceviri && it.baslik_tr) ? it.baslik_tr : it.baslik;
/* Bazi kaynaklar ozet alanina basligi tekrar koyuyor (ceviri tarafinda da
   olabiliyor). Ayni metni iki kez basmak yerine ozeti hic gostermiyoruz. */
const kat = (x) => String(x || '').toLocaleLowerCase('tr').replace(/[^a-z0-9çğıöşü]+/g, '');
const ozt = (it) => {
  const o = (state.ceviri && it.ozet_tr) ? it.ozet_tr : (it.ozet || '');
  if (!o) return '';
  const b = kat(bas(it)), ok = kat(o);
  if (!ok || ok === b || (b.length > 24 && ok.startsWith(b) && ok.length < b.length * 1.25)) return '';
  return o;
};

const yeniMi = (it) => state.sonZiyaret && new Date(it.tarih).getTime() > state.sonZiyaret;

function draw() {
  const rows = filtered();
  $('#count').textContent = `${rows.length} gelişme gösteriliyor`;
  renderFeed($('#feed'), rows, state.shown);
}

function statTiles(s) {
  const t = [
    ['bugün', s.bugun ?? 0, 'yeni gelişme'],
    [`son ${s.pencereGun || 21} gün`, s.haber ?? 0, 'toplam kayıt'],
    ['otomatik akış', `${s.akisVeriVeren ?? 0}/${s.akisTaranan ?? 0}`, 'veri veren / taranan RSS'],
    ['haber aramaları', `${s.aramaVeriVeren ?? 0}/${s.aramaKaynak ?? 0}`, 'RSS yayını olmayan kaynak'],
    ['kaynak envanteri', s.kaynak ?? 0, 'izlenen kaynak'],
    ['doğrulanan gelişme', s.kume ?? 0, 'birden çok kaynakta'],
    ['izleme sorunu', state.sources.reduce((n, x) => {
      const sg = saglik(x); return n + (sg && sg.tip !== 'iyi' ? 1 : 0); }, 0), 'sessiz ya da hatalı kaynak'],
    ['bölge dağılımı', Object.keys(s.bolge || {}).length, Object.entries(s.bolge || {}).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'],
  ];
  return t.map(([label, value, sub]) => `<div class="stat"><span>${esc(label)}</span><b>${esc(value)}</b><i>${esc(sub)}</i></div>`).join('');
}

/* ------------------------------------------------------------- kaynaklar */
function feedOf(src) {
  for (const u of src.links || []) { const f = state.feeds[u]; if (f && f.feed) return f.feed; }
  return null;
}

const GUN = 864e5;
const BEKLENEN = { 'Günlük': 4, 'Haftalık': 14, 'Aylık': 45, 'Dönemsel': 120, 'Yıllık': 400 };

function saglik(src) {
  const h = state.health[String(src.id)];
  if (!h) return null;
  if (h.hata) return { tip: 'hata', metin: `akış hatası: ${h.hata}` };
  if (!h.sonKayit) return null;
  const gun = Math.floor((Date.now() - new Date(h.sonKayit).getTime()) / GUN);
  const sinir = BEKLENEN[src.siklik] || 30;
  if (gun > sinir) return { tip: 'sessiz', metin: `${gun} gündür kayıt yok` };
  return { tip: 'iyi', metin: gun < 1 ? 'bugün kayıt geldi' : `${gun} gün önce` };
}

function drawSources() {
  const q = slug($('#sq').value.trim());
  const b = $('#sbolge').value, k = $('#skategori').value, s = $('#ssiklik').value, r = $('#srss').value;
  const rows = state.sources.filter((x) => {
    if (b && x.bolge !== b) return false;
    if (k && x.kategori !== k) return false;
    if (s && x.siklik !== s) return false;
    const has = !!feedOf(x);
    if (r === 'var' && !has) return false;
    if (r === 'yok' && has) return false;
    if (r === 'sorun') { const sg = saglik(x); if (!sg || sg.tip === 'iyi') return false; }
    if (q && !slug(`${x.ad} ${x.kategori} ${x.tur} ${x.anahtar || ''} ${x.neden || ''}`).includes(q)) return false;
    return true;
  });
  $('#scount').textContent = `${rows.length} kaynak`;
  $('#srcgrid').innerHTML = rows.map((x) => {
    const f = feedOf(x);
    const rows = state.items.filter((i) => i.id === x.id);
    const n = rows.length;
    const mode = f ? 'RSS' : rows.some((r) => r.tip === 'arama') ? 'arama' : 'elle';
    return `<div class="srccard" style="--c:${RC[x.bolge] || 'var(--petrol)'}">
      <div class="meta"><span>${esc(x.bolge)} · ${esc(x.kategori)}</span>
        <span class="rss${mode === 'RSS' ? '' : mode === 'arama' ? ' ara' : ' no'}">${mode}</span>
        ${n ? `<span class="tag">${n} kayıt</span>` : ''}</div>
      <h3>${esc(x.ad)}</h3>
      <div class="meta"><span class="tag">${esc(x.tur || '')}</span><span class="tag">${esc(x.siklik || '')}</span><span class="tag ${slug(x.oncelik || '') === 'kritik' ? 'kritik' : slug(x.oncelik || '') === 'yuksek' ? 'yuksek' : ''}">${esc(x.oncelik || '')}</span></div>
      ${(() => { const sg = saglik(x); return sg ? `<p class="saglik ${sg.tip}">${esc(sg.metin)}</p>` : ''; })()}
      ${x.neden ? `<p class="why">${esc(x.neden)}</p>` : ''}
      <div class="links">${(x.links || []).slice(0, 3).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">bağlantı ${i + 1}</a>`).join('')}
        ${f ? `<a href="${esc(f)}" target="_blank" rel="noopener noreferrer">akış</a>` : ''}</div>
    </div>`;
  }).join('') || `<div class="empty">Kaynak bulunamadı.</div>`;
}

function fillSelect(el, values, label) {
  el.innerHTML = `<option value="">${label}</option>` + [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'tr'))
    .map((v) => `<option>${esc(v)}</option>`).join('');
}


/* ---------------------------------------------------------------- analiz */
const GUVEN = { 'yüksek': 'birincil', 'orta': 'yuksek', 'düşük': 'kritik' };
const DURUM = { 'hareketli': 'kritik', 'olağan': 'birincil', 'sessiz': '' };

/* Analiz metnindeki [anahtar] kodlarını, tıklanınca ilgili kaydı açan dipnot
   numaralarına çevirir. Numaranın üstüne gelince haberin başlığı görünür. */
/* Analiz metnindeki kayıt anahtarlarını tıklanabilir dipnota çevirir.
   Model anahtarları iki biçimde yazıyor: ayrı ayrı ([a][b]) ya da tek
   parantez içinde virgülle ([a, b, c]). İkincisi eskiden yakalanmıyor ve
   ham karma metnin içinde görünüyordu. */
const REF_PARCA = '(?:[0-9a-f]{6,12}|\\d{3}-\\d{5,7})';   // kayıt anahtarı ya da HUDOC kimliği
const REF_KUME = new RegExp(
  `(?:\\[\\s*${REF_PARCA}(?:\\s*[,;]\\s*${REF_PARCA})*\\s*\\])+`, 'g');
const REF_TEK = new RegExp(REF_PARCA, 'g');

function refliMetin(metin, anahtarlar) {
  const sira = new Map((anahtarlar || []).map((k, i) => [k, i + 1]));
  return esc(metin)
    .replace(REF_KUME, (kume) => {
      // Tek bir üst simge içinde toplanır: numaralar ve virgüller aynı
      // hizada dursun (ayrı <sup>'lar iki kez yükseltilip dağılıyordu).
      const parcalar = (kume.match(REF_TEK) || []).map((k) => {
        // HUDOC belgesi: analiz metin içinde karar kimliğine de atıf yapıyor
        const belge = (state.birincil || {})[k];
        if (belge) {
          const bn = (state.belgeNo || {})[k];
          return `<a class="ref belge" href="${esc(belge.url)}" target="_blank"
            rel="noopener noreferrer"
            title="${esc(belge.ad)} · ${esc(belge.tur)} · HUDOC">K${bn || ''}</a>`;
        }
        const it = state.items.find((x) => x.k === k);
        const n = sira.get(k);
        if (!it) return n ? `<span class="yok" title="Bu kayıt tarama penceresinden düşmüş">${n}</span>` : '';
        const etiket = n || '•';
        return `<a class="ref" href="${ic(it)}"
          title="${esc(it.kaynak)} · ${esc(bas(it))}">${etiket}</a>`;
      }).filter(Boolean);
      return parcalar.length ? `<sup class="refler">${parcalar.join(',')}</sup>` : '';
    })
    .replace(/\s+(<sup class="refler">)/g, '$1')   // sözcükle dipnot arasında boşluk kalmasın
    .replace(/\s+([.,;:])/g, '$1');
}

const kisaltMetin = (x, n) => {
  const t = String(x || '').trim();
  return t.length > n ? t.slice(0, n - 1).replace(/[\s,;:.]+$/, '') + '…' : t;
};

/* Kısa özetlerde dipnot gürültü olur: anahtarları tamamen temizler. */
function refsiz(metin) {
  return String(metin || '').replace(REF_KUME, '').replace(/\s+([.,;:])/g, '$1')
    .replace(/\s{2,}/g, ' ').trim();
}

/* Dayanılan kayıtlar: kaynak adı değil, haberin kendisi görünsün. */
function kayitBaglari(anahtarlar) {
  const satirlar = (anahtarlar || []).map((k, i) => {
    const it = state.items.find((x) => x.k === k);
    if (!it) return `<li class="yok"><span class="no">${i + 1}</span>
      <span>Bu kayıt tarama penceresinden düşmüş.</span></li>`;
    const d = new Date(it.tarih);
    return `<li><span class="no">${i + 1}</span>
      <a href="${ic(it)}">
        <b>${esc(bas(it))}</b>
        <span class="kunye"><span class="pin" style="--c:${RC[it.bolge] || 'var(--accent-2)'}"></span>
          ${esc(it.kaynak)} · ${esc(isNaN(d) ? '' : dayFmt.format(d))}</span>
      </a></li>`;
  });
  return satirlar.length ? `<ol class="dayanak">${satirlar.join('')}</ol>` : '';
}

const HUKUM = { 'dayanaksız': 'kritik', 'kısmen': 'yuksek', 'dayanaklı': '' };

/* Öz-denetim: ikinci geçiş her iddiayı kayıtlara karşı denetliyor.
   Dayanaksız ya da kısmen dayanaklı bulunan iddia gizlenmiyor, işaretleniyor —
   okuyan neye ne kadar güvenebileceğini görsün. */
function denetimIsareti(a, id) {
  const k = ((a.denetim || {}).kontroller || []).find((x) => x.id === id);
  if (!k || k.hukum === 'dayanaklı') return '';
  return `<p class="denetim-not ${HUKUM[k.hukum] || ''}">
    <b>öz-denetim: ${esc(k.hukum)}</b>${k.not ? ' · ' + esc(k.not) : ''}</p>`;
}

function birincilBlok(a) {
  const notlar = a.birincil_notlar || [];
  if (!notlar.length) return '';
  return `<section class="analiz-blok">
    <h3>Birincil belgeler <span class="mono">${notlar.length}</span></h3>
    <p class="ref-aciklama">Bu notlar, kararı anlatan habere değil mahkemenin kendi
      metnine dayanır (HUDOC). Belge adına tıklayınca kararın tam metni açılır.</p>
    <div class="birincil-blok">${notlar.map((b, i) => {
      const belge = (state.birincil || {})[b.itemid];
      return `<article class="bkart">
        <div class="bk-ust">
          <span class="tag birincil">${esc(belge ? belge.tur : 'birincil belge')}</span>
          ${(b.maddeler || []).map((m) => `<span class="tag alan">md. ${esc(m)}</span>`).join('')}
          ${belge && belge.basvuru ? `<span class="mono">${esc(belge.basvuru.split(';')[0])}${belge.basvuru.includes(';') ? ' +' : ''}</span>` : ''}
          ${belge && belge.tarih ? `<span class="mono">${esc(belge.tarih)}</span>` : ''}
        </div>
        <h4>${belge ? `<a href="${esc(belge.url)}" target="_blank" rel="noopener noreferrer">${esc(belge.ad)} ↗</a>` : esc(b.baslik)}</h4>
        ${belge ? `<p class="bk-konu">${esc(b.baslik)}</p>` : ''}
        <p><b>Mahkeme ne dedi:</b> ${refliMetin(b.ne_dedi, a.kullanilan_kayitlar)}</p>
        ${b.merkez_icin ? `<p><b>Merkez için:</b> ${refliMetin(b.merkez_icin, a.kullanilan_kayitlar)}</p>` : ''}
        ${b.haberle_fark ? `<p class="bk-fark"><b>Haber kayıtlarıyla fark:</b> ${refliMetin(b.haberle_fark, a.kullanilan_kayitlar)}</p>` : ''}
        ${denetimIsareti(a, 'bir' + (i + 1))}
      </article>`;
    }).join('')}</div>
  </section>`;
}

function dosyaGecmisi(id, gun) {
  const t = (state.takip || []).find(x => x.id === id);
  if (!t) return '<p>Bu dosyanın ayrıntılı geçmişi yüklenemedi.</p>';
  const history = (t.gelismeler || []).filter(x => x.gun <= gun);
  return `<p>${esc(t.neden || '')}</p>${history.length ? `<ol class="dosya-gecmis">${history.map(x => `<li><time>${esc(x.gun)}</time><p>${refliMetin(x.not, x.kayitlar || [])}</p>${kayitBaglari(x.kayitlar || [])}</li>`).join('')}</ol>` : '<p>Bu tarihe kadar kaydedilmiş yeni hareket yok.</p>'}`;
}
document.addEventListener('input', e => {
  if (!e.target.matches('.dosya-ara')) return;
  const area = e.target.closest('details'); const q = slug(e.target.value.trim());
  const rows = [...area.querySelectorAll('[data-dosya]')];
  rows.forEach(row => row.hidden = !slug(row.textContent).includes(q));
  area.querySelector('.dosya-bos').hidden = rows.some(row => !row.hidden);
});

function analizGovde(a) {
  const d = new Date(a.gun + 'T12:00:00Z');
  // metin içindeki [001-252500] gibi atıflar "K1, K2…" olarak numaralanır
  state.belgeNo = Object.fromEntries((a.birincil_notlar || []).map((b, i) => [b.itemid, i + 1]));
  return `<article class="analiz">
    <div class="analiz-ust">
      <span class="eyebrow" style="--c:var(--deep)">Günün analizi</span>
      <span class="mono">${esc(dayFmt.format(d))}</span>
    </div>
    <h2>${esc(a.baslik)}</h2>
    <p class="brifing">${refliMetin(a.brifing, a.kullanilan_kayitlar)}</p>
    ${denetimIsareti(a, 'brifing')}
    ${(a.one_cikanlar || []).length ? `<section class="analiz-blok">
      <h3>Öne çıkan gelişmeler</h3>
      <ol class="one-cikan">${a.one_cikanlar.map((o, i) => `<li>
        <div class="oc-ust"><span class="tag alan">${esc(o.alan)}</span>
          <span class="tag ${GUVEN[o.guven] || ''}">güven: ${esc(o.guven)}</span>
          ${o.mekanizma ? `<span class="tag mekanizma" title="${esc(refsiz(o.mekanizma))}">${esc(kisaltMetin(refsiz(o.mekanizma), 64))}</span>` : ''}</div>
        <h4>${esc(o.baslik)}</h4>
        ${o.yenilik ? `<p class="yenilik"><span>bugün ne değişti</span>
          ${esc(refsiz(o.yenilik))}</p>` : ''}
        <p>${refliMetin(o.neden_onemli, o.kayitlar)}</p>
        ${(o.ayrintilar || []).length ? `<ul class="ayrinti">${o.ayrintilar.map((x) =>
          `<li>${refliMetin(x, o.kayitlar)}</li>`).join('')}</ul>` : ''}
        ${o.karsi_okuma ? `<p class="karsi-okuma"><b>Bu kayıtlar şunu göstermiyor:</b>
          ${refliMetin(o.karsi_okuma, o.kayitlar)}</p>` : ''}
        ${denetimIsareti(a, 'one' + (i + 1))}
        ${kayitBaglari(o.kayitlar)}
      </li>`).join('')}</ol></section>` : ''}

    <p class="ref-aciklama">Metindeki <span class="ref ornek"><sup>1</sup></span> gibi kırmızı
      numaralar, o cümlenin dayandığı kayıtlardır; üstüne gelince başlığı görünür,
      tıklayınca kayıt açılır.</p>

    ${(a.kullanilan_kayitlar || []).length ? `<details class="tum-kayitlar">
      <summary>Analizin dayandığı ${a.kullanilan_kayitlar.length} kaydın tamamı</summary>
      ${kayitBaglari(a.kullanilan_kayitlar)}</details>` : ''}

    ${(a.birincil_notlar || []).length ? `<details class="analiz-detay"><summary>Karar belgeleri ve kaynak denetimi · ${a.birincil_notlar.length}</summary>${birincilBlok(a)}</details>` : ''}

    ${(a.dosya_derinlesmesi || []).length ? `<section class="analiz-blok">
      <h3>Dosya derinleşmesi</h3>
      <p class="ref-aciklama">Çekirdek alanlarda bugün yeni kayıt olmadığında, analiz
        aynı özeti tekrarlamak yerine açık bir dosyayı derinleştirir.</p>
      ${a.dosya_derinlesmesi.map((d) => `<article class="derin">
        <div class="dr-ust"><span class="tag alan">${esc(d.alan)}</span></div>
        <h4>${esc(d.baslik)}</h4>
        <dl>
          <dt>Elimizde ne var</dt><dd>${refliMetin(d.elimizde, d.kayitlar || [])}</dd>
          <dt>Ne eksik</dt><dd>${refliMetin(d.eksik, d.kayitlar || [])}</dd>
          <dt>İzlenecek adım</dt><dd>${refliMetin(d.izlenecek_adim, d.kayitlar || [])}</dd>
          <dt>Merkez için dayanak</dt><dd>${refliMetin(d.dayanak, d.kayitlar || [])}</dd>
        </dl>
        ${kayitBaglari(d.kayitlar || [])}
      </article>`).join('')}
    </section>` : ''}

    ${(a.sureklilik || []).some((x) => x.durum !== 'hareket yok') ? `<section class="analiz-blok">
      <h3>Takip edilen dosyalarda hareket</h3>
      <div class="hareket">${a.sureklilik.filter((x) => x.durum !== 'hareket yok').map((x) => {
        const m = (a.takip_acik || []).find((t) => t.id === x.id);
        return `<div class="hareket-satir ${x.durum === 'kapandı' ? 'kapandi' : ''}">
          <div class="hs-ust"><span class="tag ${x.durum === 'kapandı' ? '' : 'kritik'}">${esc(x.durum)}</span>
            <b>${esc(m ? m.baslik : x.id)}</b></div>
          <p>${refliMetin(x.not, x.kayitlar)}</p>
          ${kayitBaglari(x.kayitlar)}</div>`;
      }).join('')}</div></section>` : ''}

    ${(a.alan_notlari || []).length ? `<section class="analiz-blok">
      <h3>Alan notları</h3>
      <div class="alan-grid">${a.alan_notlari.map((n) => `<div class="alan-not">
        <div class="an-ust"><b>${esc(n.alan)}</b>
          <span class="tag ${DURUM[n.durum] || ''}">${esc(n.durum)}</span></div>
        <p>${refliMetin(n.not, n.kayitlar)}</p>
        ${kayitBaglari(n.kayitlar)}
      </div>`).join('')}</div></section>` : ''}

    ${(a.izlenecekler || []).length ? `<section class="analiz-blok">
      <h3>İzlenecekler</h3>
      <ul class="izlenecek">${a.izlenecekler.map((x) => `<li>${refliMetin(x, a.kullanilan_kayitlar)}</li>`).join('')}</ul>
    </section>` : ''}

    ${(a.takip_acik || []).length ? `<details class="analiz-blok analiz-detay">
      <summary>Açık takip dosyaları · ${a.takip_acik.length}</summary>
      <input type="search" class="dosya-ara" aria-label="Takip dosyalarında ara" placeholder="Dosya adı, kişi veya hukuk alanı…">
      <p class="dosya-bos" hidden>Eşleşen dosya bulunamadı.</p>
      <ol class="takip">${a.takip_acik.map((t) => `<li data-dosya="${esc(slug(t.baslik + ' ' + t.alan))}"${(a.sureklilik || []).some((x) => x.id === t.id && x.durum !== 'hareket yok') ? ' class="bugun"' : ''}>
        <details><summary>${esc(t.baslik)}</summary>
        <span class="tk-kunye">${esc(t.alan)} · açıldı ${esc(t.acildi)}
          · son hareket ${esc(t.son_hareket || t.acildi)}
          ${t.hareket_sayisi ? ` · ${t.hareket_sayisi} hareket` : ''}</span>
        ${dosyaGecmisi(t.id, a.gun)}</details>
      </li>`).join('')}</ol>
      <p class="ref-aciklama">Takip listesi günlük analizle kendiliğinden güncellenir:
        haber gelmemesi dosyanın hukuken kapandığı anlamına gelmez. Uzun süredir haber alınamayan dosyalar yeniden kontrol edilir.</p>
    </details>` : ''}

    ${(a.kronoloji || []).length ? `<section class="analiz-blok">
      <h3>Günün ana dosyası: adım adım</h3>
      <ol class="kronoloji">${a.kronoloji.map((k) => `<li>
        <span class="kr-tarih mono">${esc(k.tarih)}</span>
        <span class="kr-adim">${refliMetin(k.adim, k.kayitlar)}</span>
      </li>`).join('')}</ol></section>` : ''}

    <footer class="analiz-kunye">
      <p class="uyari">${esc(a.uyari || '')}</p>
      <p class="mono">${esc(a.kayit_sayisi || 0)} kayıt değerlendirildi${(a.birincil_notlar || []).length ? ` · ${a.birincil_notlar.length} birincil belge` : ''} · model ${esc(a.model || '—')}
        · ${a.olusturma ? esc(fullFmt.format(new Date(a.olusturma))) : ''}</p>
      ${a.denetim ? `<p class="mono denetim-ozet">öz-denetim (${esc(a.denetim.model || '')}):
        ${esc(a.denetim.iddia_sayisi || 0)} iddia kontrol edildi,
        ${esc((a.denetim.kontroller || []).filter((k) => k.hukum !== 'dayanaklı').length)} işaretlendi${a.denetim.genel ? ' · ' + esc(a.denetim.genel) : ''}</p>` : ''}
    </footer>
  </article>`;
}

const YON = { 'güçleniyor': 'kritik', 'sabit': 'alan', 'zayıflıyor': '' };
const HAREKET = { 'ilerledi': 'kritik', 'yerinde': 'alan', 'sessiz': '' };

function sentezGovde(s) {
  const bas = new Date(s.baslangic + 'T12:00:00Z');
  const bit = new Date(s.bitis + 'T12:00:00Z');
  const gunEtiket = (g) => `<a class="gun-ref" href="#analiz" data-gun="${esc(g)}"
      title="${esc(g)} analizini aç">${esc(g.slice(8))}.${esc(g.slice(5, 7))}</a>`;
  const gunler = (liste) => (liste || []).length
    ? `<p class="gun-satir"><span class="muted">dayanak günler:</span> ${liste.map(gunEtiket).join(' ')}</p>` : '';

  return `<article class="analiz sentez">
    <div class="analiz-ust">
      <span class="eyebrow" style="--c:var(--accent-2)">Haftalık sentez</span>
      <span class="mono">${esc(dayFmt.format(bas))} – ${esc(dayFmt.format(bit))}</span>
    </div>
    <h2>${esc(s.baslik)}</h2>
    <p class="brifing">${esc(s.ozet)}</p>
    <p class="ref-aciklama">Sentez, haftanın günlük brifinglerine bakar: neyin süregeldiğini,
      hangi dosyanın ilerlediğini ve hangi beklentinin karşılanmadığını çıkarır.
      Tarih rozetlerine tıklayınca o günün analizi açılır.</p>

    ${(s.egilimler || []).length ? `<section class="analiz-blok">
      <h3>Haftanın eğilimleri</h3>
      <ol class="one-cikan">${s.egilimler.map((e) => `<li>
        <div class="oc-ust"><span class="tag alan">${esc(e.alan)}</span>
          <span class="tag ${YON[e.yon] || ''}">${esc(e.yon)}</span>
          <span class="tag ${GUVEN[e.guven] || ''}">güven: ${esc(e.guven)}</span></div>
        <h4>${esc(e.baslik)}</h4>
        <p>${esc(e.not)}</p>
        ${gunler(e.gunler)}
      </li>`).join('')}</ol></section>` : ''}

    ${(s.dosya_seyri || []).length ? `<section class="analiz-blok">
      <h3>Takip dosyalarının haftalık seyri</h3>
      <div class="hareket">${s.dosya_seyri.map((d) => `<div class="hareket-satir ${d.hareket === 'sessiz' ? 'kapandi' : ''}">
        <div class="hs-ust"><span class="tag ${HAREKET[d.hareket] || ''}">${esc(d.hareket)}</span>
          <b>${esc(d.baslik)}</b></div>
        ${d.not ? `<p>${esc(refsiz(d.not))}</p>` : ''}
        ${gunler(d.gunler)}</div>`).join('')}</div></section>` : ''}

    ${(s.karsilanmayan_beklentiler || []).length ? `<section class="analiz-blok">
      <h3>Karşılanmayan beklentiler</h3>
      <ol class="beklenti">${s.karsilanmayan_beklentiler.map((b) => `<li>
        <b>${esc(b.beklenti)}</b>
        <span class="tk-kunye">${gunEtiket(b.gun)} tarihli brifingde izlenecek denmişti</span>
        <p>${esc(refsiz(b.not))}</p>
      </li>`).join('')}</ol></section>` : ''}

    ${(s.tek_seferlikler || []).length ? `<section class="analiz-blok">
      <h3>Tek seferlik gelişmeler</h3>
      <ol class="takip">${s.tek_seferlikler.map((t) => `<li>
        <b>${esc(t.baslik)}</b>
        <span class="tk-kunye">${gunEtiket(t.gun)}</span>
        <p>${esc(t.not)}</p>
      </li>`).join('')}</ol></section>` : ''}

    ${(s.onumuzdeki_hafta || []).length ? `<section class="analiz-blok">
      <h3>Önümüzdeki hafta</h3>
      <ul class="izlenecek">${s.onumuzdeki_hafta.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </section>` : ''}

    <footer class="analiz-kunye">
      <p class="uyari">${esc(s.uyari || '')}</p>
      <p class="mono">${esc(s.gun_sayisi || 0)} günlük brifing değerlendirildi · model ${esc(s.model || '—')}
        · ${s.olusturma ? esc(fullFmt.format(new Date(s.olusturma))) : ''}</p>
    </footer>
  </article>`;
}

async function drawAnaliz() {
  const hafta = state.analizKip === 'hafta';
  $('#analizAy').hidden = hafta;
  $('#analizGun').hidden = hafta;
  $('#sentezAy').hidden = !hafta;
  $('#sentezGun').hidden = !hafta;

  if (hafta) {
    const don = $('#sentezGun').value;
    const s = don ? await getJSON(`data/sentez/${don}.json`, null) : state.sentez;
    if (!s) {
      $('#analizSay').textContent = '';
      $('#analizGovde').innerHTML = `<div class="empty">Haftalık sentez henüz üretilmedi.
        Sentez, en az üç günlük analiz biriktikten sonra pazar günü hazırlanır.</div>`;
      return;
    }
    $('#analizSay').textContent = `${(s.egilimler || []).length} eğilim`;
    $('#analizGovde').innerHTML = sentezGovde(s);
    $('#analizGovde').querySelectorAll('.gun-ref').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        kipSec('gun', a.dataset.gun);
      });
    });
    return;
  }

  const gun = $('#analizGun').value;
  const a = gun ? await getJSON(`data/analiz/${gun}.json`, null) : state.analiz;
  if (!a) {
    // Üretim başarısızsa nedenini göster: iş akışı analiz hatasını yutuyor
    // (tarama bozulmasın diye), o yüzden burada söylenmezse hiç görünmüyor.
    const dr = state.analizDurum;
    const neden = dr && dr.durum && dr.durum !== 'tamam'
      ? `<p class="analiz-durum"><b>Son deneme:</b> ${esc(dr.durum)}${dr.mesaj ? ' · ' + esc(dr.mesaj) : ''}
         <span class="mono">${esc(dr.zaman || '')}</span></p>` : '';
    $('#analizGovde').innerHTML = `<div class="empty">Bu gün için analiz üretilmemiş.
      Analiz, sabah taramasından sonra günde bir kez hazırlanır.${neden}</div>`;
    return;
  }
  $('#analizSay').textContent = `${(a.one_cikanlar || []).length} öne çıkan gelişme`;
  $('#analizGovde').innerHTML = analizGovde(a);
}

function kipSec(kip, gun) {
  state.analizKip = kip;
  document.querySelectorAll('#analizKip button').forEach((b) => {
    const acik = b.dataset.kip === kip;
    b.classList.toggle('on', acik);
    b.setAttribute('aria-selected', String(acik));
  });
  // Istenen gun baska bir ayda olabilir: once ay secilip gun listesi
  // yeniden kurulmazsa secim sessizce dusuyordu.
  if (kip === 'gun' && gun && (state.analizIndex || []).includes(gun)) {
    gunListesiKur($('#analizAy'), $('#analizGun'), state.analizIndex, '', gun);
  }
  drawAnaliz();
}

/* Sayfa ici hizli gecis: akis 4-5 ekran asagida kaliyor, manset de
   geri donulecek yer. Dugme bulundugun yere gore yon degistirir. */
/* Yapiskan baslik yuksekligi cihaza gore degisiyor (masaustu ~107,
   telefon ~74). Suzgec cubugunun ve cipa hedeflerinin bu olcuye gore
   hizalanmasi icin olcup degiskene yaziyoruz. */
/* Kartin her yeri tiklanabilir olsun: baslik ya da gorsele isabet
   ettirmek zorunda kalmak, ozellikle telefonda yoruyor. Baglantilar,
   dugmeler ve metin secimi haric tutulur. */
function kurKartTiklama() {
  document.addEventListener('click', (ev) => {
    if (ev.target.closest('a,button,input,select,textarea,label,summary')) return;
    const kart = ev.target.closest('.card[data-ic]');
    if (!kart) return;
    if (String(getSelection())) return;
    location.href = kart.dataset.ic;
  });
}

function olcBaslik() {
  const h = document.querySelector('header.top');
  if (!h) return;
  const yaz = () => document.documentElement.style.setProperty(
    '--bh', Math.round(h.getBoundingClientRect().height) + 'px');
  yaz();
  if (window.ResizeObserver) new ResizeObserver(yaz).observe(h);
  else addEventListener('resize', yaz);
}

/* Sayfa acik birakiliyor ve gun icinde uc dort tarama daha yapiliyor;
   acik sekme eski analizi gostermeye devam ediyordu. Yayindaki verinin
   damgasini periyodik olarak yokluyoruz (HEAD istegi, govde indirilmez)
   ve degistiyse gorunur bir "yenile" dugmesi cikariyoruz. Sayfayi kendi
   basina yenilemiyoruz: okurken altindan degismesi daha kotu. */
const TAZELIK_ARALIK = 180000;      // 3 dakika

function kurTazelik() {
  const dugme = document.getElementById('tazele');
  if (!dugme) return;
  let damga = null;
  const damgaAl = async () => {
    const r = await fetch('data/latest.json?t=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
    return r.headers.get('etag') || r.headers.get('last-modified') || null;
  };
  const bak = async () => {
    if (document.hidden || !dugme.hidden) return;
    try {
      const yeni = await damgaAl();
      if (!yeni) return;
      if (damga === null) { damga = yeni; return; }
      if (yeni !== damga) dugme.hidden = false;
    } catch (e) { /* ağ yoksa sessiz geç */ }
  };
  dugme.addEventListener('click', () => location.reload());
  bak();
  setInterval(bak, TAZELIK_ARALIK);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) bak(); });
}

function kurFab() {
  const fab = document.getElementById('fab');
  if (!fab) return;
  const akis = () => document.getElementById('akisBasi');
  const guncelle = () => {
    const gundem = !document.getElementById('view-gundem').hidden;
    const hedef = akis();
    if (!gundem || !hedef) { fab.classList.remove('gorunur'); return; }
    // Akisin basligi ekranin ust dortte birini gectiyse artik akistayiz.
    // (Sabit piksel esigi, cipa hizalamasiyla kil payi uyusmuyordu.)
    const hedefUst = hedef.getBoundingClientRect().top + scrollY;
    const akista = scrollY + innerHeight * 0.4 >= hedefUst;
    fab.textContent = akista ? '↑ Başa dön' : '↓ Tüm gelişmeler';
    fab.dataset.yon = akista ? 'bas' : 'akis';
    fab.classList.toggle('gorunur', scrollY > 400);
  };
  fab.addEventListener('click', () => {
    if (fab.dataset.yon === 'bas') scrollTo({ top: 0, behavior: 'smooth' });
    else akis()?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  addEventListener('scroll', guncelle, { passive: true });
  document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => setTimeout(guncelle, 60)));
  guncelle();
}

const UYARI_DUZEY = { 'yüksek': 'kritik', 'orta': 'alan' };

function renderUyari() {
  const u = state.uyari;
  const serit = $('#uyariSerit');
  if (!serit) return;
  const bugun = new Date().toISOString().slice(0, 10);
  const liste = (u && u.gun === bugun ? u.uyarilar : []) || [];
  if (!liste.length) { serit.innerHTML = ''; return; }
  const kapali = LS.get('bhm.uyariKapali', '') === (u.olusturma || u.gun);
  if (kapali) { serit.innerHTML = ''; return; }
  // Şerit bir uyarı listesi, analizin kendisi değil: her madde tek satır.
  // 18 Eylül'de altı uyarı birden düştü ve tam metinleriyle basılınca
  // manşeti tamamen gömdü. Ayrıntı ve dayanak kayıtlar Analiz sekmesinde.
  const UST = 3;
  const gosterilen = liste.slice(0, UST);
  serit.innerHTML = `<div class="uyari-serit">
    <div class="us-ust">
      <span class="eyebrow" style="--c:var(--accent)">İzlediğimiz dosyalar</span>
      <span class="mono">${esc(liste.length)} kayıt · ${esc(u.gun)}</span>
      <button type="button" class="us-kapat" title="Bugünlük gizle">×</button>
    </div>
    <p class="us-aciklama">Takip listesinde hareket eden ve güncelleme beklediğimiz dosyalar.
      Günün kayıtları içinde izleme kurallarından birine takılanlar — etiketin üstüne
      gelince hangi kural olduğunu görürsün.</p>
    <ul>${gosterilen.map((x) => `<li>
      <span class="tag ${UYARI_DUZEY[x.duzey] || ''}"${x.neden ? ` title="${esc(x.neden)}"` : ''}>${esc(x.tur)}</span>
      <b>${esc(x.baslik)}</b>
      ${x.not ? `<span class="us-not">${esc(kisaltMetin(refsiz(x.not), 150))}</span>` : ''}
    </li>`).join('')}</ul>
    <a class="us-tumu" href="#analiz">${liste.length > UST
      ? `+${liste.length - UST} tanesi daha var · günün analizine git →`
      : 'günün analizine git →'}</a>
  </div>`;
  serit.querySelector('.us-tumu').addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector('nav.tabs button[data-view="analiz"]').click();
  });
  serit.querySelector('.us-kapat').addEventListener('click', () => {
    LS.set('bhm.uyariKapali', u.olusturma || u.gun);
    serit.innerHTML = '';
  });
}

function renderAnalizOzet() {
  const a = state.analiz;
  const kutu = $('#analizOzet');          // manşet yeniden çizilirse kaybolur
  if (!a || !kutu) return;
  kutu.innerHTML = `<a class="analiz-ozet" href="#analiz">
    <span class="eyebrow" style="--c:var(--deep)">Günün analizi</span>
    <b>${esc(a.baslik)}</b>
    <p>${esc(refsiz(a.brifing))}</p>
    <span class="btn ana">Analizin tamamı →</span></a>`;
  kutu.querySelector('.analiz-ozet').addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector('nav.tabs button[data-view="analiz"]').click();
  });
}


/* ---------------------------------------------------------------- dosyam */
function drawDosyam() {
  const rows = Object.values(state.dosya).sort((a, b) => (a.tarih < b.tarih ? 1 : -1));
  $('#dcount').textContent = `${rows.length} kayıt`;
  if (!rows.length) {
    $('#dosyaListe').innerHTML = `<div class="empty">Dosyan boş. Akıştaki kayıtların
      sağındaki ☆ işaretine basarak buraya ekleyebilirsin; kayıtlar bu tarayıcıda saklanır.</div>`;
    return;
  }
  $('#dosyaListe').innerHTML = `<div class="list">${rows.map((it) => `<article class="card">
    <div class="govde"><div class="meta">
      <span class="src" style="--c:${RC[it.bolge] || 'var(--petrol)'}">${esc(it.kaynak)}</span>
      <span>${esc(it.bolge)}${it.kategori ? ' · ' + esc(it.kategori) : ''}</span>
      <span class="mono">${fullFmt.format(new Date(it.tarih))}</span>
      ${yildiz(it)}</div>
      <h3><a href="${it.k ? `haber.html?k=${encodeURIComponent(it.k)}` : esc(it.url)}">${esc(it.baslik)}</a></h3>
      <p class="kaynak-baglanti"><a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.url)}</a></p>
    </div></article>`).join('')}</div>`;
}

function dosyaMetni(bicim) {
  const rows = Object.values(state.dosya).sort((a, b) => (a.tarih < b.tarih ? 1 : -1));
  const gun = new Date().toLocaleDateString('tr-TR');
  if (bicim === 'csv') {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return ['tarih,bolge,kategori,kaynak,baslik,url',
      ...rows.map((r) => [r.tarih, r.bolge, r.kategori, r.kaynak, r.baslik, r.url].map(q).join(','))].join('\n');
  }
  return [`# Gündem Takip — dosya (${gun})`, '',
    ...rows.map((r) => `- **${r.baslik}**  \n  ${r.kaynak} · ${r.bolge}${r.kategori ? ' · ' + r.kategori : ''} · ${new Date(r.tarih).toLocaleString('tr-TR')}  \n  ${r.url}`),
    '', `_${rows.length} kayıt · Brüksel Hukuk Merkezi Gündem Takip_`].join('\n');
}

/* ----------------------------------------------------------------- arşiv */
async function drawArchive() {
  const day = $('#gun').value;
  if (!day) { $('#arsivFeed').innerHTML = `<div class="empty">Henüz arşiv kaydı yok.</div>`; return; }
  const d = await getJSON(`data/archive/${day}.json`, { haberler: [] });
  const rows = (d.haberler || []).slice().sort((a, b) => b.puan - a.puan);
  $('#acount').textContent = `${rows.length} kayıt`;
  renderFeed($('#arsivFeed'), rows, 0);
}

/* ------------------------------------------------------------------- init */
(async function init() {
  const [latest, meta, feeds, index, health, surum, analiz, analizIndex,
         sentez, sentezIndex, uyari, birincil, analizDurum, takip] = await Promise.all([
    getJSON('data/latest.json', { haberler: [], istatistik: {}, olusturma: null }),
    getJSON('data/sources.json', { sources: [], themes: [] }),
    getJSON('data/feeds.json', {}),
    getJSON('data/archive-index.json', []),
    getJSON('data/health.json', {}),
    getJSON('data/surum.json', null),
    getJSON('data/analiz-latest.json', null),
    getJSON('data/analiz-index.json', []),
    getJSON('data/sentez-latest.json', null),
    getJSON('data/sentez-index.json', []),
    getJSON('data/uyari-son.json', null),
    getJSON('data/birincil-latest.json', null),
    getJSON('data/analiz-durum.json', null),
    getJSON('data/takip.json', { maddeler: [] }),
  ]);
  state.takip = takip.maddeler || [];
  state.tumItems = latest.haberler || [];
  state.stats = latest.istatistik || {};
  state.sources = meta.sources || [];
  state.themes = meta.themes || [];
  state.feeds = feeds || {};
  state.kumeler = latest.kumeler || {};
  state.health = health || {};
  state.dosya = LS.get('bhm.dosya', {}) || {};
  state.analiz = analiz;
  state.sentez = sentez;
  state.uyari = uyari;
  // birincil belgeler itemid ile aranacak: analiz notlari o kimlikle geliyor
  state.analizDurum = analizDurum;
  state.birincil = Object.fromEntries(((birincil || {}).belgeler || []).map((b) => [b.itemid, b]));
  state.analizKip = 'gun';
  state.ceviri = LS.get('bhm.ceviri', true) !== false;
  ceviriSuz();                 // tercih okunduktan SONRA: önce çağrılırsa
                               // state.ceviri henüz undefined ve süzgeç boş geçiyor
  const cChip = $('#ceviriChip');
  cChip.setAttribute('aria-pressed', String(state.ceviri));
  cChip.addEventListener('click', () => {
    state.ceviri = !state.ceviri;
    LS.set('bhm.ceviri', state.ceviri);
    cChip.setAttribute('aria-pressed', String(state.ceviri));
    cChip.textContent = state.ceviri ? 'Türkçe' : 'Özgün dil';
    state.shown = PAGE;
    ceviriSuz();
    draw(); renderLead(); renderAnalizOzet(); renderRegions(); durumYaz(); chipSayilariYaz();
  });
  cChip.textContent = state.ceviri ? 'Türkçe' : 'Özgün dil';
  state.analizIndex = analizIndex || [];
  state.sentezIndex = sentezIndex || [];
  $('#analizAy').innerHTML = aySecenekleri(state.analizIndex, 'analiz yok');
  gunListesiKur($('#analizAy'), $('#analizGun'), state.analizIndex);
  $('#analizAy').addEventListener('change', () => {
    gunListesiKur($('#analizAy'), $('#analizGun'), state.analizIndex);
    drawAnaliz();
  });
  $('#analizGun').addEventListener('change', drawAnaliz);
  $('#sentezAy').innerHTML = aySecenekleri(state.sentezIndex, 'sentez yok');
  gunListesiKur($('#sentezAy'), $('#sentezGun'), state.sentezIndex, ' haftası');
  $('#sentezAy').addEventListener('change', () => {
    gunListesiKur($('#sentezAy'), $('#sentezGun'), state.sentezIndex, ' haftası');
    drawAnaliz();
  });
  $('#sentezGun').addEventListener('change', drawAnaliz);
  document.querySelectorAll('#analizKip button').forEach((b) => {
    b.addEventListener('click', () => kipSec(b.dataset.kip));
  });

  // son ziyaretten beri gelen kayıtlar
  state.sonZiyaret = LS.get('bhm.sonZiyaret', 0) || 0;
  state.yeni = state.sonZiyaret
    ? state.items.filter((i) => new Date(i.tarih).getTime() > state.sonZiyaret).length : 0;
  LS.set('bhm.sonZiyaret', Date.now());

  const dn = Object.keys(state.dosya).length;
  const dtab = document.querySelector('nav.tabs button[data-view="dosyam"]');
  if (dtab && dn) dtab.textContent = `Dosyam (${dn})`;

  // durum
  const ts = latest.olusturma ? new Date(latest.olusturma) : null;
  const hrs = ts ? (Date.now() - ts.getTime()) / 36e5 : 999;
  state.taramaZamani = ts;
  durumYaz();
  if (hrs > 8) $('.dot').classList.add('stale');
  $('#footTime').textContent = ts ? fullFmt.format(ts) : '—';
  $('#footSrc').textContent = state.stats.kaynak ?? state.sources.length;
  $('#footFeed').textContent = state.stats.akisVeriVeren ?? 0;
  if (surum && surum.damga) {
    const el = $('#footSurum');
    if (el) el.textContent = ` · paket ${surum.damga}`;
  }
  $('#stats').innerHTML = statTiles(state.stats);
  $('#pencere').textContent = $('#pencere2').textContent = state.stats.pencereGun || 21;
  renderLead();
  renderUyari();
  renderAnalizOzet();
  olcBaslik();
  kurKartTiklama();
  kurFab();
  kurTazelik();
  renderRegions();

  // bölge çipleri
  const regions = Object.keys(RC).filter((r) => state.sources.some((s) => s.bolge === r));
  const chips = ['', ...regions].map((r) => `<button class="chip" data-r="${esc(r)}" aria-pressed="${r === '' ? 'true' : 'false'}" style="--c:${RC[r] || 'var(--ink-3)'}">${r ? `<span class="pin"></span>${esc(r)}` : 'Tümü'}<span class="muted mono">${r ? state.items.filter((i) => i.bolge === r).length : state.items.length}</span></button>`).join('');
  $('#bolgeChips').insertAdjacentHTML('afterbegin', chips);
  $('#bolgeChips').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip'); if (!btn) return;
    state.region = btn.dataset.r; state.shown = PAGE;
    $('#bolgeChips').querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === btn)));
    draw();
  });

  // seçimler
  $('#tema').innerHTML = '<option value="">Tüm temalar</option>' + state.themes.map((t) => `<option value="${esc(t.id)}">${esc(t.ad)}</option>`).join('');
  fillSelect($('#sbolge'), state.sources.map((s) => s.bolge), 'Tüm bölgeler');
  fillSelect($('#skategori'), state.sources.map((s) => s.kategori), 'Tüm kategoriler');
  fillSelect($('#ssiklik'), state.sources.map((s) => s.siklik), 'Tüm tarama sıklıkları');
  $('#gun').innerHTML = (index || []).slice().reverse().map((d) => `<option>${esc(d)}</option>`).join('');

  fillSelect($('#feedSource'), state.tumItems.map(s => s.kaynak), 'Tüm kaynaklar');
  $('#filterToggle').addEventListener('click', () => {
    const open = $('#filterPanel').hidden;
    $('#filterPanel').hidden = !open;
    $('#filterToggle').setAttribute('aria-expanded', String(open));
  });
  $('#activeFilters').addEventListener('click', e => {
    const b = e.target.closest('[data-clear]'); if (!b) return;
    if (b.dataset.clear === 'region') clearRegion(); else $('#' + b.dataset.clear).value = '';
    state.shown = PAGE; draw();
  });
  $('#resetFilters').addEventListener('click', () => {
    filterIds.forEach(id => $('#' + id).value = ''); $('#q').value = ''; $('#sirala').value = 'tarih';
    clearRegion(); state.shown = PAGE; draw();
  });
  ['#q', '#tema', '#oncelik', '#tip', '#sirala', '#period', '#feedSource', '#savedOnly'].forEach((s) => $(s).addEventListener('input', () => { state.shown = PAGE; draw(); }));
  ['#sq', '#sbolge', '#skategori', '#ssiklik', '#srss'].forEach((s) => $(s).addEventListener('input', drawSources));
  $('#gun').addEventListener('change', drawArchive);

  // dosyama ekle / çıkar
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.yildiz');
    if (!btn) return;
    e.preventDefault();
    const key = btn.dataset.k;
    const it = state.items.find((x) => x.k === key) || state.dosya[key];
    if (it) dosyaKaydet(it, !state.dosya[key]);
  });
  $('#dMd').addEventListener('click', () => indir(
    `bhm-dosya-${new Date().toISOString().slice(0, 10)}.md`, dosyaMetni('md'), 'text/markdown'));
  $('#dCsv').addEventListener('click', () => indir(
    `bhm-dosya-${new Date().toISOString().slice(0, 10)}.csv`, dosyaMetni('csv'), 'text/csv'));
  $('#dTemizle').addEventListener('click', () => {
    if (!confirm('Dosyadaki tüm kayıtlar silinsin mi?')) return;
    state.dosya = {};
    LS.set('bhm.dosya', state.dosya);
    const tab = document.querySelector('nav.tabs button[data-view="dosyam"]');
    if (tab) tab.textContent = 'Dosyam';
    drawDosyam();
  });

  // sekmeler
  document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('nav.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    VIEWS.forEach((v) => { $('#view-' + v).hidden = v !== b.dataset.view; });
    $('#view-haber').hidden = true;
    if (location.hash.startsWith('#k=')) history.replaceState(null, '', location.pathname);
    if (b.dataset.view === 'kaynaklar') drawSources();
    if (b.dataset.view === 'arsiv') drawArchive();
    if (b.dataset.view === 'dosyam') drawDosyam();
    if (b.dataset.view === 'analiz') drawAnaliz();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));

  // Marka adına tıklayınca Gündem'e dön. Tek sayfa olduğu için sayfayı
  // yeniden yüklemek yerine sekmeyi değiştiriyoruz; kayıt görünümü açıksa
  // (#k=…) hash temizleniyor ve sekme düğmesi onu kapatıyor.
  const marka = $('#marka');
  if (marka) marka.addEventListener('click', (e) => {
    e.preventDefault();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    document.querySelector('nav.tabs button[data-view="gundem"]').click();
  });

  // paket kipi: #k=<anahtar> ile kayıt sayfası aynı dosyada açılır
  const VIEWS = ['gundem', 'analiz', 'kaynaklar', 'arsiv', 'dosyam', 'hakkinda'];
  function route() {
    const m = location.hash.match(/^#k=(.+)$/);
    const box = $('#view-haber');
    VIEWS.forEach((v) => { $('#view-' + v).hidden = !!m || v !== 'gundem'; });
    box.hidden = !m;
    document.querySelectorAll('nav.tabs button').forEach((b) => b.setAttribute('aria-selected', String(!m && b.dataset.view === 'gundem')));
    if (m) {
      window.renderHaber(box, decodeURIComponent(m[1]));
      window.scrollTo({ top: 0 });
    } else {
      document.title = 'Gündem Takip — Brüksel Hukuk Merkezi';
    }
  }
  window.addEventListener('hashchange', route);

  const params = new URLSearchParams(location.search);
  if (params.get('q')) $('#q').value = params.get('q');
  const hash = location.hash.replace('#', '');
  if (['kaynaklar', 'arsiv', 'hakkinda'].includes(hash)) {
    const tab = document.querySelector(`nav.tabs button[data-view="${hash}"]`);
    if (tab) tab.click();
  }

  draw();
  if (location.hash.startsWith('#k=')) route();
})();
