"""Load public measurements/context for previously empty ATLAS categories.
All sources retain timestamps, provenance, sampling scope and observed/model distinctions.
Run: python3 environment_collect.py [--aqs-year 2026] [--days 30]
No credentials or unattended job are configured.
"""
import argparse,csv,datetime as dt,io,json,math,pathlib,urllib.parse,urllib.request,zipfile,xml.etree.ElementTree as ET,concurrent.futures
ROOT=pathlib.Path(__file__).parent
CITIES=[('New York',40.71,-74.01),('Los Angeles',34.05,-118.24),('Chicago',41.88,-87.63),('Houston',29.76,-95.37),('Phoenix',33.45,-112.07),('London',51.51,-.13),('Paris',48.86,2.35),('Berlin',52.52,13.40),('Delhi',28.61,77.21),('Mumbai',19.08,72.88),('Beijing',39.90,116.41),('Shanghai',31.23,121.47),('Tokyo',35.68,139.69),('Seoul',37.57,126.98),('Singapore',1.35,103.82),('Sydney',-33.87,151.21),('São Paulo',-23.55,-46.63),('Mexico City',19.43,-99.13),('Cairo',30.04,31.24),('Johannesburg',-26.20,28.04)]
BUOYS=['46042','46026','46025','44025','41013','41009','42019','42040','51001','51004']
GNSS=['ALBH','JPLM','USNO','NYA1','KOKB','WTZR','IISC']

def fetch(url,limit=64*1024*1024):
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ATLAS-Open-Science-Explorer/1.0'}),timeout=90) as r:data=r.read(limit+1)
 if len(data)>limit:raise ValueError('Source response exceeds size cap')
 return data

def number(v):
 try:
  n=float(v)
  return n if math.isfinite(n) else None
 except (TypeError,ValueError):return None

def base(id,title,source,type,time,mission,instrument,product,url,lat=None,lon=None,kind='measurement'):
 return {'id':id,'title':title,'source':source,'type':type,'time':time,'mission':mission,'instrument':instrument,'product':product,'url':url,'frame':'earth' if lat is not None and lon is not None else 'space','lat':lat,'lon':lon,'coordinateRole':'observer' if lat is not None else 'unknown','evidenceKind':kind,'analysisRole':'environmental context','status':'Insufficient data','temporalCorrelationEligible':False,'spatialCorrelationEligible':False}

def aqs_events(data,days=14):
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  with z.open(z.namelist()[0]) as f:
   selected={}
   for r in csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig')):
    if r['Sample Duration'] not in ['24 HOUR','24-HR BLK AVG'] or (number(r.get('Observation Percent')) or 0)<75:continue
    value=number(r.get('Arithmetic Mean'));lat=number(r.get('Latitude'));lon=number(r.get('Longitude'))
    if value is None or lat is None or lon is None:continue
    key=(r['State Code'],r['County Code'],r['Site Num'],r['Date Local'])
    rank=(0 if r['Sample Duration']=='24 HOUR' else 1,int(r.get('POC') or 99))
    if key not in selected or rank<selected[key][0]:selected[key]=(rank,r)
 if not selected:raise ValueError('No eligible daily EPA observations')
 latest=max(r['Date Local'] for _,r in selected.values());start=(dt.date.fromisoformat(latest)-dt.timedelta(days=days-1)).isoformat();out=[]
 for key,(_,r) in selected.items():
  if r['Date Local']<start:continue
  e=base('aqs:'+':'.join(key),f"PM2.5 daily · {r['Local Site Name'] or r['City Name'] or r['County Name']}",'EPA AQS','Air pollution',r['Date Local']+'T00:00:00Z','EPA AQS ground monitors','PM2.5 monitor','Daily PM2.5','https://aqs.epa.gov/aqsweb/airdata/',float(r['Latitude']),float(r['Longitude']))
  e.update(value=float(r['Arithmetic Mean']),units=r['Units of Measure'],intervalEnd=r['Date Local']+'T23:59:59Z',timeRole='local calendar-day label, UTC display anchor',timeUncertaintySeconds=129600,localDate=r['Date Local'],observationPercent=number(r['Observation Percent']),sampleDuration=r['Sample Duration'],poc=r['POC'],method=r['Method Name'],exceptionalEventFlag=r['Event Type'],pollutantStandard=r['Pollutant Standard'],notes='Measured daily monitor summary, not an identified anomaly. Local calendar date is shown with a UTC anchor; actual averaging interval depends on local time. Reporting lag can be months. At least 75% observation completeness; original event/method fields retained.')
  out.append(e)
 return out

