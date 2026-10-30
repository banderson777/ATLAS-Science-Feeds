import unittest,datetime as dt
import intl_uap_collect as c
class Parsing(unittest.TestCase):
 def test_occurrence_not_report_year(self):
  self.assertIsNone(c.occurrence_period('Informe resolución de casos 2025'))
  self.assertEqual(c.occurrence_period('28 de marzo de 2025')[0],dt.date(2025,3,28))
  self.assertEqual(c.occurrence_period('12/9/2019')[0].year,2019)
  self.assertIsNone(c.occurrence_period('31/2/2025'))
  self.assertIsNone(c.occurrence_period('10/1/25'))
  self.assertIsNone(c.occurrence_period('10/1/2025 y 12/1/2025'))
  self.assertEqual(c.occurrence_period('12 al 19/1/2025')[:2],(dt.date(2025,1,12),dt.date(2025,1,19)))
  self.assertEqual(c.occurrence_period('24-25 de abril 2013')[:2],(dt.date(2013,4,24),dt.date(2013,4,25)))
 def test_classification(self):
  self.assertEqual(c.outcome_chile('', 'Resuelto')[0],'unassessed')
  self.assertEqual(c.outcome_chile('La imagen corresponde a un insecto en vuelo.','Resuelto')[0],'explained')
  self.assertEqual(c.outcome_chile('La imagen corresponde a un avión.','Posiblemente resuelto')[0],'probable explanation')
  self.assertEqual(c.outcome_chile('Se concluyó que corresponde a una aeronave.','Resuelto')[3],'Aircraft')
  self.assertEqual(c.outcome_arg('CONCLUSIÓN (caso tipo B):')[0],'probable explanation')
  self.assertEqual(c.outcome_arg('CONCLUSIÓN (caso tipo A):\nCONCLUSIÓN (caso tipo B):')[0],'unassessed')
 def test_locality_uncertainty_and_zone(self):
  self.assertIsNone(c.resolve_place('Pilar','AR',{'AR':{'pilar':{'1':{},'2':{}}}}))
  point={'lat':-33.2,'lon':-70.6,'geonamesId':'1','country':'CL','timezone':'America/Santiago'}
  case={'id':'test','documentId':'doc','reference':'test','url':'https://sefaa.dgac.gob.cl/test.pdf','page':1,'country':'CL','location':'Colina','date':'27 de octubre de 2025','dateSource':'Source observation summary','classification':'Resuelto','status':'Known source','outcome':'explained'}
  event=c.make_event('Chile DGAC SEFAA',case,c.occurrence_period(case['date']),{'CL':{'colina':{'1':point}}})
  self.assertTrue(event['time'].startswith('2025-10-27T03:00:00'))
  self.assertFalse(event['temporalCorrelationEligible']);self.assertFalse(event['spatialCorrelationEligible']);self.assertEqual(event['coordinateRole'],'observer');self.assertIsNone(event['locationUncertaintyKm'])
if __name__=='__main__':unittest.main()
