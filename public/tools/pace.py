# SPDX-License-Identifier: Apache-2.0
# https://www.apache.org/licenses/LICENSE-2.0
"""PACE Earthdata download and mapped Level-3 point extraction.
Install optional runtime: python3 -m pip install -r requirements-pace.txt
Download: python3 pace.py download pace-request.json --output pace-data
Extract: python3 pace.py extract FILE.nc --variable chlor_a --latitude 40 --longitude -70 --time 2026-10-25T12:00:00Z --version 3.2 --product PACE_OCI_L3M_BGC --output pace.csv
Extraction defaults quality_pass=false. Set --quality-variable/--reject-mask using the product's documented flags, or review quality in the exported CSV separately.
"""
import argparse,csv,datetime as dt,json,pathlib,hashlib

def validate_request(r):
 if not str(r.get('shortName','')).startswith('PACE_') or not r.get('version') or not r.get('start') or not r.get('end') or r['start']>r['end']:raise ValueError('Expected a PACE collection, version and ordered date range')
 b=r.get('bounds')
 if b and (len(b)!=4 or not(-180<=b[0]<b[2]<=180 and -90<=b[1]<b[3]<=90)):raise ValueError('Invalid bounding box')
 return r

def extract(a):
 import xarray as xr
 import numpy as np
 with xr.open_dataset(a.file,group=a.group or None) as ds:
  actual_version=ds.attrs.get('processing_version')
  if actual_version is not None and str(actual_version)!=a.version:raise ValueError('Requested processing version differs from file metadata')
  var=ds[a.variable];latname=next((n for n in ('lat','latitude') if n in ds),None);lonname=next((n for n in ('lon','longitude') if n in ds),None)
  if not latname or not lonname or ds[latname].ndim!=1 or ds[lonname].ndim!=1:raise ValueError('Only mapped Level-3 data with 1D latitude/longitude are supported; Level-2 swaths require separate processing')
  yi=int(np.abs(ds[latname].values-a.latitude).argmin());lonvals=ds[lonname].values;xi=int(np.abs((lonvals-a.longitude+180)%360-180).argmin());selection={ds[latname].dims[0]:yi,ds[lonname].dims[0]:xi};point=var.isel({k:v for k,v in selection.items() if k in var.dims})
  if point.size!=1:raise ValueError('Select a scalar product; extra time/wavelength dimensions require separate selection')
  value=float(point.values.reshape(-1)[0]);units=var.attrs.get('units')
  if not np.isfinite(value) or not units:raise ValueError('Missing/fill value or absent units; no sample exported')
  quality=False;notes='Unreviewed; numerical validity alone is not a quality certification'
  if a.quality_variable:
   if a.reject_mask is None:raise ValueError('A documented --reject-mask is required with --quality-variable')
   flags=ds[a.quality_variable].isel({k:v for k,v in selection.items() if k in ds[a.quality_variable].dims})
   if flags.size!=1:raise ValueError('Quality variable must resolve to one value')
   flag=float(flags.values.reshape(-1)[0])
   quality=bool(np.isfinite(flag) and int(flag)&a.reject_mask==0);notes=f'{a.quality_variable}={flag}; user-specified reject mask={a.reject_mask}; confirm mask covers required quality conditions'
  lat=float(ds[latname].values[yi]);lon=float((ds[lonname].values[xi]+180)%360-180)
  stamp=dt.datetime.fromisoformat(a.time.replace('Z','+00:00'))
  if stamp.tzinfo is None:raise ValueError('--time must include UTC Z or an offset; use the actual acquisition/composite reference time')
  gid=pathlib.Path(a.file).name;id=hashlib.sha256(f'{gid}|{a.variable}|{lat}|{lon}|{a.version}|{a.time}'.encode()).hexdigest()[:24]
  row={'id':id,'time':stamp.isoformat(),'latitude':lat,'longitude':lon,'metric':a.variable,'value':value,'units':units,'version':a.version,'quality_pass':str(quality).lower(),'quality_notes':notes,'instrument':a.instrument,'product':a.product,'granule_id':gid,'time_uncertainty_seconds':a.time_uncertainty_seconds}
  path=pathlib.Path(a.output);exists=path.exists()
  with path.open('a',newline='') as f:
   w=csv.DictWriter(f,fieldnames=list(row))
   if not exists:w.writeheader()
   w.writerow(row)
  print('Extracted one sample to '+str(path)+'; quality_pass='+str(quality).lower())

def main():
 p=argparse.ArgumentParser();sub=p.add_subparsers(dest='command',required=True)
 for command in ('search','download'):
  d=sub.add_parser(command);d.add_argument('request');d.add_argument('--output',default='pace-data');d.add_argument('--limit',type=int,default=50)
 e=sub.add_parser('extract');e.add_argument('file');e.add_argument('--variable',required=True);e.add_argument('--latitude',type=float,required=True);e.add_argument('--longitude',type=float,required=True);e.add_argument('--time',required=True);e.add_argument('--time-uncertainty-seconds',type=float,default=86400);e.add_argument('--version',required=True);e.add_argument('--product',required=True);e.add_argument('--instrument',default='OCI');e.add_argument('--group');e.add_argument('--quality-variable');e.add_argument('--reject-mask',type=lambda s:int(s,0));e.add_argument('--output',default='pace.csv')
 a=p.parse_args()
 if a.command=='extract':
  if not(-90<=a.latitude<=90 and -180<=a.longitude<=180) or a.time_uncertainty_seconds<0:p.error('Invalid coordinates or time uncertainty')
  extract(a);return
 if not 1<=a.limit<=500:p.error('--limit must be 1–500')
 r=validate_request(json.loads(pathlib.Path(a.request).read_text()))
 import earthaccess
 if a.command=='download':earthaccess.login(strategy='interactive',persist=False)
 args={'short_name':r['shortName'],'version':r['version'],'temporal':(r['start'],r['end']),'count':a.limit,'collection_concept_id':r['collectionConceptId']}
 if r.get('bounds'):args['bounding_box']=tuple(r['bounds'])
 results=earthaccess.search_data(**args)
 print(str(len(results))+' granules selected; download cap '+str(a.limit))
 if a.command=='download':earthaccess.download(results,a.output)
if __name__=='__main__':main()