def buoy_events(text,station):
 lines=text.splitlines();headers=lines[0].lstrip('#').split();byhour={}
 for line in lines[2:]:
  parts=line.split()
  if len(parts)<len(headers):continue
  r=dict(zip(headers,parts))
  try:date=dt.datetime(int(r['YY']),int(r['MM']),int(r['DD']),int(r['hh']),int(r['mm']),tzinfo=dt.timezone.utc)
  except (ValueError,KeyError):continue
  values={k:number(r.get(k)) for k in ['WTMP','WVHT','DPD','WSPD']};values={k:v for k,v in values.items() if v is not None}
  if 'WTMP' not in values and 'WVHT' not in values:continue
  key=date.strftime('%Y-%m-%dT%H')
  if key not in byhour or date.minute<byhour[key][0].minute:byhour[key]=(date,values)
 out=[]
 for key,(date,values) in byhour.items():
  e=base('ndbc:'+station['id']+':'+key,'Buoy '+station['id']+' · '+station.get('name',''),'NOAA NDBC','Ocean / water',date.isoformat(),'NOAA buoy networks','Buoy '+station['id'],'Hourly marine observations','https://www.ndbc.noaa.gov/station_page.php?station='+station['id'],float(station['lat']),float(station['lon']))
  e.update(stationId=station['id'],measurements=values,measurementUnits={'WTMP':'degC','WVHT':'m','DPD':'s','WSPD':'m/s'},notes='Observed provisional buoy data after automated source checks; one valid sample nearest the beginning of each available hour is retained. Station location is a sensor location. Missing values are omitted. Not an automatically detected ocean anomaly.')
  out.append(e)
 return out

def kp_events(data):
 if isinstance(data,list) and data and isinstance(data[0],list):data=[dict(zip(data[0],r)) for r in data[1:]]
 out=[]
 for r in data:
  value=number(r.get('Kp',r.get('kp')))
  if value is None:continue
  time=r['time_tag'].replace(' ','T').removesuffix('Z')+'Z';e=base('kp:'+time,'Planetary geomagnetic Kp '+str(value),'NOAA SWPC Kp','Magnetic / plasma',time,'NOAA geomagnetic monitoring','Ground magnetic network','Planetary Kp','https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')
  e.update(value=value,units='Kp index',intervalEnd=(dt.datetime.fromisoformat(time.replace('Z','+00:00'))+dt.timedelta(hours=3)).isoformat(),stationCount=r.get('station_count'),notes='Provisional planetary geomagnetic index aggregated over three hours. Global index with no unique Earth source point; shown in the ledger and timeline. Not a localized magnetic anomaly.')
  out.append(e)
 return out

def gnss_events(text,station,days=30):
 lines=text.splitlines();headers=lines[0].split();rows=[]
 for line in lines[1:]:
  c=line.split()
  if len(c)!=len(headers):continue
  r=dict(zip(headers,c))
  try:
   date=dt.datetime.strptime(r['YYMMMDD'],'%y%b%d').replace(tzinfo=dt.timezone.utc)
   lat=float(r['_latitude(deg)']);lon=(float(r['_longitude(deg)'])+180)%360-180
   position=[float(r['_e0(m)'])+float(r['__east(m)']),float(r['____n0(m)'])+float(r['_north(m)']),float(r['u0(m)'])+float(r['____up(m)'])]
  except (ValueError,KeyError):continue
  rows.append((date,r,lat,lon,position))
 if not rows:raise ValueError('No valid GNSS position rows')
 latest=max(x[0] for x in rows);rows=sorted((x for x in rows if x[0]>=latest-dt.timedelta(days=days-1)),key=lambda x:x[0]);baseline=rows[0];out=[]
 for date,r,lat,lon,pos in rows:
  e=base('ngl:'+station+':'+date.date().isoformat(),'GNSS '+station+' daily position','NGL GNSS','Ground deformation',date.isoformat(),'NGL GNSS network','GNSS '+station,'IGS20 daily position','https://geodesy.unr.edu/NGLStationPages/stations/'+station+'.sta',lat,lon)
  e.update(intervalEnd=date.replace(hour=23,minute=59,second=59).isoformat(),timeRole='daily position solution epoch',timeUncertaintySeconds=86400,baselineDate=baseline[0].isoformat(),positionChangeMm=dict(zip(['east','north','up'],[(x-y)*1000 for x,y in zip(pos,baseline[4])])),reportedSigmaMm={k:number(r.get(v))*1000 if number(r.get(v)) is not None else None for k,v in [('east','sig_e(m)'),('north','sig_n(m)'),('up','sig_u(m)')]},referenceFrame='IGS20',notes='Daily GNSS position solution; changes relative to the first sample in this loaded station window are context, not detected deformation events. Equipment, reference-frame, seasonal and geophysical effects are not separated. NGL final products can lag current time. Cite Blewitt, Hammond & Kreemer (2018), doi:10.1029/2018EO104623.')
  out.append(e)
 return out

