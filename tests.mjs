import assert from 'node:assert/strict';
import {validEvent,km,correlate} from './public/core.mjs';
const a={id:'a',source:'one',type:'Seismic',title:'test',time:'2026-01-01T00:00:00Z',frame:'earth',lat:0,lon:0,status:'Unknown source'};
assert(validEvent(a));assert(!validEvent({...a,lat:100}));assert(!validEvent({...a,frame:'sky'}));assert(!validEvent({...a,time:'bad'}));assert(!validEvent({...a,lon:null}));
assert(Math.abs(km(a,{...a,lon:1})-111.195)<.01);assert(Math.abs(km({...a,lon:179.9},{...a,lon:-179.9})-22.239)<.01);
const b={...a,id:'b',source:'two',time:'2026-01-01T01:00:00Z',lon:.1};assert.equal(correlate([a,b],20,2).length,1);assert.equal(correlate([a,b],1,2).length,0);assert.equal(correlate([a,b],20,.5).length,0);assert.equal(correlate([a,{...b,source:'one'}],20,2).length,0);assert.equal(correlate([a,{...b,frame:'space'}],20,2).length,0);
console.log('All scientific screening and validation checks passed.');
import {csvRows,firmsEvents,gibsURL,pointTask} from './public/science.mjs';
assert.deepEqual(csvRows('a,b\r\n"hello, world","a""b"\r\n'),[{a:'hello, world',b:'a"b'}]);
assert.throws(()=>csvRows('a\n"bad'));
const f=firmsEvents('latitude,longitude,acq_date,acq_time,satellite,confidence,frp\n0,0,2026-10-25,5,Terra,80,4.2\n','MODIS_NRT')[0];
assert.equal(f.time,'2026-10-25T00:05:00Z');assert(validEvent(f));assert.equal(f.status,'Insufficient data');assert.equal(f.fireRadiativePowerMW,'4.2');
assert(gibsURL('temperature','2024-01-15').includes('GoogleMapsCompatible_Level7/{z}/{y}/{x}.png'));assert.throws(()=>gibsURL('wrong','2024-01-15'));
const task=pointTask({product:'ECO_L2T_LSTE.002',layer:'LST',latitude:0,longitude:0,start:'2024-01-01',end:'2024-01-02'});assert.equal(task.params.dates[0].startDate,'01-01-2024');assert.equal(task.task_type,'point');assert.throws(()=>pointTask({product:'x',layer:'x',latitude:91,longitude:0,start:'2024-01-01',end:'2024-01-02'}));
console.log('CSV normalization, thermal provenance, GIBS URL and extraction task checks passed.');
import {tgfEvents} from './public/science.mjs';
const tg=tgfEvents('OS_ID,Date,UTC,MET,Spacecraft_Lat\noTGF080711001,2008-07-11,00:01:02.123456,123,20\n')[0];assert(validEvent(tg));assert.equal(tg.frame,'space');assert.equal(tg.lat,undefined);assert(tg.time.includes('.123456'));assert.equal(tgfEvents('OS_ID,Date,UTC\nnot-a-tgf,2008-07-11,00:01:02\n').length,0);
import {parsePACE,screenPACE,paceQuery} from './public/pace.mjs';
const paceHeader='id,time,latitude,longitude,metric,value,units,version,quality_pass,product,granule_id\n';
const paceLines=Array.from({length:11},(_,i)=>`p${i},2026-01-${String(i+1).padStart(2,'0')}T12:00:00Z,40,-70,chlor_a,${i===10?20:1+i%3*.1},mg m-3,3.2,true,PACE_OCI_L3M_BGC,g${i}`).join('\n');
const pr=parsePACE(paceHeader+paceLines);assert(pr.every(validEvent));const result=screenPACE(pr);assert.equal(result.events.length,1);assert.equal(result.events[0].status,'Unknown source');assert.equal(result.events[0].detector.baselineSamples,10);assert.equal(result.events[0].derivedFrom,'pace:p10');
assert.equal(screenPACE(pr.map((e,i)=>i===10?{...e,processingVersion:'3.3'}:e)).events.length,0);assert.equal(screenPACE(pr.map(e=>({...e,qualityPassed:false}))).events.length,0);assert.equal(screenPACE(pr.map(e=>({...e,value:1}))).events.length,0);
assert.equal(screenPACE(pr.slice(0,5)).events.length,0);assert.throws(()=>parsePACE(paceHeader+'bad,2026-01-01,40,-70,chlor_a,1,mg m-3,3.2,true,x,g1'));
assert(paceQuery('C123-OB_CLOUD','2026-01-01','2026-01-02',[-75,30,-70,40]).includes('collection_concept_id=C123-OB_CLOUD'));assert.throws(()=>paceQuery('x','2026-01-01','2026-01-02'));assert(gibsURL('paceChlorophyll','2026-01-01').includes('OCI_PACE_Chlorophyll_a'));
console.log('PACE quality, baseline isolation, anomaly provenance, imagery and discovery checks passed.');
import {missionOf,missionMatches,categoryCoverage} from './public/missions.mjs';
assert.equal(missionOf({source:'Fermi GCN',noticeType:'GBM Final Position'}).mission,'Fermi');assert.equal(missionOf({source:'Fermi GCN',noticeType:'LAT Position'}).instrument,'LAT');assert.equal(missionOf({source:'NASA EONET'}).mission,'EONET (aggregated reports)');assert.equal(missionOf({source:'NASA EONET'}).instrument,'Not specified in record');
assert.equal(missionOf({source:'NASA FIRMS',product:'VIIRS_NOAA20_NRT'}).mission,'NOAA-20');assert.equal(missionOf({source:'NASA FIRMS',product:'MODIS_NRT',satellite:'Aqua'}).mission,'Aqua');assert.equal(missionOf({source:'NASA FIRMS',product:'MODIS_NRT'}).mission,'Unspecified mission / program');
assert.equal(missionOf({source:'NASA AppEEARS / ECO_L2T_LSTE.002'}).mission,'ECOSTRESS');assert.equal(missionOf({source:'NASA PACE',instrument:'HARP2',product:'aerosol'}).instrument,'HARP2');assert(missionMatches({source:'NASA PACE',instrument:'OCI',product:'BGC'},{mission:'PACE',instrument:'OCI',product:'BGC'}));assert(!missionMatches({source:'NASA PACE',instrument:'HARP2'},{mission:'PACE',instrument:'OCI'}));
assert.equal(missionOf({source:'Imported',mission:'Custom mission',instrument:'Sensor'}).mission,'Custom mission');assert.equal(missionOf({source:'NUFORC',type:'UAP report'}).mission,'UAP reporting programs');assert(categoryCoverage['UAP report'].state.includes('Historical'));console.log('Mission attribution, dependent filtering and missing-coverage semantics checks passed.');

