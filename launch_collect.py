"""Normalize an ordinary-browser public Launch Library capture. Run after launch-capture.cjs."""
import datetime as dt,json,math
from pathlib import Path
ROOT=Path(__file__).parent

def normalize(r,retrieved):
 if r.get('status',{}).get('id') not in (3,4):return None
 when=dt.datetime.fromisoformat(r['net'].replace('Z','+00:00'))
 if when>dt.datetime.now(dt.timezone.utc):return None
 p=r.get('pad') or {};lat=p.get('latitude');lon=p.get('longitude')
 located=isinstance(lat,(int,float)) and isinstance(lon,(int,float)) and math.isfinite(lat) and math.isfinite(lon) and abs(lat)<=90 and abs(lon)<=180
 return {'id':'ll2:'+r['id'],'source':'The Space Devs Launch Library','type':'Aircraft / launches','title':r['name'],'time':r['net'],'frame':'earth' if located else 'unknown','lat':lat if located else None,'lon':lon if located else None,'coordinateRole':'source','locationLabel':p.get('name','')+' · '+(p.get('location') or {}).get('name',''),'locationPrecision':'reported launch pad','mission':'Public launch catalog','instrument':'Catalog aggregation','product':'Past rocket launch records','status':'Known source','evidenceKind':'catalog event','url':r['url'],'launchStatus':r['status']['name'],'timeRole':'catalog launch time (NET field)','timePrecision':(r.get('net_precision') or {}).get('name','unspecified'),'launchWindowStart':r.get('window_start'),'launchWindowEnd':r.get('window_end'),'provider':(r.get('launch_service_provider') or {}).get('name'),'retrievedAt':retrieved,'notes':'Public launch catalog entry from The Space Devs. Map point is the reported launch pad, not the vehicle flight path or emission footprint. Time is the catalog NET value with its reported precision, not independent telemetry. Only past successful/failed launches included; no scheduled launches or aircraft surveillance.'}

def main():
 x=json.loads((ROOT/'launch-capture.json').read_text());events=[e for r in x['data']['results'] if (e:=normalize(r,x['retrievedAt']))];assert events,'No completed launches: previous snapshot retained'
 data={'events':events,'retrievedAt':x['retrievedAt'],'start':min(e['time'] for e in events),'end':max(e['time'] for e in events),'scope':'Latest 100 past launch entries captured from the production Launch Library 2.3.0 API; completed successful/failed launches only. Selected recent coverage, not all historical launches or aircraft traffic.','url':'https://thespacedevs.com/llapi','attribution':'Launch metadata: The Space Devs · Launch Library 2'};path=ROOT/'public/launches.json';tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data));tmp.replace(path);print(len(events),'past launches;',sum(e['frame']=='earth' for e in events),'located launch pads;',data['start'],'through',data['end'])
if __name__=='__main__':main()