def usgs_events(data,industrial=True):
 out=[]
 for f in data.get('features',[]):
  p=f['properties'];c=f['geometry']['coordinates'];e=base('usgs-industrial:'+f['id'],p.get('title') or p.get('place'),'USGS industrial blasts' if industrial else 'USGS other explosions','Industrial' if industrial else 'Other',dt.datetime.fromtimestamp(p['time']/1000,dt.timezone.utc).isoformat(),'USGS seismic networks','Seismic network','Quarry / mining blasts' if industrial else 'Other cataloged explosions',p['url'],c[1],c[0],kind='catalog event')
  e.update(analysisRole='catalog event',magnitude=p.get('mag'),magnitudeType=p.get('magType'),eventClassification=p.get('type'),depthKm=c[2],coordinateRole='source',status='Known source' if industrial else 'Insufficient data',spatialCorrelationEligible=True,temporalCorrelationEligible=True,notes='USGS source classification retained. Quarry/mining classifications indicate industrial seismic activity; no specific facility or operator is inferred.' if industrial else 'USGS classifies this signal as an explosion. Physical cause, facility and responsible party are not inferred.')
  out.append(e)
 return out

def model_events(data):
 if isinstance(data,dict):data=[data]
 out=[]
 for city,d in zip(CITIES,data):
  hourly=d.get('hourly',{});times=hourly.get('time',[])
  for i,t in enumerate(times):
   # Exclude future model times; retain past estimates only.
   date=dt.datetime.fromisoformat(t).replace(tzinfo=dt.timezone.utc)
   if date>dt.datetime.now(dt.timezone.utc):continue
   vals={k:number(hourly[k][i]) for k in ['pm2_5','pm10','nitrogen_dioxide','ozone','sulphur_dioxide','carbon_monoxide'] if k in hourly};vals={k:v for k,v in vals.items() if v is not None}
   if not vals:continue
   e=base('cams:'+city[0]+':'+t,city[0]+' · CAMS air-quality estimate','CAMS via Open-Meteo','Air pollution',date.isoformat(),'CAMS atmospheric model','Model grid','CAMS global composition','https://open-meteo.com/en/docs/air-quality-api',d['latitude'],d['longitude'],kind='model estimate')
   e.update(measurements=vals,measurementUnits={k:d.get('hourly_units',{}).get(k) for k in vals},coordinateRole='footprint',city=city[0],notes='CAMS model estimate delivered by Open-Meteo, not a ground-monitor observation or detected emission event. Selected city grid cells only; no neighborhood-scale source attribution. Past model estimates can originate from archived forecasts. Attribution: Open-Meteo and Copernicus CAMS (CC BY 4.0).')
   out.append(e)
 return out