assert.equal(missionOf({source:'Imported',mission:'Terra'}).instrument,'Not specified in record');assert.equal(missionOf({source:'Imported',mission:'CALET'}).instrument,'Not specified in record');assert.equal(missionOf({source:'Imported',mission:'NOAA-20'}).instrument,'Not specified in record');
import {importUAP,reportStatus,isReportContext} from './public/uap.mjs';
const ur=importUAP('id,title,occurred_at,latitude,longitude,classification,coordinate_role,time_precision\nu1,Reported light,2026-01-01T12:00:00Z,40,-70,D,observer,day\n','CNES GEIPAN')[0];assert(validEvent(ur));assert.equal(ur.status,'Unknown source');assert(isReportContext(ur));assert.equal(reportStatus('CNES GEIPAN','B'),'Insufficient data');assert.equal(reportStatus('CNES GEIPAN','C'),'Insufficient data');assert.equal(reportStatus('CNES GEIPAN','A'),'Known source');assert.equal(reportStatus('NUFORC','unreviewed'),'Insufficient data');
assert.throws(()=>importUAP('id,occurred_at\nu1,2026-01-01\n','NUFORC'));assert.throws(()=>importUAP('id,occurred_at,latitude\nu1,2026-01-01T12:00:00Z,40\n','NUFORC'));
const context={...a,id:'uap-context',type:'UAP report',source:'NARA Blue Book',time:'2026-01-01T00:00:00Z',intervalEnd:'2026-01-31T23:59:59Z',temporalCorrelationEligible:false,spatialCorrelationEligible:false};const nearby={...b,time:'2026-01-20T12:00:00Z'};assert.equal(correlate([context,nearby],20,1).length,0);const cx=correlate([context,nearby],20,1,{includeReportContext:true});assert.equal(cx.length,1);assert.equal(cx[0].gap,0);assert(cx[0].contextOnly);console.log('UAP classification, occurrence-time validation and context-only correlation checks passed.');

