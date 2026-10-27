import unittest
from catalogs import gcn,tgf
class CatalogTests(unittest.TestCase):
 def row(self,cells):return '<tr>'+''.join('<td>'+c+'</td>' for c in cells)+'</tr>'
 def test_calet_no_false_location(self):
  row=self.row(['123','26/10/25','09:12:36.54','48.29','40-230','1 1 1','LC','trigger'])
  events=gcn('<table>'+row+row+'</table>','CALET','https://gcn.gsfc.nasa.gov/calet_triggers.html')
  self.assertEqual(len(events),1);self.assertEqual(events[0]['noticeCount'],2);self.assertEqual(events[0]['frame'],'space');self.assertNotIn('lat',events[0]);self.assertEqual(events[0]['status'],'Insufficient data')
 def test_fermi_sky_not_earth(self):
  row=self.row(['456','26/10/25','09:12:36.54','GBM Final Position','129.15','7.03','3.84','likely GRB'])
  e=gcn(row,'Fermi','https://gcn.gsfc.nasa.gov/fermi_grbs.html')[0]
  self.assertEqual(e['frame'],'sky');self.assertEqual(e['raDegrees'],129.15);self.assertNotIn('lon',e)
 def test_tgf_spacecraft_not_source(self):
  e=tgf('trigger_name,trigger_time,trigger_type,geo_lat,geo_long\nbn1,60000,TGF,30,60\n','https://example.com')[0]
  self.assertEqual(e['frame'],'space');self.assertNotIn('lat',e);self.assertTrue(e['time'].startswith('2023-02-25'))
 def test_prelaunch_calet_excluded(self):
  row=self.row(['123','05/12/19','04:44:51.52','1','40-230','1 1 1','LC','trigger'])
  self.assertEqual(gcn(row,'CALET','https://example.com'),[])
 def test_daily_rows_not_triggers(self):self.assertEqual(gcn(self.row(['20261025','2026-10-25','00:00:00','rate','x','x','x','daily']),'CALET','https://example.com'),[])
if __name__=='__main__':unittest.main()