def main():
 p=argparse.ArgumentParser();p.add_argument('--aqs-year',type=int,default=dt.datetime.now().year);p.add_argument('--days',type=int,default=30);p.add_argument('--aqs-file');p.add_argument('--buoy-stations',default=','.join(BUOYS));p.add_argument('--gnss-stations',default=','.join(GNSS));a=p.parse_args();path=ROOT/'public'/'environment.json';old=json.loads(path.read_text()) if path.exists() else {'sources':{}};now=dt.datetime.now(dt.timezone.utc).isoformat();stationsRoot=ET.fromstring(fetch('https://www.ndbc.noaa.gov/activestations.xml',5*1024*1024));stations={s.attrib['id']:s.attrib for s in stationsRoot.findall('station')};(ROOT/'public'/'buoy-stations.json').write_text(json.dumps({'retrievedAt':now,'stations':list(stations.values())}))
 def water():
  out=[];errors={}
  def one(id):
   try:return buoy_events(fetch('https://www.ndbc.noaa.gov/data/realtime2/'+id+'.txt',4*1024*1024).decode(),stations[id])
   except Exception as ex:errors[id]=str(ex);return []
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
   for rows in pool.map(one,a.buoy_stations.split(',')):out.extend(rows)
  return out,{'stationErrors':errors,'scope':'Selected NDBC stations; hourly subsample of available real-time files, typically about 45 days. Not the full buoy network.'}
 def ground():
  out=[];errors={}
  def one(id):
   try:return gnss_events(fetch('https://geodesy.unr.edu/gps_timeseries/IGS20/tenv3/IGS20/'+id+'.tenv3',8*1024*1024).decode(),id,a.days)
   except Exception as ex:errors[id]=str(ex);return []
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
   for rows in pool.map(one,a.gnss_stations.split(',')):out.extend(rows)
  return out,{'stationErrors':errors,'scope':'Latest '+str(a.days)+' available daily solutions for selected stations; not a global deformation-event catalog.'}
 start=(dt.datetime.now(dt.timezone.utc)-dt.timedelta(days=a.days)).date().isoformat()
 def blast():
  rows=[]
  for kind in ['quarry blast','mining explosion']:
   url='https://earthquake.usgs.gov/fdsnws/event/1/query?'+urllib.parse.urlencode({'format':'geojson','eventtype':kind,'starttime':start,'limit':5000,'orderby':'time'})
   rows.extend(usgs_events(json.loads(fetch(url))))
  return rows,{'scope':'USGS quarry/mining classifications in the requested date range; max 5,000 per type.'}
 aqurl=f'https://aqs.epa.gov/aqsweb/airdata/daily_88101_{a.aqs_year}.zip'
 modelurl='https://air-quality-api.open-meteo.com/v1/air-quality?'+urllib.parse.urlencode({'latitude':','.join(str(c[1]) for c in CITIES),'longitude':','.join(str(c[2]) for c in CITIES),'hourly':'pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide','past_days':7,'forecast_days':1,'timezone':'UTC','domains':'cams_global'})
 jobs={
 'EPA AQS':lambda:(aqs_events(pathlib.Path(a.aqs_file).read_bytes() if a.aqs_file else fetch(aqurl)),{'url':aqurl,'scope':'Latest 14 available daily PM2.5 dates in the annual public file; monitor/day deduplication; completeness ≥75%. Reporting lag is explicit.'}),
 'NOAA NDBC':water,
 'NOAA SWPC Kp':lambda:(kp_events(json.loads(fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'))),{'url':'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json','scope':'Provisional three-hour planetary index; no unique mapped location.'}),
 'NGL GNSS':ground,
 'USGS industrial blasts':blast,
 'USGS other explosions':lambda:(usgs_events(json.loads(fetch('https://earthquake.usgs.gov/fdsnws/event/1/query?'+urllib.parse.urlencode({'format':'geojson','eventtype':'explosion','starttime':start,'limit':5000,'orderby':'time'}))),False),{'scope':'Other explosion classifications; no facility or cause attribution.'}),
 'CAMS via Open-Meteo':lambda:(model_events(json.loads(fetch(modelurl))),{'url':'https://open-meteo.com/en/docs/air-quality-api','scope':'Past 7 days plus current past hours at 20 city grid cells. Model context, not observed pollution events.','attribution':'Open-Meteo and Copernicus CAMS · CC BY 4.0'})}
 def job(item):
  name,fn=item
  try:
   events,meta=fn();events=list({e['id']:e for e in events}.values())
   item={'events':events,'retrievedAt':now,'status':'available',**meta}
   if events:item.update(start=min(e['time'] for e in events),end=max(e.get('intervalEnd',e['time']) for e in events))
   print(name+': '+str(len(events))+' records',flush=True);return name,item
  except Exception as ex:
   item=old['sources'].get(name,{'events':[]});item.update(status='stale' if item['events'] else 'unavailable',lastError=str(ex),lastAttemptAt=now);print(name+': '+str(ex),flush=True);return name,item
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  for name,item in pool.map(job,jobs.items()):old['sources'][name]=item
 old['generatedAt']=now;tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(old));tmp.replace(path)
if __name__=='__main__':main()