import {inTimeWindow} from './public/core.mjs';assert(inTimeWindow(context,Date.parse('2026-01-15T00:00:00Z'),Date.parse('2026-01-16T00:00:00Z')));assert(!inTimeWindow(context,Date.parse('2026-02-01T00:00:00Z'),Date.parse('2026-02-02T00:00:00Z')));assert(!inTimeWindow(a,Date.parse('2026-01-15T00:00:00Z'),Date.parse('2026-01-16T00:00:00Z')));
const environmental={id:'environment-context',source:'buoy',type:'Ocean / water',title:'Temperature',time:'2026-10-20T12:00:00Z',lat:1,lon:1,frame:'earth',status:'Insufficient data',analysisRole:'environmental context'};
const detection={...environmental,id:'detected',source:'other',analysisRole:'catalog event'};
assert.equal(correlate([environmental,detection],100,24).length,0);
assert.equal(correlate([environmental,detection],100,24,{includeMeasurementContext:true})[0].contextOnly,true);
console.log('Environmental measurements excluded from event correlations by default; optional pairs labeled context-only.');
const {importPursueDocuments}=await import('./public/uap.mjs');
const pursueDocs=importPursueDocuments(JSON.stringify([{id:'case-doc-1',title:'Official case analysis',url:'https://www.war.gov/medialink/ufo/example.pdf',publishedAt:'2026-08-07',incidentStart:'2023-10-01',incidentEnd:'2023-10-31'}]));
assert.equal(pursueDocs[0].publishedAt,'2026-08-07');assert.equal(pursueDocs[0].incidentStart,'2023-10-01');assert.equal(pursueDocs[0].time,undefined);assert.equal(pursueDocs[0].lat,undefined);
assert.throws(()=>importPursueDocuments('[{"id":"x","title":"x","url":"https://war.gov.evil.test/x"}]'));
assert.throws(()=>importPursueDocuments('[{"id":"x","title":"x","url":"https://www.war.gov/x","publishedAt":"2026-02-30"}]'));
assert.equal(importUAP('id,title,occurred_at\nx,Reviewed case,2023-10-01T00:00:00Z\n','DoW PURSUE')[0].source,'DoW PURSUE');
console.log('PURSUE official-domain validation, document/event separation, incident/release date separation, and report importer passed.');
const {mapReference,orbitalReference}=await import('./public/map-reference.mjs');
const spaceEvent={id:'space-test',source:'Fermi GCN',type:'Gamma / radiation',frame:'sky',time:'2026-10-01T00:00:00Z',raDegrees:120,decDegrees:5,orbitReference:{lat:11,lon:-76,role:'spacecraft subpoint',spacecraft:'Fermi'}};
assert.equal(mapReference(spaceEvent,true).kind,'orbit');assert.equal(mapReference(spaceEvent,false),null);assert.equal(spaceEvent.lat,undefined);assert.equal(spaceEvent.frame,'sky');assert.equal(orbitalReference({...spaceEvent,orbitReference:{lat:91,lon:0,role:'spacecraft subpoint'}}),null);assert.equal(mapReference({...spaceEvent,orbitReference:undefined}),null);
assert.equal(correlate([spaceEvent,{...spaceEvent,id:'space2',source:'Other'}],20000,24).length,0);
console.log('Orbital display references preserve native sky frames and stay excluded from Earth correlations.');
const {skyPosition,skyRing,skyRingPath,skyErrorRadius}=await import('./public/sky.mjs');
assert.deepEqual(skyPosition(spaceEvent),{ra:120,dec:5});assert.equal(skyPosition({...spaceEvent,frame:'space'}),null);assert.equal(skyPosition({...spaceEvent,raDegrees:361}),null);assert.equal(mapReference(spaceEvent),null);
const localized={...spaceEvent,raDegrees:359,noticeType:'GBM Final Position',localizationErrorReported:'4'};
assert.equal(skyErrorRadius(localized),4);assert.equal(skyErrorRadius({...localized,noticeType:'LAT Position'}),null);
assert.ok((skyRingPath(localized).match(/M/g)||[]).length>1);
for(const [ra,dec] of skyRing(359,5,4)){const rad=Math.PI/180,cos=Math.sin(5*rad)*Math.sin(dec*rad)+Math.cos(5*rad)*Math.cos(dec*rad)*Math.cos((ra-359)*rad);assert.ok(Math.abs(Math.acos(Math.min(1,Math.max(-1,cos)))/rad-4)<1e-8)}
console.log('Celestial source validation, spherical error boundaries, seam handling, units, and source-first display passed.');
const {volcanoEvents,volcanoWorldviewURL}=await import('./public/volcano.mjs');
const vfixture={events:[{id:'V1',title:'Test volcano',categories:[{id:'volcanoes'}],geometry:[{type:'Point',date:'2020-01-01T00:00:00Z',coordinates:[10,20]},{type:'Point',date:'2020-01-01T00:00:00Z',coordinates:[10,20]},{type:'Polygon',date:'2021-01-01T00:00:00Z',coordinates:[[[10,20],[12,20],[12,22],[10,20]]]}],sources:[{id:'observatory',url:'https://example.test/volcano'}]}]};
const volcanic=volcanoEvents(vfixture);assert.equal(volcanic.length,2);assert.ok(volcanic.every(validEvent));assert.equal(volcanic[0].type,'Volcanic activity');assert.equal(volcanic[0].mission,'EONET (aggregated reports)');assert.equal(volcanic[1].coordinateRole,'footprint');assert.equal(volcanic[1].analysisRole,'environmental context');assert.equal(volcanic[1].catalogGeometry.type,'Polygon');assert.equal(new URL(volcanoWorldviewURL(volcanic[0])).searchParams.get('t'),'2020-01-01');assert.equal(volcanoEvents({events:[{...vfixture.events[0],categories:[{id:'wildfires'}]}]}).length,0);
console.log('Volcanic category validation, point/polygon provenance, source links, Worldview date context and geometry deduplication passed.');
const nuforcCSV='id,title,occurred_at,tier,explanation_certainty,shape,duration,witness_count,summary,source_url\nformat-only,Format demonstration only,2026-01-01T12:00:00Z,1,,Triangle,5 minutes,2,Synthetic format test only,https://nuforc.org/\n';
const nr=importUAP(nuforcCSV,'NUFORC')[0];assert.equal(nr.sourceTier,1);assert.equal(nr.status,'Insufficient data');assert.equal(nr.description,'Synthetic format test only');assert.equal(nr.reportedDuration,'5 minutes');assert.equal(nr.witnessCount,2);assert.equal(nr.temporalCorrelationEligible,false);
assert.equal(importUAP(nuforcCSV.replace(',1,,Triangle',',4,Certain,Triangle'),'NUFORC')[0].status,'Known source');
assert.equal(importUAP(nuforcCSV.replace(',1,,Triangle',',Ungraded,,Triangle'),'NUFORC')[0].sourceTier,null);
assert.throws(()=>importUAP(nuforcCSV.replace('https://nuforc.org/','https://nuforc.org.example.test/'),'NUFORC'));
console.log('NUFORC licensed-import metadata, ungraded handling, conservative classifications, uncertainty and original-source URL checks passed.');

