"""Refresh a provenance-preserving raw snapshot for browser-restricted public APIs.
Run manually: python3 collect.py --days 30
No daemon or schedule is installed. Snapshot replaces only on successful retrieval.
"""
import argparse, datetime as dt, json, pathlib, urllib.request, concurrent.futures
p=argparse.ArgumentParser();p.add_argument('--days',type=int,default=30);a=p.parse_args()
end=dt.datetime.now(dt.timezone.utc).date(); start=end-dt.timedelta(days=a.days)
urls={
'USGS Earthquakes':f'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime={start}&endtime={end}T23:59:59&minmagnitude=2.5&limit=5000&orderby=time',
'NASA EONET':f'https://eonet.gsfc.nasa.gov/api/v3/events?status=all&start={start}&end={end}&limit=500',
'NASA CNEOS fireballs':f'https://ssd-api.jpl.nasa.gov/fireball.api?date-min={start}&date-max={end}',
'NASA DONKI FLR':f'https://ccmc.gsfc.nasa.gov/DONKI/WS/get/FLR?startDate={start}&endDate={end}',
'NASA DONKI GST':f'https://ccmc.gsfc.nasa.gov/DONKI/WS/get/GST?startDate={start}&endDate={end}'}
path=pathlib.Path(__file__).parent/'public'/'snapshot.json'
old=json.loads(path.read_text()) if path.exists() else {'feeds':{}}
def get(item):
 name,url=item
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'ATLAS-Open-Science-Explorer/1.0'})
  with urllib.request.urlopen(req,timeout=45) as r: data=json.load(r)
  result={'retrievedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'start':str(start),'end':str(end),'url':url,'data':data}
  print(name+': retrieved',flush=True);return name,result
 except Exception as ex:
  print(name+': '+str(ex),flush=True);return name,old['feeds'].get(name)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 for name,result in pool.map(get,urls.items()):
  if result is not None:old['feeds'][name]=result
old['generatedAt']=dt.datetime.now(dt.timezone.utc).isoformat()
tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(old));tmp.replace(path)
