#!/usr/bin/env python3
"""Codex okuma paketi ve sonuc aktarimi. Model/API cagrisi yapmaz."""
from __future__ import annotations
import argparse
import copy
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import analiz
import ceviri
import sentez

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
WORK = ROOT / '.gundem-work'


def oku(p):
    return json.loads(p.read_text(encoding='utf-8'))


def yaz(p, d):
    p.parent.mkdir(parents=True, exist_ok=True)
    temp = p.with_suffix(p.suffix + '.tmp')
    temp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
    temp.replace(p)


def dogrula(d, s, yol='$'):
    tipler = {'object': dict, 'array': list, 'string': str, 'integer': int,
              'number': (int, float), 'boolean': bool, 'null': type(None)}
    if 'type' in s and not isinstance(d, tipler[s['type']]):
        raise ValueError(f'{yol}: tip uyusmuyor')
    if 'enum' in s and d not in s['enum']:
        raise ValueError(f'{yol}: gecersiz deger')
    if isinstance(d, dict):
        if set(s.get('required', [])) - d.keys():
            raise ValueError(f'{yol}: gerekli alan eksik')
        props = s.get('properties', {})
        if s.get('additionalProperties') is False and d.keys() - props.keys():
            raise ValueError(f'{yol}: tanimsiz alan')
        for k, v in d.items():
            if k in props:
                dogrula(v, props[k], yol + '.' + k)
    if isinstance(d, list):
        if len(d) > s.get('maxItems', float('inf')):
            raise ValueError(f'{yol}: fazla oge')
        for i, v in enumerate(d):
            dogrula(v, s.get('items', {}), f'{yol}[{i}]')
    if isinstance(d, str) and len(d) > s.get('maxLength', float('inf')):
        raise ValueError(f'{yol}: metin fazla uzun')


def referanslar(d, keys):
    if isinstance(d, dict):
        if 'kayitlar' in d and set(d['kayitlar']) - keys:
            raise ValueError('Bilinmeyen kaynak anahtari')
        for v in d.values():
            referanslar(v, keys)
    elif isinstance(d, list):
        for v in d:
            referanslar(v, keys)


def hazirla(gun):
    latest = oku(DATA / 'latest.json')
    cache = oku(DATA / 'ceviri.json')
    pencere = analiz.pencere_basi(gun)
    secilen = analiz.kayitlari_sec(latest['haberler'], gun, 45, pencere)
    takip = analiz.takip_oku()
    paket = {
        'gun': gun, 'tarama_zamani': latest['olusturma'],
        'takip_hash': hashlib.sha256((DATA / 'takip.json').read_bytes()).hexdigest(),
        'kayitlar': secilen, 'takip': takip,
        'sistem': analiz.SISTEM, 'sema': analiz.SEMA,
        'istem': analiz.istem_yap(secilen, latest.get('kumeler', {}), gun, True,
            gecmis=analiz.gecmis_ozeti(gun), takip=analiz.takip_ozeti(takip),
            birincil=analiz.birincil_blogu(), pencere=pencere),
        'ceviri_sistem': ceviri.SISTEM,
        'ceviri_bekleyen': [h for h in latest['haberler']
            if (not cache.get(h['k']) or cache[h['k']].get('cevrilemedi'))
            and ceviri.dil_tahmini(h['baslik'] + ' ' + h.get('ozet', '')) != 'tr'],
    }
    yaz(WORK / 'paket.json', paket)
    (WORK / 'okuma.txt').write_text(paket['sistem'] + '\n\n' + paket['istem'], encoding='utf-8')
    if datetime.fromisoformat(gun).weekday() == 6:
        gunler = sentez.gunluk_analizler(gun, 7)
        if len(gunler) >= 3:
            yaz(WORK / 'hafta.json', {'gunler': gunler, 'sistem': sentez.SISTEM,
                'sema': sentez.SEMA, 'istem': sentez.istem_yap(gunler,
                sentez.takip_blogu(), gunler[0]['gun'], gun)})
    print(f'{WORK}/paket.json: {len(secilen)} analiz, {len(paket["ceviri_bekleyen"])} ceviri kaydi')