const {stationCatalog}=await import('./public/stations.mjs');assert.equal(stationCatalog.length,54);assert.equal(new Set(stationCatalog.map(s=>s.id)).size,54);assert.equal(new Set(stationCatalog.map(s=>s.provider)).size,14);assert(stationCatalog.every(s=>Number.isFinite(s.lat)&&Math.abs(s.lat)<=90&&Number.isFinite(s.lon)&&Math.abs(s.lon)<=180&&s.url.startsWith('https://')&&s.locationNote));assert(stationCatalog.every(s=>!validEvent(s)));console.log('Ground-station catalog coordinates, provenance, unique IDs and separation from event records passed.');

assert.equal(stationCatalog.filter(s=>s.category==='commercial').length,29);assert.equal(stationCatalog.filter(s=>s.precision==='published').length,17);assert.equal(stationCatalog.filter(s=>s.provider==='Amazon / AWS').length,10);assert(stationCatalog.filter(s=>s.provider==='Amazon / AWS').every(s=>s.precision!=='published'));assert(!stationCatalog.some(s=>/Seoul|Pretoria/.test(s.name)));assert(stationCatalog.filter(s=>s.provider==='SpaceX / Starlink').every(s=>s.statusNote.includes('does not establish current')));console.log('Commercial provider classification, AWS region/reference distinction, FCC status caveats and withheld inconsistent/retired sites passed.');

assert.deepEqual(stationCatalog.filter(s=>s.category==='academic').map(s=>s.id).sort(),['academic-aalborg','academic-morehead','academic-stuttgart','nasa-asf']);

const {eventSourceLinks}=await import('./public/descriptions.mjs');
const citationEvent={
 url:'https://example.org/report.pdf#page=4',
 sourcePage:4,
 catalogURL:'https://example.org/catalog',
 sources:[{id:'Duplicate',url:'https://example.org/catalog'},{url:'javascript:alert(1)'}],
};
assert.deepEqual(eventSourceLinks(citationEvent,{title:'Annual report',url:'https://example.org/report.pdf'}),[
 {url:'https://example.org/report.pdf#page=4',label:'Source record or dataset · PDF page 4'},
 {url:'https://example.org/report.pdf',label:'Annual report'},
 {url:'https://example.org/catalog',label:'Source catalog'},
]);
assert.deepEqual(eventSourceLinks({url:'file:///private/record.pdf'}),[]);
const {limitByCategory}=await import('./public/core.mjs');
const seismic=Array.from({length:4100},(_,id)=>({id,type:'Seismic'}));
const conflict={id:'archive',type:'Conflict / war'};
const mixed=[...seismic,conflict];
for(const limit of [500,4000]){
 const displayed=limitByCategory(mixed,limit);
 assert.equal(displayed.length,limit);
 assert.equal(displayed.at(-1),conflict);
 assert.deepEqual(displayed.slice(0,-1),seismic.slice(0,limit-1));
}
assert.deepEqual(limitByCategory([conflict],500),[conflict]);
assert.equal(limitByCategory(mixed,0).length,0);
