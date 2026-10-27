import unittest,json
from pathlib import Path
from official_uap_collect import period
class OfficialUAPTests(unittest.TestCase):
 def test_precision(self):
  self.assertEqual(period('October, 2023')[1],'2023-10-31T23:59:59Z')
  self.assertEqual(period('2020')[2],'year')
  self.assertIsNone(period('Late 2025'));self.assertIsNone(period('March, April 2010'));self.assertIsNone(period('2/30/2020'))
 def test_snapshot(self):
  data=json.loads(Path('public/uap-sources.json').read_text())
  for name,n in [('DoW PURSUE',478),('AARO',8)]:
   s=data['sources'][name];self.assertEqual(len(s['documents']),n)
   self.assertEqual(len({e['id'] for e in s['events']}),len(s['events']))
   self.assertTrue(all(not e['temporalCorrelationEligible'] and not e['spatialCorrelationEligible'] for e in s['events']))
   self.assertTrue(all(e['timeRole']=='document_incident_reference_period' for e in s['events']))
   self.assertTrue(all(e['locationPrecision']=='city reference point' for e in s['events'] if e.get('lat') is not None))
if __name__=='__main__':unittest.main()
