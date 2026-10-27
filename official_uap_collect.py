"""Normalize captured official public indexes. Refresh first with capture-uap-index.cjs.
No API credentials required. No media downloaded. Files are not independent sightings.
"""
import calendar,csv,datetime as dt,hashlib,json,re
from pathlib import Path
from html.parser import HTMLParser
ROOT=Path(__file__).parent

def period(value):
 s=value.strip()
 for fmt,precision in [('%m/%d/%Y','day'),('%B %d, %Y','day'),('%B, %Y','month'),('%B %Y','month'),('%Y','year')]:
  try:a=dt.datetime.strptime(s,fmt)
  except ValueError:continue
  if a.year<1800 or a.date()>dt.datetime.now(dt.timezone.utc).date():return None
  b=a
  if precision=='month':b=a.replace(day=calendar.monthrange(a.year,a.month)[1])
  if precision=='year':b=a.replace(month=12,day=31)
  return a.strftime('%Y-%m-%dT00:00:00Z'),b.strftime('%Y-%m-%dT23:59:59Z'),precision
 return None

class Table(HTMLParser):
 def __init__(self):super().__init__();self.rows=[];self.row=None;self.cell=None;self.link=None
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='tr':self.row=[]
  if tag in ['td','th'] and self.row is not None:self.cell={'text':'','links':[]}
  if tag=='a' and self.cell is not None:self.link={'url':a.get('href',''),'title':''}
 def handle_data(self,data):
  if self.cell is not None:self.cell['text']+=data
  if self.link is not None:self.link['title']+=data
 def handle_endtag(self,tag):
  if tag=='a' and self.link is not None:
   if self.cell is not None:self.cell['links'].append(self.link)
   self.link=None
  if tag in ['td','th'] and self.cell is not None:
   self.row.append(self.cell);self.cell=None
  if tag=='tr' and self.row is not None:
   if len(self.row)==3:self.rows.append(self.row)
   self.row=None

def event(doc,dates,cities):
 a,b,precision=dates;loc=doc.get('locationLabel','');point=cities.get(loc.casefold());e={'id':doc['id']+':dated-reference','title':doc['title'],'source':doc['source'],'mission':'UAP reporting programs','instrument':'Official released-record index','product':doc['source']+' dated document references','type':'UAP report','time':a,'intervalEnd':b,'frame':'earth' if point else 'unknown','status':'Insufficient data','url':doc['url'],'documentId':doc['id'],'evidenceKind':'archival case index','timeRole':'document_incident_reference_period','timePrecision':precision,'timeSource':'Official index Incident Date field' if doc['source']=='DoW PURSUE' else 'Explicit date in official case synopsis','originalIncidentDate':doc.get('originalIncidentDate'),'publishedAt':doc.get('publishedAt'),'locationLabel':loc,'coordinateRole':'observer','locationPrecision':'city reference point' if point else 'unspecified','temporalCorrelationEligible':False,'spatialCorrelationEligible':False,'sourceClassification':'See original analysis; no outcome inferred from inclusion','relatedFileReferences':doc.get('relatedFileReferences',{}),'notes':'Dated document reference, not an independent sighting or verified detection. Multiple files may describe the same incident; cross-source duplicates are not resolved. Date intervals preserve index precision. City references are approximate reported areas, not object locations. Excluded from default correlations.'}
 if point:
  for k in ['lat','lon','geonamesId','locationSource','locationAttribution']:e[k]=point[k]
 return e

