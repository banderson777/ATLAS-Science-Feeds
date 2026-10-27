"""Collect public GCN event notices and a HEASARC TGF trigger query.
No credentials; TLS verification stays enabled. Each successful source is retained.
"""
import csv,datetime as dt,io,json,pathlib,urllib.request,urllib.parse
from html.parser import HTMLParser
ROOT=pathlib.Path(__file__).parent/'public'
class Tables(HTMLParser):
 def __init__(self):super().__init__();self.rows=[];self.row=None;self.cell=None;self.link=None
 def handle_starttag(self,tag,attrs):
  if tag=='tr':self.row=[]
  if tag=='td' and self.row is not None:self.cell=[];self.link=None
  if tag=='a' and self.cell is not None and self.link is None:self.link=dict(attrs).get('href')
 def handle_data(self,data):
  if self.cell is not None:self.cell.append(data)
 def handle_endtag(self,tag):
  if tag=='td' and self.cell is not None:
   self.row.append((' '.join(''.join(self.cell).split()),self.link));self.cell=None
  if tag=='tr' and self.row is not None:
   if self.row:self.rows.append(self.row)
   self.row=None

def read(url):
 req=urllib.request.Request(url,headers={'User-Agent':'ATLAS-Open-Science-Explorer/1.1'})
 return urllib.request.urlopen(req,timeout=60).read().decode('utf-8',errors='replace')
def number(s):
 try:return float(s)
 except (ValueError,TypeError):return None

def gcn(html,mission,url):
 p=Tables();p.feed(html);events={}
 for row in p.rows:
  if len(row)<8:continue
  c=[x[0] for x in row];trigger=c[0]
  if not trigger.isdigit():continue
  try:time=dt.datetime.strptime(c[1]+' '+c[2],'%y/%m/%d %H:%M:%S.%f').replace(tzinfo=dt.timezone.utc).isoformat()
  except ValueError:
   try:time=dt.datetime.strptime(c[1]+' '+c[2],'%y/%m/%d %H:%M:%S').replace(tzinfo=dt.timezone.utc).isoformat()
   except ValueError:continue
  if time<('2015-10-01' if mission=='CALET' else '2008-06-11') or 'this is a test' in c[7].lower():continue
  id=mission.lower()+':'+trigger
  if id in events:events[id]['noticeCount']+=1;continue
  fermi=mission=='Fermi';ra=number(c[4]) if fermi else None;dec=number(c[5]) if fermi else None
  localized=fermi and ra is not None and 0<=ra<360 and dec is not None and -90<=dec<=90 and 'Position' in c[3]
  events[id]={'id':id,'source':mission+' GCN','type':'Gamma / radiation','title':mission+' gamma-ray trigger '+trigger,'time':time,'frame':'sky' if localized else 'space','status':'Insufficient data','coordinateRole':'unknown','url':urllib.parse.urljoin(url,row[0][1] or ''),'notes':'Instrument trigger notice, not necessarily a confirmed astrophysical burst. '+c[7],'noticeCount':1,'catalogURL':url}
  if localized:events[id].update(raDegrees=ra,decDegrees=dec,coordinateRole='source',localizationErrorReported=c[6],noticeType=c[3])
  if not fermi:events[id].update(significance=c[3],energyBandReported=c[4],detectors=c[5])
 return list(events.values())

def tgf(csv_text,url):
 rows=list(csv.DictReader(io.StringIO(csv_text)))
 if not rows or 'trigger_time' not in {k.lower() for k in rows[0]}:raise ValueError('TGF query returned no validated trigger_time column')
 out=[]
 for raw in rows:
  r={k.lower():v for k,v in raw.items()};time=r['trigger_time']
  try:
   n=float(time);time=(dt.datetime(1858,11,17,tzinfo=dt.timezone.utc)+dt.timedelta(days=n)).isoformat()
  except ValueError:time=time.replace(' ','T');time=time if time.endswith('Z') or '+' in time else time+'Z'
  out.append({'id':'fermi-tgf:'+r.get('trigger_name',time),'source':'Fermi TGF','type':'Gamma / radiation','title':'Fermi terrestrial gamma-ray flash '+r.get('trigger_name',''),'time':time,'frame':'space','status':'Known source','url':'https://fermi.gsfc.nasa.gov/ssc/data/access/gbm/tgf/','notes':'Triggered TGF subset, not the complete offline catalog. Spacecraft position is not a localized atmospheric source. Raw time and metadata retained.','raw':raw,'catalogURL':url})
 return out

def main():
 dest=ROOT/'catalogs.json';old=json.loads(dest.read_text()) if dest.exists() else {'sources':{}}
 query="SELECT TOP 20000 trigger_name,trigger_time,trigger_type,geo_long,geo_lat FROM fermigtrig WHERE trigger_type='TGF' ORDER BY trigger_time DESC"
 tap='https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync?'+urllib.parse.urlencode({'REQUEST':'doQuery','LANG':'ADQL','FORMAT':'csv','QUERY':query})
 jobs=[('CALET GCN','https://gcn.gsfc.nasa.gov/calet_triggers.html',lambda text,url:gcn(text,'CALET',url)),('Fermi GCN','https://gcn.gsfc.nasa.gov/fermi_grbs.html',lambda text,url:gcn(text,'Fermi',url)),('Fermi TGF',tap,tgf)]
 for name,url,parse in jobs:
  now=dt.datetime.now(dt.timezone.utc).isoformat()
  try:
   events=parse(read(url),url)
   if not events:raise ValueError('No event rows parsed; previous snapshot retained')
   priorrefs={e['id']:e['orbitReference'] for e in old['sources'].get(name,{}).get('events',[]) if e.get('orbitReference')}
   for e in events:
    if e['id'] in priorrefs:e['orbitReference']=priorrefs[e['id']]
   coverage=old['sources'].get(name,{}).get('orbitCoverage')
   times=[e['time'] for e in events];old['sources'][name]={'url':url,'retrievedAt':now,'start':min(times),'end':max(times),'events':events,'status':'available'}
   if coverage:old['sources'][name]['orbitCoverage']=coverage
   print(name+': '+str(len(events))+' events',flush=True)
  except Exception as ex:
   prior=old['sources'].get(name,{'url':url,'events':[]});prior.update(lastAttemptAt=now,lastError=str(ex),status='stale' if prior['events'] else 'unavailable');old['sources'][name]=prior;print(name+': unavailable; previous snapshot retained',flush=True)
 tmp=dest.with_suffix('.tmp');tmp.write_text(json.dumps(old));tmp.replace(dest)
if __name__=='__main__':main()
