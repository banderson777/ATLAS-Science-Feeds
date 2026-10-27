import csv,pathlib,tempfile,unittest
from types import SimpleNamespace
from pace import extract
try:
 import numpy as np
 import xarray as xr
except ImportError:
 np=None
@unittest.skipIf(np is None,'Optional PACE numerical dependencies are not installed')
class ExtractTests(unittest.TestCase):
 def test_mapped_point_quality_and_version(self):
  with tempfile.TemporaryDirectory() as root:
   root=pathlib.Path(root);path=root/'sample.nc';out=root/'out.csv'
   ds=xr.Dataset({'chlor_a':(('lat','lon'),[[1.,2.],[3.,4.]]),'flags':(('lat','lon'),[[0,0],[2,0]])},coords={'lat':[39,40],'lon':[290,291]},attrs={'processing_version':'3.2'});ds.chlor_a.attrs['units']='mg m-3';ds.to_netcdf(path)
   a=SimpleNamespace(file=str(path),group=None,variable='chlor_a',latitude=40,longitude=-70,quality_variable=None,reject_mask=None,time='2026-01-01T12:00:00Z',version='3.2',instrument='OCI',product='PACE_OCI_L3M_BGC',output=str(out),time_uncertainty_seconds=86400)
   extract(a);row=list(csv.DictReader(out.read_text().splitlines()))[-1];self.assertEqual(row['value'],'3.0');self.assertEqual(row['longitude'],'-70.0');self.assertEqual(row['quality_pass'],'false')
   a.quality_variable='flags';a.reject_mask=2;extract(a);self.assertEqual(list(csv.DictReader(out.read_text().splitlines()))[-1]['quality_pass'],'false')
   a.longitude=-69;extract(a);self.assertEqual(list(csv.DictReader(out.read_text().splitlines()))[-1]['quality_pass'],'true')
   a.version='4.0'
   with self.assertRaisesRegex(ValueError,'version'):extract(a)
if __name__=='__main__':unittest.main()
