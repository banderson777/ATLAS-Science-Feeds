import unittest,json
from pathlib import Path
from launch_collect import normalize
from official_uap_collect import period
class LaunchTests(unittest.TestCase):
 def test_data(self):
  x=json.loads(Path('public/launches.json').read_text());self.assertEqual(len(x['events']),100);self.assertEqual(len({e['id'] for e in x['events']}),100)
  for e in x['events']:self.assertEqual(e['coordinateRole'],'source');self.assertIn(e['launchStatus'],['Launch Successful','Launch Failure']);self.assertTrue(-90<=e['lat']<=90)
 def test_not_scheduled(self):self.assertIsNone(normalize({'status':{'id':1}},'now'))
 def test_implausible_uap(self):self.assertIsNone(period('5/24/2962'))
if __name__=='__main__':unittest.main()
