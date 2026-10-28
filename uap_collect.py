"""Collect official UAP archival metadata without media bundles.
python3 uap_collect.py
For an existing download: --cases-file PATH --cities-file PATH
NARA case coverage periods and city reference points are not observation times/object locations.
"""
import argparse,calendar,datetime as dt,json,pathlib,re,unicodedata,urllib.request,zipfile,io
ROOT=pathlib.Path(__file__).parent
NARA='https://catalog.archives.gov/medialz/bulk-downloads/uaps/JSON/catalog-export-597821.json'
CITIES='https://download.geonames.org/export/dump/cities15000.zip'
STATES=dict(zip('Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia'.lower().split('|'),'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split()))
def fetch(url,limit=128*1024*1024):
 req=urllib.request.Request(url,headers={'User-Agent':'ATLAS-Open-Science-Explorer/1.0'})
 with urllib.request.urlopen(req,timeout=120) as r:
  data=r.read(limit+1)
  if len(data)>limit:raise ValueError('Response exceeds download size limit')
  return data

def metadata_objects(text):
 """Decode top-level records, tolerating a missing separator between complete objects.
 Reject invalid object content; do not infer or repair field values.
 """
 if not text.lstrip().startswith('['):raise ValueError('Expected metadata array')
 decoder=json.JSONDecoder();i=text.index('[')+1;out=[];missing=0;first=True
 while i<len(text):
  start=i
  while i<len(text) and text[i] in ' \r\n\t,':i+=1
  if i>=len(text):raise ValueError('Unclosed metadata array')
  if text[i]==']':
   if text[i+1:].strip():raise ValueError('Unexpected trailing metadata')
   return out,missing
  if not first and ',' not in text[start:i]:missing+=1
  record,i=decoder.raw_decode(text,i)
  if not isinstance(record,dict):raise ValueError('Expected metadata object')
  out.append(record);first=False
 raise ValueError('Unclosed metadata array')

def norm(s):return ''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c)).strip()
def cities_index(data):
 out={}
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  for line in z.read('cities15000.txt').decode().splitlines():
   c=line.split('\t')
   if len(c)<15 or c[8]!='US':continue
   for name in {c[1],c[2]}:
    key=(norm(name),c[10]);out.setdefault(key,{})[c[0]]={'lat':float(c[4]),'lon':float(c[5]),'geonamesId':c[0]}
 return out

def locate(title,index):
 parts=[p.strip() for p in title.split(',')]
 if len(parts)<3:return None
 state=STATES.get(norm(parts[1]))
 if not state:return None
 matches=index.get((norm(parts[0]),state),{})
 return next(iter(matches.values())) if len(matches)==1 else None

def normalize_case(r,index):
 if r.get('levelOfDescription')!='fileUnit' or r.get('useRestriction',{}).get('status')!='Unrestricted':return None
 start=r.get('coverageStartDate',{});end=r.get('coverageEndDate',{})
 time_source='NARA coverage metadata'
 if not start.get('logicalDate') or not end.get('logicalDate'):
  match=re.search(r',\s*([A-Za-z]+)\s+(\d{4})\s*$',r.get('title',''))
  if not match:return None
  try:
   month=dt.datetime.strptime(match.group(1),'%B').month;year=int(match.group(2));last=calendar.monthrange(year,month)[1]
   start={'logicalDate':f'{year:04d}-{month:02d}-01'};end={'logicalDate':f'{year:04d}-{month:02d}-{last:02d}'};time_source='Month/year explicitly stated in NARA catalog title'
  except ValueError:return None
 try:
  a=dt.date.fromisoformat(start['logicalDate']);b=dt.date.fromisoformat(end['logicalDate'])
 except ValueError:return None
 if a>b:return None
 title=r.get('title','');place=locate(title,index);precision='day' if a==b and start.get('day') else 'month' if a.year==b.year and a.month==b.month else 'range'
 e={'id':'nara:'+str(r['naId']),'title':title,'source':'NARA Blue Book','mission':'UAP reporting programs','instrument':'Archival case index','product':'Project Blue Book sanitized case files','type':'UAP report','time':a.isoformat()+'T00:00:00Z','intervalEnd':b.isoformat()+'T23:59:59Z','frame':'earth' if place else 'unknown','status':'Insufficient data','url':'https://catalog.archives.gov/id/'+str(r['naId']),'caseId':str(r['naId']),'uapProvider':'NARA','evidenceKind':'archival case index','timeRole':'case_reference_period','timeSource':time_source,'timePrecision':precision,'timeUncertaintySeconds':((b-a).days+1)*86400,'temporalCorrelationEligible':False,'spatialCorrelationEligible':False,'locationLabel':re.sub(r',\s*[A-Za-z]+\s+\d{4}\s*$','',title),'coordinateRole':'observer' if place else 'unknown','locationPrecision':'city reference point' if place else 'unmapped reported area','locationUncertaintyKm':None,'sourceClassification':'No investigation outcome in this index','notes':'Archival case-file index, not a verified sighting or sensor detection. Coverage dates are a case reference period, not an exact observation timestamp. City points, when shown, are approximate reported-area references from GeoNames, not object positions. Excluded from automated proximity correlations. Case files are not counts of independent sightings.'}
 if place:e.update(place,locationSource='https://www.geonames.org/'+place['geonamesId'],locationAttribution='GeoNames · CC BY')
 return e

