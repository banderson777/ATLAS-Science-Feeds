"""Download the public CC BY UCDP candidate release; no API credentials needed."""
import csv, io, json, urllib.request, datetime, math
from pathlib import Path
VERSION='26.01.26.09'
URL='https://ucdp.uu.se/downloads/candidateged/GEDEvent_v26_01_26_09.csv'
GEO={1:'Known coded place (town/village; not a precise weapon or unit position)',2:'Within approximately 25 km of coded point',3:'Second-order administrative-area reference',4:'First-order administrative-area reference',5:'Linear feature or broad informal-area reference',6:'Country reference',7:'International waters or airspace reference'}
KIND={1:'State-based conflict',2:'Non-state conflict',3:'One-sided violence'}
def number(v):
    try:
        n=float(v)
        return n if math.isfinite(n) else None
    except (ValueError,TypeError):return None
def normalize(r):
    if not str(r['id']).isdigit():raise ValueError('Invalid UCDP id')
    a=r['date_start'][:10];b=r['date_end'][:10]
    datetime.date.fromisoformat(a);datetime.date.fromisoformat(b)
    if a>b:raise ValueError('Reversed occurrence interval')
    lat,lon=number(r['latitude']),number(r['longitude']);p=int(r['where_prec']);v=KIND[int(r['type_of_violence'])]
    if lat is None or lon is None or not(-90<=lat<=90 and -180<=lon<=180):lat=lon=None
    low,best,high=[number(r[x]) for x in ['low','best','high']]
    if any(n is None or n<0 for n in [low,best,high]):raise ValueError('Invalid fatality values')
    warnings=[] if low<=best<=high else ['Source fatality estimates are not ordered low ≤ best ≤ high; preserved as published, not treated as a valid uncertainty interval.']
    return dict(dataQualityWarnings=warnings,id='ucdp:'+r['id'],title=v+' · '+r['country']+' · '+r['where_coordinates'],source='UCDP Candidate',type='Conflict / war',time=a+'T00:00:00Z',intervalEnd=b+'T23:59:59.999Z',timeRole='Reported occurrence date interval; UTC boundaries for filtering only, not a known time of day',timePrecision='day' if r['date_prec']=='1' else 'date interval',sourceDatePrecision=int(r['date_prec']),frame='earth' if lat is not None else 'unknown',lat=lat,lon=lon,coordinateRole='source' if p<=2 else 'reported_area',locationPrecision=GEO[p],locationUncertaintyKm=25 if p==2 else None,sourceGeoPrecision=p,locationLabel=r['where_coordinates'],country=r['country'],region=r['region'],admin1=r['adm_1'],admin2=r['adm_2'],violenceType=v,conflictId=r['conflict_new_id'],conflictName=r['conflict_name'],dyadId=r['dyad_new_id'],dyadName=r['dyad_name'],sideA=r['side_a'],sideAId=r['side_a_new_id'],sideB=r['side_b'],sideBId=r['side_b_new_id'],fatalitiesLow=low,fatalitiesBest=best,fatalitiesHigh=high,civilianFatalities=number(r['deaths_civilians']),sourceCount=int(r['number_of_sources']),sourceOffices=r['source_office'],codingStatus=r['code_status'],evidenceKind='reported observation',analysisRole='conflict context',temporalCorrelationEligible=False,spatialCorrelationEligible=False,status='Insufficient data',mission='UCDP organized violence monitoring',instrument='Curated public reporting',product='Candidate '+VERSION,url='https://ucdp.uu.se/downloads/',version=VERSION,description=f"UCDP provisionally codes {v.lower()} in {r['where_coordinates']}, {r['country']}, between {a} and {b}. Coded sides: {r['side_a']} / {r['side_b']}. Source direct-fatality estimates: low {low:g}, best {best:g}, high {high:g}. This summary is generated from coded fields, not an eyewitness narrative.",notes='Monthly/quarterly candidate records may be revised or removed. Sides are source-coded roles, not a claim about who initiated an incident. Civilians are an affected population, not an armed actor. No inference about responsibility for nearby science observations. Default correlation exclusion; optional context comparisons use date intervals and reference points.')
def main():
    with urllib.request.urlopen(URL,timeout=60) as r:raw=r.read(25_000_001)
    if len(raw)>25_000_000:raise ValueError('Release exceeds 25 MB limit')
    records=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    events={}
    for r in records:
        e=normalize(r);events[e['id']]=e
    rows=list(events.values());rows.sort(key=lambda e:e['time'])
    if not rows or len(rows)>30000:raise ValueError('Unexpected record count')
    out=dict(source='UCDP Candidate',version=VERSION,url=URL,license='CC BY 4.0',attribution='Uppsala Conflict Data Program. Hegre, Håvard, Mihai Croicu, Kristine Eck and Stina Högbladh (2020), Introducing the UCDP Candidate Events Dataset, Research & Politics. DOI: 10.1177/2053168020935257. Codebook: Högbladh (2026), v1.5.',retrievedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),start=min(e['time'] for e in rows),end=max(e['intervalEnd'] for e in rows),scope='Global January–September 2026 candidate release; lethal organized violence under UCDP definitions, not all conflicts, protests or military activity. Delayed provisional snapshot, not live.',events=rows)
    out['defaults']={k:rows[0][k] for k in ['source','type','timeRole','evidenceKind','analysisRole','temporalCorrelationEligible','spatialCorrelationEligible','mission','instrument','product','url','version','notes']}
    out['geoPrecisionLabels']=GEO
    for e in rows:
        for k in ['description','locationPrecision','timeRole','evidenceKind','analysisRole','temporalCorrelationEligible','spatialCorrelationEligible','mission','instrument','product','url','version','notes']:e.pop(k,None)
    p=Path(__file__).parent/'public/conflicts.json';p.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
    print(json.dumps(dict(records=len(rows),countries=len(set(e['country'] for e in rows)),start=out['start'],end=out['end'],bytes=p.stat().st_size)))
if __name__=='__main__':main()
