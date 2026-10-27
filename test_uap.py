import unittest
from uap_collect import metadata_objects,normalize_case,locate
class UAPTests(unittest.TestCase):
 def test_complete_objects_with_missing_comma(self):
  rows,defects=metadata_objects('[{"naId":1}\n{"naId":2}]');self.assertEqual(len(rows),2);self.assertEqual(defects,1)
  with self.assertRaises(ValueError):metadata_objects('[{"naId":bad}]')
 def case(self):return {'naId':1,'levelOfDescription':'fileUnit','useRestriction':{'status':'Unrestricted'},'title':'Seattle, Washington, June 1947','coverageStartDate':{'logicalDate':'1947-06-01','month':6,'year':1947},'coverageEndDate':{'logicalDate':'1947-06-30','month':6,'year':1947}}
 def test_case_period_is_not_sighting_time(self):
  e=normalize_case(self.case(),{});self.assertEqual(e['timeRole'],'case_reference_period');self.assertEqual(e['timePrecision'],'month');self.assertFalse(e['temporalCorrelationEligible']);self.assertNotIn('lat',e);self.assertEqual(e['status'],'Insufficient data')
 def test_only_city_reference_point(self):
  index={('seattle','WA'):{'5809844':{'lat':47.6,'lon':-122.3,'geonamesId':'5809844'}}};e=normalize_case(self.case(),index);self.assertEqual(e['coordinateRole'],'observer');self.assertFalse(e['spatialCorrelationEligible']);self.assertEqual(e['lat'],47.6)
  index[('seattle','WA')]['other']={'lat':0,'lon':0};self.assertIsNone(locate(self.case()['title'],index))
 def test_title_month_is_explicit_reference(self):
  r=self.case();del r['coverageStartDate'];del r['coverageEndDate'];e=normalize_case(r,{});self.assertEqual(e['timeSource'],'Month/year explicitly stated in NARA catalog title');self.assertEqual(e['intervalEnd'],'1947-06-30T23:59:59Z')
 def test_publication_not_used(self):
  r=self.case();r['title']='Undated case';r.pop('coverageStartDate');r.pop('coverageEndDate');r['inclusiveStartDate']={'logicalDate':'2026-01-01'};self.assertIsNone(normalize_case(r,{}))
if __name__=='__main__':unittest.main()
