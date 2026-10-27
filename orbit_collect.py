"""Attach reported Fermi trigger-time spacecraft subpoints. python3 orbit_collect.py --days 120"""
import argparse,concurrent.futures,datetime as dt,json,math,urllib.request,urllib.parse,xml.etree.ElementTree as ET
from pathlib import Path
ROOT=Path(__file__).parent
BASE='https://nasa-heasarc.s3.amazonaws.com/'
def read(url):
 with urllib.request.urlopen(url,timeout=25) as r:
  data=r.read(2097153)
  if len(data)>2097152:raise ValueError('TCAT exceeds size cap')
  return data

def header(data):
 if not data.startswith(b'SIMPLE  ='):raise ValueError('Expected FITS primary header')
 out={}
 for i in range(0,len(data),80):
  card=data[i:i+80].decode('ascii');key=card[:8].strip()
  if key=='END':return out
  if card[8:10]=='= ':out[key]=card[10:].split('/')[0].strip().strip("'")
 raise ValueError('Missing FITS END')

def reference(h,trigger,url):
 lat=float(h['GEO_LAT']);lon=float(h['GEO_LONG']);met=float(h['TRIGTIME'])
 if not all(math.isfinite(x) for x in [lat,lon,met]) or not -90<=lat<=90 or not -180<=lon<=360:raise ValueError('Invalid coordinates')
 if abs(met-int(trigger))>2:raise ValueError('Trigger identity mismatch')
 return {'lat':lat,'lon':(lon+180)%360-180,'role':'spacecraft subpoint','spacecraft':'Fermi','timeRole':'at trigger','triggerMET':met,'method':'Reported GEO_LAT / GEO_LONG from TCAT primary FITS header; east longitude wrapped to -180..180','url':url,'coordinateUncertaintyKm':None,'altitudeKm':None,'notes':'Ground reference below detector in orbit. Not a gamma-ray source location or detector footprint. Altitude and uncertainty not supplied by these fields.'}

def main():
 p=argparse.ArgumentParser();p.add_argument('--days',type=int,default=120);a=p.parse_args();path=ROOT/'public/catalogs.json';data=json.loads(path.read_text());source=data['sources']['Fermi GCN'];cut=dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=a.days);rows=[e for e in source['events'] if dt.datetime.fromisoformat(e['time'].replace('Z','+00:00'))>=cut];errors=[]
 def one(e):
  if e.get('orbitReference'):return e['id'],e['orbitReference']
  try:
   when=dt.datetime.fromisoformat(e['time'].replace('Z','+00:00'));fraction=(when.hour*3600+when.minute*60+when.second+when.microsecond/1e6)/86400;bn='bn'+when.strftime('%y%m%d')+f'{round(fraction*1000):03d}';prefix=f'fermi/data/gbm/triggers/{when.year}/{bn}/current/glg_tcat_all_{bn}_';xml=ET.fromstring(read(BASE+'?'+urllib.parse.urlencode({'list-type':'2','prefix':prefix})));keys=sorted(x.text for x in xml.iter() if x.tag.endswith('}Key') and x.text.endswith('.fit'))
   if not keys:raise ValueError('No TCAT file in public mirror')
   url=BASE+keys[-1];return e['id'],reference(header(read(url)),e['id'].split(':')[-1],url)
  except Exception as ex:return e['id'],str(ex)
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:byid=dict(pool.map(one,rows))
 for e in rows:
  ref=byid[e['id']]
  if isinstance(ref,dict):e['orbitReference']={**ref,'retrievedAt':dt.datetime.now(dt.timezone.utc).isoformat()}
  else:errors.append({'id':e['id'],'error':ref})
 source['orbitCoverage']={'attempted':len(rows),'available':sum('orbitReference' in e for e in source['events']),'requestedDays':a.days,'retrievedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'errors':errors,'notes':'Recent trigger-time spacecraft subpoints from public NASA TCAT files. Missing positions are not estimated.'};tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data));tmp.replace(path);print(json.dumps({k:v for k,v in source['orbitCoverage'].items() if k!='errors'}));print('Failures:',len(errors))
if __name__=='__main__':main()