def build():
 path=ROOT/'public/uap-sources.json';data=json.loads(path.read_text());cities={}
 for e in data['sources']['NARA Blue Book']['events']:
  if e.get('geonamesId') and e.get('locationLabel'):cities.setdefault(e['locationLabel'].casefold(),e)
 captured=json.loads((ROOT/'pursue-index.json').read_text())['retrievedAt'];docs=[];seen=set()
 for r in csv.DictReader((ROOT/'pursue-public-index.csv').open(encoding='utf-8-sig')):
  title=r['Title'].strip();identity=hashlib.sha256((title+'|'+r['PDF | Image Link']+'|'+r['DVIDS Video ID']).encode()).hexdigest()[:20]
  if identity in seen:continue
  seen.add(identity);pub=period(r['Release Date']);dates=period(r['Incident Date']);doc={'id':'pursue:'+identity,'title':title,'source':'DoW PURSUE','kind':'Official released file index','agency':r['Agency'],'fileType':r['Type'],'url':r['PDF | Image Link'] or 'https://www.war.gov/ufo/','originalIncidentDate':r['Incident Date'],'locationLabel':r['Incident Location'],'publishedAt':pub[0][:10] if pub else None,'description':r['Description Blurb'],'relatedFileReferences':{'videoPairing':r['Video Pairing'],'pdfPairing':r['PDF Pairing'],'dvidsVideoId':r['DVIDS Video ID']},'retrievedAt':captured}
  if not dates and r['Incident Date'].strip() not in ['', 'N/A']:doc['dateQuality']='Unparsed or implausible incident date; omitted from timeline, original text retained'
  if dates:doc.update(incidentStart=dates[0][:10],incidentEnd=dates[1][:10],datePrecision=dates[2])
  docs.append(doc)
 if not docs:raise ValueError('Empty PURSUE index; existing snapshot preserved')
 events=[event(d,period(d['originalIncidentDate']),cities) for d in docs if period(d['originalIncidentDate'])]
 data['sources']['DoW PURSUE']={'status':'available','url':'https://www.war.gov/ufo/','indexUrl':'https://www.war.gov/Portals/1/Interactive/2026/UFO/uap-data.csv','retrievedAt':captured,'documents':docs,'events':events,'recordCount':len(docs),'locatedCount':sum(e['frame']=='earth' for e in events),'notes':'Public CSV retrieved using ordinary Edge browsing. File counts are not independent sighting counts. Only unambiguous day/month/year incident fields create dated references; vague/multiple/absent dates remain documents. Paired-file fields retained; cross-file incident deduplication requires review. Published snapshot, not a live feed.'}
 parser=Table();parser.feed((ROOT/'aaro-index.html').read_text());docs=[]
 for cells in parser.rows:
  title,desc,links=cells
  pdfs=[x for x in links['links'] if '.pdf' in x['url'].lower()]
  if not pdfs:continue
  url=pdfs[0]['url'];doc={'id':'aaro:'+hashlib.sha256(url.encode()).hexdigest()[:20],'title':title['text'].strip(),'source':'AARO','kind':'Official case-resolution report','url':url,'description':desc['text'].strip(),'agency':'AARO','locationLabel':'Unspecified; consult report','relatedFileReferences':{'links':links['links']}}
  match=re.search(r'\b(?:January|February|March|April|May|June|July|August|September|October|November|December) (?:\d{1,2}, )?\d{4}\b',doc['description'])
  if match:
   dates=period(match[0]);doc.update(originalIncidentDate=match[0],incidentStart=dates[0][:10],incidentEnd=dates[1][:10],datePrecision=dates[2])
  docs.append(doc)
 if not docs:raise ValueError('Empty AARO table; existing snapshot preserved')
 captured=json.loads((ROOT/'aaro-index.json').read_text())['retrievedAt'];events=[event(d,period(d['originalIncidentDate']),{}) for d in docs if d.get('originalIncidentDate')]
 data['sources']['AARO']={'status':'available','url':'https://www.aaro.mil/UAP-Cases/UAP-Case-Resolution-Reports/','retrievedAt':captured,'documents':docs,'events':events,'recordCount':len(docs),'locatedCount':0,'notes':'Official case-resolution table captured in ordinary Edge. Source assessments are retained in document descriptions; inclusion does not imply an unresolved case. Exact object coordinates and missing dates are not inferred.'}
 for name in ['DoW PURSUE','AARO']:
  s=data['sources'][name]
  if s['events']:s.update(start=min(e['time'] for e in s['events']),end=max(e['intervalEnd'] for e in s['events']))
  print(name,len(s['documents']),'documents',len(s['events']),'dated references',s['locatedCount'],'city points')
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data,separators=(',',':')));tmp.replace(path)
if __name__=='__main__':build()
