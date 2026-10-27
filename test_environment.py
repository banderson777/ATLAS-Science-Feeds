import unittest,json
from pathlib import Path
import environment_collect as c
class EnvironmentTests(unittest.TestCase):
 def test_snapshot(self):
  data=json.loads(Path('public/environment.json').read_text())
  for name,s in data['sources'].items():
   self.assertTrue(s['events'],name)
   self.assertEqual(len({e['id'] for e in s['events']}),len(s['events']))
   for e in s['events']:
    self.assertIn(e['evidenceKind'],['catalog event','measurement','model estimate'])
    if e['analysisRole']=='environmental context':self.assertFalse(e['temporalCorrelationEligible'])
 def test_kp_has_no_point(self):
  e=c.kp_events([{'time_tag':'2026-10-20 00:00:00','Kp':3,'station_count':8}])[0]
  self.assertIsNone(e.get('lat'));self.assertEqual(e['type'],'Magnetic / plasma')
 def test_gnss_offset(self):
  text='site YYMMMDD _latitude(deg) _longitude(deg) _e0(m) __east(m) ____n0(m) _north(m) u0(m) ____up(m) sig_e(m) sig_n(m) sig_u(m)\nTEST 26OCT01 1 2 10 .99 20 .1 30 .1 .001 .001 .002\nTEST 26OCT02 1 2 11 .01 20 .1 30 .1 .001 .001 .002'
  rows=c.gnss_events(text,'TEST');self.assertAlmostEqual(rows[1]['positionChangeMm']['east'],20)
if __name__=='__main__':unittest.main()