def main():
 p=argparse.ArgumentParser();p.add_argument('--cases-file');p.add_argument('--cities-file');a=p.parse_args();path=ROOT/'public'/'uap-sources.json';old=json.loads(path.read_text()) if path.exists() else {'sources':{},'documents':[]};now=dt.datetime.now(dt.timezone.utc).isoformat()
 try:
  raw=pathlib.Path(a.cases_file).read_bytes() if a.cases_file else fetch(NARA)
  rows,defects=metadata_objects(raw.decode('utf-8-sig'));cities=cities_index(pathlib.Path(a.cities_file).read_bytes() if a.cities_file else fetch(CITIES,10*1024*1024))
  events=[];documents=[];seen=set()
  for r in rows:
   naid=r.get('naId')
   if not naid or naid in seen:continue
   seen.add(naid);e=normalize_case(r,cities)
   if e:events.append(e)
   elif r.get('levelOfDescription')=='fileUnit':documents.append({'id':'nara:'+str(naid),'title':r.get('title',''),'url':'https://catalog.archives.gov/id/'+str(naid),'source':'NARA Blue Book','kind':'Undated/unclassified archival reference'})
  old['sources']['NARA Blue Book']={'status':'available','retrievedAt':dt.datetime.fromtimestamp(pathlib.Path(a.cases_file).stat().st_mtime,dt.timezone.utc).isoformat() if a.cases_file else now,'url':NARA,'events':events,'start':min(e['time'] for e in events),'end':max(e['intervalEnd'] for e in events),'recordCount':len(rows),'locatedCount':sum('lat' in e for e in events),'metadataSeparatorDefects':defects,'notes':'Top-level object decoding tolerates missing JSON separators between complete valid records; source field values are unchanged. GeoNames city matching is exact city/state only; ambiguous and non-US locations remain unmapped.'};old['documents']=documents
  print(f'NARA: {len(events)} dated case references, {sum("lat" in e for e in events)} city reference points; {len(documents)} other file references',flush=True)
 except Exception as ex:
  item=old['sources'].get('NARA Blue Book',{'events':[]});item.update(status='stale' if item['events'] else 'unavailable',lastError=str(ex),lastAttemptAt=now);old['sources']['NARA Blue Book']=item;print('NARA collection failed: '+str(ex),flush=True)
 for agency,id in [('FAA','493468575'),('NRC','488808322'),('ODNI','493468579'),('DoD','493468580')]:
  url='https://catalog.archives.gov/medialz/bulk-downloads/uaps/JSON/catalog-export-'+id+'.json'
  try:
   rows,_=metadata_objects(fetch(url,5*1024*1024).decode('utf-8-sig'))
   item={'status':'available','retrievedAt':now,'url':url,'events':[],'documents':[{'id':'nara:'+str(r['naId']),'title':r.get('title',''),'url':'https://catalog.archives.gov/id/'+str(r['naId']),'source':'NARA '+agency,'kind':r.get('levelOfDescription'),'coverageStart':r.get('coverageStartDate',{}).get('logicalDate'),'coverageEnd':r.get('coverageEndDate',{}).get('logicalDate'),'useRestriction':r.get('useRestriction',{}).get('status')} for r in rows]};old['sources']['NARA '+agency]=item
  except Exception as ex:
   item=old['sources'].get('NARA '+agency,{'events':[]});item.update(status='stale' if item.get('documents') else 'unavailable',lastError=str(ex),lastAttemptAt=now);old['sources']['NARA '+agency]=item
 old['sources']['CNES GEIPAN']={'status':'unavailable','url':'https://www.cnes-geipan.fr/fr/node/15','events':[],'lastAttemptAt':now,'lastError':'Published CSV endpoints returned HTTP 404 during connection checks. Authorized CSV import is supported; no direct snapshot available.','accessNote':'GEIPAN terms limit copying to private/educational use with CNES credit; broader reuse needs separate rights review.'}
 old['sources'].setdefault('NUFORC',{'events':[]}).update({'status': 'permission_required', 'url': 'https://nuforc.org/databank/', 'termsURL': 'https://nuforc.org/terms/', 'lastAccessReviewAt': '2026-10-28T12:26:01.085623+00:00', 'lastError': 'Written NUFORC permission or a licensed export covering this use is required. Source browsing links and authorized CSV import are available; no report data has been downloaded.', 'accessNote': 'NUFORC terms reviewed 2026-10-28. No automated report collection is configured. Imported exports remain in the browser session; follow the granted license.'})
 old['sources']['MUFON']={'status':'permission_required','url':'https://mufon.com/search_database-terms-and-conditions/','events':[],'lastError':'Membership and appropriate reuse permission required. Authorized CSV import is supported; no CMS data retrieved.'}
 old['sources'].setdefault('DoW PURSUE',{'status': 'access_required', 'url': 'https://www.war.gov/ufo/', 'events': [], 'documents': [], 'lastAttemptAt': '2026-10-27T16:50:14.161461+00:00', 'lastError': 'Official document index returned HTTP 403 during access checks. Source registered; no documents or sightings downloaded.', 'accessNote': 'Public release collection, not a verified live sighting feed. Use reviewed report CSV or a document manifest from public downloads. Preserve incident dates separately from release dates; multiple files can describe one case.'})
 old['sources'].setdefault('AARO',{'status':'unavailable','url':'https://www.aaro.mil/UAP-Cases/UAP-Case-Resolution-Reports/','events':[],'lastError':'Public site returned HTTP 403 in this environment. Official released-record links remain available; no live case feed verified.'})
 old['generatedAt']=now;old['attribution']=['U.S. National Archives and Records Administration · Project Blue Book case-file metadata','GeoNames · Creative Commons Attribution · https://www.geonames.org/'];tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(old));tmp.replace(path)
if __name__=='__main__':main()
