import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import analiz

class SelectionTests(unittest.TestCase):
    def record(self, key, title, source='Portal', score=99, cluster=None):
        return dict(k=key, baslik=title, kaynak=source, puan=score, kume=cluster, tarih='2026-12-04T06:00', kategori='', ozet='')

    @patch.object(analiz, 'takip_oku', return_value={'maddeler': []})
    def test_core_precedes_generic_and_source_is_capped(self, _):
        records = [self.record(str(i), 'Disarmament resolution') for i in range(14)]
        records += [self.record('core', 'Asylum detention ruling', 'Court', 1)]
        selected = analiz.kayitlari_sec(records, '2026-12-04', 45, '2026-12-03T07:51')
        self.assertEqual(selected[0]['k'], 'core')
        self.assertEqual(len(selected), 7)

    @patch.object(analiz, 'takip_oku', return_value={'maddeler': []})
    def test_duplicates_and_old_items_excluded(self, _):
        a=self.record('a','Asylum decision',cluster=1)
        b=self.record('b','Asylum decision',cluster=1)
        c=self.record('c','Older asylum decision'); c['tarih']='2026-11-01T10:00'
        self.assertEqual(len(analiz.kayitlari_sec([a,b,c], '2026-12-04',45,'2026-12-03T07:51')),1)

    def test_silence_does_not_close_case(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(analiz,'TAKIP',Path(tmp)/'takip.json'):
            data={'maddeler':[{'id':'t1','baslik':'Case','durum':'açık','acildi':'2026-09-01'}]}
            result=analiz.takip_guncelle(data,{},'2026-12-04')['maddeler'][0]
            self.assertEqual(result['durum'],'açık')
            self.assertTrue(result['kontrol_gerekli'])
            result=analiz.takip_guncelle(data,{'sureklilik':[{'id':'t1','durum':'kapandı','not':'Karar doğrulandı','kayitlar':[]}]},'2026-12-04')['maddeler'][0]
            self.assertEqual(result['durum'],'kapandı')

if __name__ == '__main__': unittest.main()