def aktar(dosya, gun, kontrol):
    p = oku(WORK / 'paket.json')
    if p['gun'] != gun:
        raise ValueError('Paket tarihi uyusmuyor')
    if hashlib.sha256((DATA / 'takip.json').read_bytes()).hexdigest() != p['takip_hash']:
        raise ValueError('Takip listesi degisti; paketi yeniden hazirla')
    hedef = DATA / 'analiz' / f'{gun}.json'
    if hedef.exists():
        raise ValueError('Gunun analizi zaten var; uzerine yazilmadi')
    d = oku(dosya)
    dogrula(d, analiz.SEMA)
    referanslar(d, {h['k'] for h in p['kayitlar']})
    ids = {m['id'] for m in p['takip']['maddeler'] if m.get('durum') == 'açık'}
    verilen = [s['id'] for s in d['sureklilik']]
    if set(verilen) != ids or len(verilen) != len(ids):
        raise ValueError('Her acik takip maddesi tam bir kez degerlendirilmeli')
    if len(d['one_cikanlar']) > 6 or len(d['yeni_takip']) > 4 or len(d['dosya_derinlesmesi']) > 1:
        raise ValueError('Bolum siniri asildi')
    if kontrol:
        print('Analiz semasi, kaynaklar ve takip kapsamı gecerli; dosya yazilmadi')
        return
    d.update(gun=gun, olusturma=datetime.now(timezone.utc).isoformat(timespec='minutes'),
        model='Codex', arka_uc='codex-sohbet', kayit_sayisi=len(p['kayitlar']),
        kullanilan_kayitlar=[h['k'] for h in p['kayitlar']],
        uyari='Kaynaklara dayalı yapay zekâ değerlendirmesidir; hukuki tavsiye değildir.',
        denetim_yontemi='Codex kaynak karsilastirmasi; bagimsiz ikinci model degil')
    takip = analiz.takip_guncelle(copy.deepcopy(p['takip']), d, gun)
    d['takip_acik'] = [{k: m.get(k, '') for k in ('id', 'baslik', 'alan', 'acildi', 'son_hareket')}
                       | {'hareket_sayisi': len(m.get('gelismeler', []))}
                       for m in takip['maddeler'] if m.get('durum') == 'açık']
    yaz(hedef, d)
    yaz(DATA / 'analiz-latest.json', d)
    yaz(DATA / 'analiz-index.json', sorted((x.stem for x in hedef.parent.glob('*.json')), reverse=True))
    analiz.durum_yaz(gun, 'tamam', 'Codex sohbetinde kaynaklarla denetlendi')
    print('Analiz ve takip kaydedildi')


def ceviri_aktar(dosya):
    kaynaklar = {h['k']: h for h in oku(DATA / 'latest.json')['haberler']}
    yeni = oku(dosya)
    cache = oku(DATA / 'ceviri.json')
    if not isinstance(yeni, dict):
        raise ValueError('Ceviri anahtar -> {dil, baslik, ozet} nesnesi olmali')
    for k, v in yeni.items():
        if k not in kaynaklar or not isinstance(v, dict):
            raise ValueError('Gecersiz ceviri kaydi')
        if not all(isinstance(v.get(a), str) for a in ('dil', 'baslik', 'ozet')):
            raise ValueError('Ceviride dil, baslik ve ozet gerekli')
        if v['dil'] == 'tr':
            if v['baslik'] != kaynaklar[k]['baslik'] or v['ozet'] != kaynaklar[k].get('ozet', ''):
                raise ValueError('Turkce kayit ozgun metni korumali')
            continue
        b, o = ceviri.dogrula(kaynaklar[k], v['baslik'], v['ozet'])
        if not b or b != v['baslik'] or o != v['ozet']:
            raise ValueError(f'Ceviri kalite kontrolu: {k}')
    cache.update(yeni)
    (DATA / 'ceviri.json').write_text(json.dumps(cache, ensure_ascii=False, indent=0, sort_keys=True), encoding='utf-8')
    print(f'{len(yeni)} ceviri kaydedildi')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('islem', choices=['hazirla', 'analiz-aktar', 'ceviri-aktar', 'ceviri-uygula', 'sentez-aktar'])
    ap.add_argument('--gun', default=datetime.now(ZoneInfo('Europe/Brussels')).date().isoformat())
    ap.add_argument('--dosya', type=Path)
    ap.add_argument('--kontrol', action='store_true')
    a = ap.parse_args()
    if a.islem == 'hazirla':
        hazirla(a.gun)
    elif a.islem == 'analiz-aktar':
        aktar(a.dosya, a.gun, a.kontrol)
    elif a.islem == 'ceviri-aktar':
        ceviri_aktar(a.dosya)
    elif a.islem == 'ceviri-uygula':
        ceviri.yaz(oku(DATA / 'latest.json'), DATA / 'latest.json', oku(DATA / 'ceviri.json'))
    elif a.islem == 'sentez-aktar':
        h = oku(WORK / 'hafta.json')
        hedef = DATA / 'sentez' / f'{a.gun}.json'
        if hedef.exists():
            raise ValueError('Sentez zaten var')
        d = oku(a.dosya)
        dogrula(d, sentez.SEMA)
        d.update(baslangic=h['gunler'][0]['gun'], bitis=a.gun,
            gun_sayisi=len(h['gunler']), kullanilan_gunler=[g['gun'] for g in h['gunler']],
            olusturma=datetime.now(timezone.utc).isoformat(timespec='minutes'),
            model='Codex', arka_uc='codex-sohbet', uyari='Hukuki tavsiye değildir.')
        yaz(hedef, d)
        yaz(DATA / 'sentez-latest.json', d)
        yaz(DATA / 'sentez-index.json', sorted((x.stem for x in hedef.parent.glob('*.json')), reverse=True))


if __name__ == '__main__':
    main()
