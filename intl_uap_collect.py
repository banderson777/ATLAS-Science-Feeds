"""Paced, cached official UAP publication collector. No witness narratives/media are published.
Downloads are retained in ignored .cache-international/ for reproducible extraction.
"""
from pathlib import Path
import datetime as dt,hashlib,json,re,time,sys,unicodedata,urllib.parse
import requests,threading
from bs4 import BeautifulSoup
ROOT=Path(__file__).parent
CACHE=ROOT/'.cache-international';CACHE.mkdir(exist_ok=True)
ALLOWED={'www.aeronautica.difesa.it','www.argentina.gob.ar','sefaa.dgac.gob.cl','download.geonames.org'}
LAST={}
FETCH_LOCK=threading.Lock();CLIENTS=threading.local();HALT=threading.Event()
class RateLimited(RuntimeError):pass
def fetch(url):
 u=urllib.parse.urlparse(url)
 if u.scheme!='https' or u.hostname not in ALLOWED:raise ValueError('Unapproved source '+url)
 key=hashlib.sha256(url.encode()).hexdigest();path=CACHE/key
 if path.exists():return path.read_bytes()
 with FETCH_LOCK:
  if HALT.is_set():raise RateLimited('Source collection paused after provider rate limit')
  wait=2-(time.monotonic()-LAST.get(u.hostname,0))
  if wait>0:time.sleep(wait)
  LAST[u.hostname]=time.monotonic()
 if not hasattr(CLIENTS,'session'):CLIENTS.session=requests.Session()
 r=CLIENTS.session.get(url,headers={'User-Agent':'ATLAS-open-science-research/1.0 (public official case metadata; cached)'},timeout=90)
 if r.status_code==429:HALT.set();raise RateLimited('Provider rate limit; stop and retry later: '+url)
 r.raise_for_status()
 if len(r.content)>40*1024*1024:raise ValueError('Source exceeds 40 MB')
 path.write_bytes(r.content);path.with_suffix('.meta.json').write_text(json.dumps({'url':url,'retrievedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'sha256':hashlib.sha256(r.content).hexdigest()}));return r.content

def soup(url):return BeautifulSoup(fetch(url),'html.parser')
def pdf_links(page,url):
 out=[]
 for tag in page.find_all(True):
  for name in ['href','src','data']:
   ref=tag.get(name,'')
   if isinstance(ref,str) and '.pdf' in ref.lower():
    link=urllib.parse.urljoin(url,ref)
    if link not in [x['url'] for x in out]:out.append({'url':link,'label':tag.get_text(' ',strip=True)[:160]})
 return out

def pdf_pages(url):
 import subprocess
 data=fetch(url);key=hashlib.sha256(url.encode()).hexdigest();path=CACHE/key;output=CACHE/(key+'.pages.json')
 if output.exists():return json.loads(output.read_text())
 win=lambda p:'C:/'+str(p.resolve()).split('/mnt/c/',1)[1]
 result=subprocess.run(['/mnt/c/Users/bande/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe',win(ROOT/'extract_official_pdf.py'),win(path)],capture_output=True,text=True,timeout=180)
 if result.returncode:raise RuntimeError('PDF text extraction failed: '+result.stderr[-400:])
 pages=json.loads(result.stdout);output.write_text(json.dumps(pages));return pages

SOURCES={'Italy Aeronautica Militare':'https://www.aeronautica.difesa.it/ovni/','Argentina CIAE':'https://www.argentina.gob.ar/fuerzaaerea/centro-de-identificacion-aeroespacial','Chile SEFAA':'https://sefaa.dgac.gob.cl/2025/12/03/casos-noviembre-2025/'}
def discover():
 for name,url in SOURCES.items():
  links=pdf_links(soup(url),url);print(name,json.dumps(links,ensure_ascii=False))
  (CACHE/(name.split()[0]+'.json')).write_text(json.dumps(links,ensure_ascii=False,indent=2))

def compact(text):return re.sub(r'[ \t]+',' ',text).strip()
def norm(text):return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',text).encode('ascii','ignore').decode().lower()).strip()
MONTHS={m:i+1 for i,m in enumerate(['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])}
MONTHS.update({k[:3]:v for k,v in list(MONTHS.items())});MONTHS.update({'setiembre':9,'set':9,'sept':9})
def occurrence_period(value):
 s=norm(value).replace(' de ',' ').replace(' del ',' ');s=re.sub(r'(?<=\d) (?=\d{4}\b)',' ',s)
 # Only explicit four-digit years; no expansion of ambiguous two-digit years.
 candidates=[]
 for m in re.finditer(r'(?<!\d)(\d{1,2})\s+(\d{1,2})\s+(\d{4})(?!\d)',s):
  try:candidates.append(dt.date(int(m[3]),int(m[2]),int(m[1])))
  except ValueError:pass
 for m in re.finditer(r'(?<!\d)(\d{1,2})\s+([a-z]+)\s+(\d{4})(?!\d)',s):
  if m[2] not in MONTHS:continue
  try:candidates.append(dt.date(int(m[3]),MONTHS[m[2]],int(m[1])))
  except ValueError:pass
 dates=sorted(set(d for d in candidates if dt.date(1800,1,1)<=d<=dt.datetime.now(dt.timezone.utc).date()))
 # Explicit numeric same-month ranges, e.g. 12 al 19/1/2025 or 19-20/08/1993.
 m=re.search(r'(?<!\d)(\d{1,2})\s*(?:al|a|-)\s*(\d{1,2})\s*/\s*(\d{1,2})\s*/\s*(\d{4})',value,re.I)
 if m:
  try:
   a=dt.date(int(m[4]),int(m[3]),int(m[1]));b=dt.date(int(m[4]),int(m[3]),int(m[2]));return (a,b,'day range') if a<=b else None
  except ValueError:return None
 m=re.search(r'(?<!\d)(\d{1,2})\s*(?:al|a|-|y)\s*(\d{1,2})\s+(?:de\s+)?([A-Za-z]+)\s+(?:de\s+)?(\d{4})',value,re.I)
 if m and norm(m[3]) in MONTHS:
  try:
   a=dt.date(int(m[4]),MONTHS[norm(m[3])],int(m[1]));b=dt.date(int(m[4]),MONTHS[norm(m[3])],int(m[2]));return (a,b,'day range') if a<=b else None
  except ValueError:return None
 if len(dates)==1:return dates[0],dates[0],'day'
 if len(dates)>1:return None
 m=re.fullmatch(r'([A-Za-z]+|\d{1,2})\s*/\s*(\d{4})',value.strip())
 if m:
  import calendar
  month=int(m[1]) if m[1].isdigit() else MONTHS.get(norm(m[1]));year=int(m[2])
  if month and 1<=month<=12 and year<=dt.datetime.now().year:return dt.date(year,month,1),dt.date(year,month,calendar.monthrange(year,month)[1]),'month'
 return None

def gazetteer():
 import zipfile,io
 out={}
 for cc in ['IT','AR','CL']:
  entries={}
  with zipfile.ZipFile(io.BytesIO(fetch('https://download.geonames.org/export/dump/'+cc+'.zip'))) as z:
   for line in z.read(cc+'.txt').decode().splitlines():
    f=line.split('\t')
    if len(f)<19 or f[6]!='P' or f[7] in ['PPLQ','PPLW','PPLH']:continue
    record={'lat':float(f[4]),'lon':float(f[5]),'geonamesId':f[0],'name':f[1],'country':cc,'admin1':f[10],'timezone':f[17]}
    for name in [f[1],f[2],*f[3].split(',')]:
     if name:entries.setdefault(norm(name),{})[f[0]]=record
  out[cc]=entries
 return out

def resolve_place(value,cc,index):
 aliases={'va gesell':'villa gesell','va carlos paz':'villa carlos paz','va mercedes':'villa mercedes','va paranacito':'villa paranacito','c del monte':'capilla del monte','m del plata':'mar del plata','ciudad de buenos aires':'buenos aires','ciudad autonoma de buenos aires':'buenos aires','capital federal':'buenos aires','c a b a':'buenos aires','salta capital':'salta','cordoba capital':'cordoba','neuquen capital':'neuquen','fraz roselle':'roselle'}
 raw=re.sub(r'\([^)]*\)','',value).strip();key=norm(raw);key=aliases.get(key,key)
 records=list(index[cc].get(key,{}).values())
 return records[0] if len(records)==1 else None

def outcome_arg(block):
 labels=set(re.findall(r'CONCLUSI[ÓO]N[^\n]{0,65}?(?:TIPO|Tipo)\s*[“"\'(]*([AB])\b',block,re.I))
 labels={x.upper() for x in labels}
 if labels=={'A'}:return 'explained','Known source','CIAE type A — source considers the case definitely explained'
 if labels=={'B'}:return 'probable explanation','Insufficient data','CIAE type B — source considers an explanation strongly supported'
 return 'unassessed','Insufficient data','Case assessment not unambiguously extracted; consult the cited case pages'

def outcome_chile(text,closure):
 n=norm(text);causes={'insecto':'Insect / imaging proximity','ave':'Bird','pajaro':'Bird','starlink':'Starlink satellites','satelit':'Satellite','radiosonda':'Radiosonde / balloon','globo':'Balloon','dron':'Drone','aeronave':'Aircraft','avion':'Aircraft','helicoptero':'Helicopter','reflejo':'Optical reflection','venus':'Astronomical object','jupiter':'Astronomical object','meteoro':'Meteor'}
 # A closed case does not automatically establish an identification.
 if re.search(r'no (?:se )?(?:pudo|fue posible|logro)|no identificado|indeterminado|insuficiente',n):return 'unassessed','Insufficient data',closure,None
 if 'posiblemente' in norm(closure) or any(x in n for x in ['probable','compatible','posible','podria','parece']):return 'probable explanation','Insufficient data',closure,None
 if 'corresponde' in n or 'se identifico' in n:
  for token,cause in causes.items():
   pattern=r'\baves?\b' if token=='ave' else r'\bmeteoros?\b|\bmeteorito' if token=='meteoro' else r'\b'+re.escape(token)
   if re.search(pattern,n):return 'explained','Known source',closure,cause
 return 'unassessed','Insufficient data',closure,None

def make_event(source,case,dates,index):
 from zoneinfo import ZoneInfo
 point=resolve_place(case.get('location',''),case['country'],index) if case.get('location') else None
 a,b,precision=dates;timezone=point.get('timezone') if point else None
 if timezone:
  tz=ZoneInfo(timezone);start=dt.datetime.combine(a,dt.time(),tzinfo=tz).astimezone(dt.timezone.utc);end=dt.datetime.combine(b+dt.timedelta(days=1),dt.time(),tzinfo=tz).astimezone(dt.timezone.utc)-dt.timedelta(seconds=1)
 else:
  # Unknown local zone: preserve a conservative global date envelope, never exact simultaneity.
  start=dt.datetime.combine(a,dt.time(),tzinfo=dt.timezone.utc)-dt.timedelta(hours=14);end=dt.datetime.combine(b+dt.timedelta(days=1),dt.time(),tzinfo=dt.timezone.utc)+dt.timedelta(hours=12)-dt.timedelta(seconds=1)
 label=case.get('location') or 'Locality not extracted';ident=case['id'];url=case['url']+'#page='+str(case['page'])
 e={'id':ident,'caseId':ident,'sourceEventId':ident,'title':source+' · '+case['reference']+' · '+label,'source':source,'mission':'UAP reporting programs','instrument':'Official case publication','product':source+' case metadata','type':'UAP report','time':start.isoformat().replace('+00:00','Z'),'intervalEnd':end.isoformat().replace('+00:00','Z'),'originalOccurrenceDate':case['date'],'originalLocalStart':a.isoformat(),'originalLocalEnd':b.isoformat(),'timePrecision':precision,'timeRole':'reported_occurrence','timeSource':case['dateSource'],'timezone':timezone,'timezoneSource':'GeoNames locality timezone; occurrence clock time not assumed' if timezone else 'Unspecified; conservative UTC date envelope','frame':'earth' if point else 'unknown','lat':point['lat'] if point else None,'lon':point['lon'] if point else None,'coordinateRole':'observer' if point else 'unknown','locationPrecision':'reported locality reference point' if point else 'unmapped reported locality','locationUncertaintyKm':None,'locationLabel':label,'country':point['country'] if point else None,'sourceCountry':case['country'],'status':case['status'],'sourceClassification':case['classification'],'sourceOutcome':case['outcome'],'sourceExplanationCategory':case.get('cause'),'temporalCorrelationEligible':False,'spatialCorrelationEligible':False,'evidenceKind':'reported observation','url':url,'documentId':case['documentId'],'sourcePage':case['page'],'dateSourcePage':case.get('dateSourcePage',case['page']),'sourceLineage':{'root':source},'description':f"Official published case metadata for {label}; the reported occurrence date is {case['date']}. Source assessment: {case['classification']}. Outcome: {case['outcome']}. This is a reported case, not an independently verified object or sensor detection.",'notes':'Source conclusions are attributed to the publishing agency. Locality points represent reported areas, not object positions or trajectories. Day/range precision is retained; report, resolution and publication dates are separate. Unclear occurrence dates remain document-only. Excluded from default correlations; optional comparisons are context-only.'}
 if point:e.update(geonamesId=point['geonamesId'],locationSource='https://www.geonames.org/'+point['geonamesId'],locationAttribution='GeoNames · CC BY',geocodeMethod='Unique exact populated-place name / documented abbreviation match in source country')
 for k in ['reportedAt','resolvedAt','publicationUrl']:e[k]=case.get(k)
 return e

def build_argentina(index):
 source='Argentina CIAE / CEFAE';documents=[];events=[];audit=[]
 for link in json.loads((CACHE/'Argentina.json').read_text()):
  if 'resolución de casos' not in link['label']:continue
  url=link['url'];year=int(re.search(r'20\d\d',link['label'])[0]);pages=pdf_pages(url);documentId='intl:argentina:report:'+str(year);documents.append({'id':documentId,'source':source,'title':'CIAE / CEFAE case-resolution report '+str(year),'url':url,'kind':'Official annual case-resolution report','description':'Source annual report. Date range is the reporting year, not a shared occurrence date. Individual cases can predate it.','pageCount':len(pages)})
  indexpages=[];begun=False
  for p in pages[:7]:
   if 'NDICE' in p.upper():begun=True
   if begun and re.search(r'P[áa]g\.',p):indexpages.append(p)
   elif begun and indexpages:break
  rows=[]
  for p in indexpages:
   normalized=compact(p)
   for match in re.finditer(r'(?m)^\s*(?:(\d+)\)\s*)?((?:INFORME PRELIMINAR )?CASO[^\n]+?)\s+P[áa]g\.\s*(\d+)',normalized,re.I):
    label=match[2];number=match[1] or str(len(rows)+1);printed=int(match[3]);rows.append((number,label,printed,pages.index(p)+1))
  page_map={}
  for i,p in enumerate(pages):
   m=re.match(r'^\s*(\d+)\s*\n',p)
   if m:page_map.setdefault(int(m[1]),i)
  seen=set()
  for n,label,printed,indexPage in rows:
   if (printed,n) in seen:continue
   seen.add((printed,n));start=page_map.get(printed);nexts=[page_map[p] for _,_,p,_ in rows if p>printed and p in page_map];stop=min(nexts) if nexts else len(pages);block='\n'.join(pages[start:stop]) if start is not None else '';outcome,status,classification=outcome_arg(block)
   # Dates come only from case-index parentheses; annual-report labels never substitute.
   groups=re.findall(r'\(([^()]*)\)',label);date=next((g for g in reversed(groups) if occurrence_period(g)),None);dates=occurrence_period(date) if date else None
   without=re.sub(r'\([^)]*\)','',label);after=re.split(r'[–—]|\s-\s',without);location=''
   if len(after)>1:
    candidate=after[-1].strip(' -;,.');candidate=re.split(r'[,;]|\b(?:Prov|Pcia)\b',candidate,flags=re.I)[0].strip(' .')
    if candidate and not re.match(r'^(?:Prov|Pcia|durante|vuelo|en vuelo|Mar Argentino|Ruta|RN )',candidate,re.I):location=candidate
   if not location:
    candidate=re.sub(r'^CASO\s+','',without,flags=re.I);candidate=re.split(r'[,;]|[–—]|\s-\s',candidate)[0].strip(' .');candidate=re.sub(r'\s+[IVX]+$','',candidate)
    if resolve_place(candidate,'AR',index):location=candidate
   case={'id':f'intl:argentina:{year}:{printed}:{n}','documentId':documentId,'reference':f'{year} report, case {n}','page':start+1 if start is not None else indexPage,'dateSourcePage':indexPage,'url':url,'country':'AR','location':location,'date':date,'dateSource':'Explicit occurrence period in official annual case index','outcome':outcome,'status':status,'classification':classification}
   if dates:events.append(make_event(source,case,dates,index))
   audit.append({'id':case['id'],'documentId':documentId,'page':case['page'],'date':date,'location':location,'disposition':'dated case' if dates else 'document only: no unambiguous occurrence date','outcome':outcome})
  print('ARG',year,len(rows),'indexed cases',flush=True)
 return source,documents,events,audit

def build_chile(index):
 source='Chile DGAC SEFAA';documents=[];events=[];audit=[]
 for i,link in enumerate(json.loads((CACHE/'chile-documents.json').read_text())):
  url=link['url'];number=re.search(r'CASO[-_ ]*(?:N[^\d]*)?(\d+)',urllib.parse.unquote(url),re.I);caseId=number[1] if number else hashlib.sha256(url.encode()).hexdigest()[:12];documentId='intl:chile:'+caseId+':'+hashlib.sha256(url.encode()).hexdigest()[:8]
  doc={'id':documentId,'source':source,'title':'SEFAA case '+caseId,'url':url,'kind':'Official case-resolution report','publicationUrl':link['publicationUrl']};documents.append(doc)
  try:
   pages=pdf_pages(url);first=compact(pages[0]);whole=compact('\n'.join(pages));header=re.search(r'Lugar:\s*(.*?)\s+Regi[oó]n:\s*(.*?)\s+Clasificaci[oó]n:\s*([^\n]+)',first,re.I);location=header[1].strip() if header else '';closure=header[3].strip() if header else 'Not extracted'
   summaryStart=header.end() if header else 0;summaryEnd=re.search(r'Descripci[oó]n|Investigaci[oó]n',first[summaryStart:],re.I);summary=first[summaryStart:summaryStart+summaryEnd.start()] if summaryEnd else '';dates=occurrence_period(summary)
   if norm(closure)=='posiblemente':closure='Posiblemente resuelto'
   if dates:date=dates[0].isoformat() if dates[0]==dates[1] else dates[0].isoformat()+' through '+dates[1].isoformat()
   else:date=None
   conclusion=re.search(r'Conclusi[oó]n(?:es)?:',whole,re.I)
   conclusionText=''
   if conclusion:
    preceding=whole[:conclusion.start()];boundary=list(re.finditer(r'\n\s*\n',preceding));begin=boundary[-1].end() if boundary else conclusion.start();conclusionText=whole[begin:]
   outcome,status,classification,cause=outcome_chile(conclusionText,closure)
   doc.update(pageCount=len(pages),locationLabel=location,sourceClassification=classification,description='Source case assessment: '+classification+'. Closure and occurrence dates are separate.')
   case={'id':documentId+':occurrence','documentId':documentId,'reference':'case '+caseId,'page':1,'url':url,'country':'CL','location':location,'date':date,'dateSource':'Explicit observation date in the report summary (not filename or report date)','outcome':outcome,'status':status,'classification':classification,'cause':cause,'publicationUrl':link['publicationUrl']}
   reportdates=[re.sub(r'\s+','',x) for x in re.findall(r'\b\d{2}\s*-\s*\d{2}\s*-\s*\d{4}\b',first[:500])];case['reportedAt']=reportdates[0] if reportdates else None;case['resolvedAt']=reportdates[1] if len(reportdates)>1 else None
   if dates:
    event=make_event(source,case,dates,index);event['sourceEventId']='sefaa:'+caseId;event['publisherCaseId']=caseId;events.append(event)
   audit.append({'id':documentId,'date':date,'location':location,'outcome':outcome,'disposition':'dated case' if dates else 'document only: no single explicit observation date in summary'})
  except RateLimited:raise
  except Exception as ex:
   doc['description']='Text acquisition/extraction unavailable; retained as document only.';audit.append({'id':documentId,'disposition':'document only: extraction error','error':str(ex)[:180]})
  if i%10==0:print('CHILE',i+1,'/',len(documents),'processed;',len(events),'dated',flush=True)
 return source,documents,events,audit

def build_italy(index):
 source='Italy Aeronautica Militare';data=json.loads((ROOT/'intl-italy-reviewed.json').read_text());documentId='intl:italy:archive:1991-2000';doc={'id':documentId,'source':source,'title':'Aeronautica Militare OVNI archive 1991–2000','url':data['sourceUrl'],'kind':'Official historical case register','pageCount':122,'description':'Partial browser-text extraction. Direct requests returned a placeholder; unparsed pages and recent annual reports are not represented as incidents.'};events=[];audit=[]
 for r in data['rows']:
  dates=occurrence_period(r['date']);case={'id':f"intl:italy:1991-2000:page-{r['page']}",'documentId':documentId,'reference':'archive PDF page '+str(r['page']),'page':r['page'],'url':r['sourceUrl'],'country':'IT','location':re.sub(r'\s*\([^)]*\)','',r['location']),'date':r['date'],'dateSource':'Official archive occurrence-date column; clock times retained separately and not assumed UTC','outcome':'unresolved' if r['classification']=='OVNI' else 'unassessed','status':'Unknown source' if r['classification']=='OVNI' else 'Insufficient data','classification':'Source catalogs event as OVNI; this does not establish an extraordinary origin' if r['classification']=='OVNI' else 'Assessment not extracted'}
  if dates:
   event=make_event(source,case,dates,index);event['reportedLocalClockTime']=r['reportedLocalTime'];events.append(event)
  audit.append({'id':case['id'],'page':r['page'],'date':r['date'],'location':case['location'],'disposition':'dated case' if dates else 'document only: unparsed date'})
 return source,[doc],events,audit

def build_all():
 index=gazetteer();sources={};audits={}
 for builder in [build_argentina,build_italy,build_chile]:
  name,documents,events,audit=builder(index);times=[e['time'] for e in events];ends=[e['intervalEnd'] for e in events]
  retrievals=[]
  for document in documents:
   metadata=CACHE/(hashlib.sha256(document['url'].encode()).hexdigest()+'.meta.json')
   if metadata.exists():
    provenance=json.loads(metadata.read_text());document['sourceSha256']=provenance['sha256'];document['retrievedAt']=provenance['retrievedAt'];retrievals.append(provenance['retrievedAt'])
   elif name.startswith('Italy'):
    document['extractionMethod']='Official PDF browser-text table extraction; direct file fetch unavailable';retrievals.append(json.loads((ROOT/'intl-italy-reviewed.json').read_text())['retrievedAt'])
  sources[name]={'status':'available','url':SOURCES['Argentina CIAE'] if name.startswith('Argentina') else SOURCES['Italy Aeronautica Militare'] if name.startswith('Italy') else 'https://sefaa.dgac.gob.cl/','retrievedAt':max(retrievals) if retrievals else dt.datetime.now(dt.timezone.utc).isoformat(),'events':events,'documents':documents,'recordCount':len(events),'locatedCount':sum(e['frame']=='earth' for e in events),'start':min(times) if times else None,'end':max(ends) if ends else None,'notes':('Official case metadata snapshot. '+('Annual reports 2015–2025; only explicitly dated case-index entries are plotted. ' if name.startswith('Argentina') else 'Partial 1991–2000 historical archive; recent annual reports not acquired. ' if name.startswith('Italy') else 'Case PDFs linked from publications in 2025–2026, including late-2024 cases. ')+'Source conclusions are retained. Locality coordinates are approximate GeoNames references; ambiguous matches remain unlocated. Not a live feed or complete national inventory.'),'extractionSummary':{'documents':len(documents),'indexedItems':len(audit),'datedCases':len(events),'locatedCases':sum(e['frame']=='earth' for e in events),'documentOnlyItems':sum(not a['disposition'].startswith('dated') for a in audit)}};audits[name]=audit
  print(name,sources[name]['extractionSummary'],flush=True)
 data={'generatedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'methodVersion':'international-official-uap-1','sources':sources,'attribution':['Official published case metadata: DGAC SEFAA (Chile), CIAE/CEFAE (Argentina), Aeronautica Militare (Italy).','GeoNames locality references · CC BY · https://www.geonames.org/'],'notes':'No witness names, full narratives, images or media bundles are republished. No occurrence date inferred from report year, filename, release date or publication timestamp.'}
 dest=ROOT/'public/international-uap.json';tmp=dest.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')));tmp.replace(dest);(ROOT/'public/international-uap-audit.json').write_text(json.dumps({'generatedAt':data['generatedAt'],'sources':audits},ensure_ascii=False,separators=(',',':')))

def discover_chile():
 months=set()
 for year in [2026,2025]:
  url=f'https://sefaa.dgac.gob.cl/{year}/';seen=set()
  for _ in range(5):
   if not url or url in seen:break
   seen.add(url);page=soup(url)
   months.update(a['href'] for a in page.select('a[href]') if re.search(r'/\d{4}/\d{2}/\d{2}/casos-',a['href']))
   nxt=page.select_one('a.next.page-numbers');url=nxt['href'] if nxt else None
 rows=[]
 for url in sorted(months):
  rows.extend({**r,'publicationUrl':url} for r in pdf_links(soup(url),url) if 'sefaa.dgac.gob.cl' in r['url'] and re.search(r'CASO',r['url'],re.I))
 (CACHE/'chile-documents.json').write_text(json.dumps(list({r['url']:r for r in rows}.values()),ensure_ascii=False))

def prefetch_chile():
 from concurrent.futures import ThreadPoolExecutor,as_completed
 links=json.loads((CACHE/'chile-documents.json').read_text());missing=[r['url'] for r in links if not (CACHE/hashlib.sha256(r['url'].encode()).hexdigest()).exists()]
 print('Uncached Chile PDFs:',len(missing),flush=True)
 # Two in-flight reads at most; one provider request starts every two seconds globally.
 with ThreadPoolExecutor(max_workers=2) as executor:
  futures={executor.submit(fetch,u):u for u in missing}
  for i,future in enumerate(as_completed(futures)):
   try:future.result()
   except RateLimited:
    for f in futures:f.cancel()
    raise
   except Exception as ex:print('Acquisition issue:',futures[future],str(ex)[:100],flush=True)
   if i%20==0:print('Chile acquisitions:',i+1,'/',len(missing),flush=True)

if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--discover',action='store_true');parser.add_argument('--prefetch',action='store_true');parser.add_argument('--build',action='store_true');args=parser.parse_args()
 if args.discover:discover();discover_chile()
 if args.prefetch:prefetch_chile()
 if args.build:build_all()
