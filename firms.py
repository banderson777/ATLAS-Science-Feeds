"""Download official FIRMS CSV without saving the map key.
python3 firms.py --product MODIS_NRT --bbox=-75,40,-73,42 --days 1 --start 2026-10-25 --output firms.csv
Import the downloaded CSV under Data connections in ATLAS.
"""
import argparse,getpass,pathlib,urllib.request,urllib.parse

def main():
 p=argparse.ArgumentParser();p.add_argument('--product',choices=['MODIS_NRT','MODIS_SP','VIIRS_SNPP_NRT','VIIRS_NOAA20_NRT','VIIRS_NOAA21_NRT'],default='VIIRS_SNPP_NRT');p.add_argument('--bbox',default='world');p.add_argument('--days',type=int,choices=range(1,6),default=1);p.add_argument('--start');p.add_argument('--output',default='firms.csv');a=p.parse_args()
 if a.bbox!='world':
  try:w,s,e,n=map(float,a.bbox.split(','))
  except ValueError:p.error('bbox must be west,south,east,north')
  if not(-180<=w<e<=180 and -90<=s<n<=90):p.error('bbox outside valid bounds')
 key=getpass.getpass('FIRMS map key (not saved): ')
 if not key:raise ValueError('Map key required')
 url='https://firms.modaps.eosdis.nasa.gov/api/area/csv/'+urllib.parse.quote(key,safe='')+'/'+a.product+'/'+a.bbox+'/'+str(a.days)+(('/'+a.start) if a.start else '')
 try:
  with urllib.request.urlopen(url,timeout=90) as r:data=r.read()
  if b'latitude' not in data.splitlines()[0]:raise ValueError('Unexpected response')
  pathlib.Path(a.output).write_bytes(data);print('Saved '+a.output)
 except Exception:raise SystemExit('FIRMS request failed. Check key, quota, product availability and network access. No key was saved.')
if __name__=='__main__':main()
