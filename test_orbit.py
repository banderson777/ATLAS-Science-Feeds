import unittest,json
from pathlib import Path
from orbit_collect import reference,header
class OrbitTests(unittest.TestCase):
 def test_position(self):
  r=reference({'GEO_LAT':'11.05','GEO_LONG':'283.7','TRIGTIME':'814715748.208736'},'814715748','https://example.test/file')
  self.assertAlmostEqual(r['lon'],-76.3);self.assertEqual(r['lat'],11.05);self.assertIsNone(r['altitudeKm'])
  with self.assertRaises(ValueError):reference({'GEO_LAT':'11','GEO_LONG':'2','TRIGTIME':'10'},'20','x')
  with self.assertRaises(ValueError):header(b'not fits')
 def test_snapshot(self):
  d=json.loads(Path('public/catalogs.json').read_text());rows=d['sources']['Fermi GCN']['events'];located=[e for e in rows if e.get('orbitReference')];self.assertGreater(len(located),200)
  for e in located:self.assertNotEqual(e['frame'],'earth');self.assertNotIn('lat',e);self.assertTrue(-180<=e['orbitReference']['lon']<=180)
if __name__=='__main__':unittest.main()
