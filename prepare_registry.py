from pathlib import Path
import json
r=Path(__file__).parent/'public';out=[]
def append(name,file,events,metadata,category=None):
 times=[e['time'] for e in events if e.get('time')];ends=[e.get('intervalEnd',e['time']) for e in events if e.get('time')];located=[e for e in events if e.get('frame')=='earth' and e.get('lat') is not None];coords=[(e['lat'],e['lon']) for e in located]
 geography=json.dumps({'south':min(x[0] for x in coords),'north':max(x[0] for x in coords),'west':min(x[1] for x in coords),'east':max(x[1] for x in coords)}) if coords else 'No unique Earth-source point or locations unavailable'
 mode='browser/manual' if name in ['DoW PURSUE','AARO','The Space Devs Launch Library'] else 'published snapshot'
 out.append({'id':name,'file':file,'category':category or (events[0]['type'] if events else 'UAP / documents'),'refreshMode':mode,'scope':metadata.get('scope') or metadata.get('notes') or 'Selected published archive coverage; not a continuous feed','lastAttempt':metadata.get('lastAttemptAt') or metadata.get('retrievedAt'),'lastSuccess':metadata.get('retrievedAt'),'start':metadata.get('start') or (min(times) if times else None),'end':metadata.get('end') or (max(ends) if ends else None),'count':len(events),'documents':len(metadata.get('documents',[])),'located':len(located),'sky':sum(e.get('frame')=='sky' for e in events),'state':metadata.get('status','available'),'error':metadata.get('lastError'),'geography':geography})
for f in ['catalogs.json','environment.json','uap-sources.json']:
 d=json.loads((r/f).read_text())
 for name,s in d['sources'].items():append(name,f,s.get('events',[]),s)
d=json.loads((r/'launches.json').read_text());append('The Space Devs Launch Library','launches.json',d['events'],d)
d=json.loads((r/'snapshot.json').read_text())
for name,s in d['feeds'].items():
 data=s['data'];count=len(data['features']) if 'USGS' in name else len(data['events']) if 'EONET' in name else len(data.get('data',[])) if 'CNEOS' in name else len(data)
 out.append({'id':name,'file':'snapshot.json','category':'Seismic' if 'USGS' in name else 'Natural hazards / Fire' if 'EONET' in name else 'Other' if 'CNEOS' in name else 'Space weather','refreshMode':'scheduled','scope':'Rolling 30-day source window; historical coverage is not inferred','lastAttempt':s.get('retrievedAt'),'lastSuccess':s.get('retrievedAt'),'start':s.get('start'),'end':s.get('end'),'count':count,'state':'available','staleAfterHours':18})
d=json.loads((r/'volcanoes.json').read_text());append('NASA EONET Volcanoes','volcanoes.json',d['events'],d);out[-1].update(refreshMode='scheduled',staleAfterHours=18)
kp=next(s for s in out if s['id']=='NOAA SWPC Kp');kp.update(file='live-kp.json',refreshMode='scheduled',staleAfterHours=18)
x=json.loads((r/'environment.json').read_text())['sources']['NOAA SWPC Kp'];(r/'live-kp.json').write_text(json.dumps({'events':x['events'],'retrievedAt':x['retrievedAt'],'start':x['start'],'end':x['end']}))
(r/'source-registry-seed.json').write_text(json.dumps(out,indent=2));print('Registry entries',len(out))
