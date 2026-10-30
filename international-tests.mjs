import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateInternationalSnapshot,internationalHealthRows} from './public/international-uap.mjs';
import {correlate} from './public/core.mjs';
const data=JSON.parse(fs.readFileSync('public/international-uap.json','utf8'));
assert.equal(validateInternationalSnapshot(data),true,'Official snapshot schema and provenance');
const events=Object.values(data.sources).flatMap(s=>s.events),ids=new Set(events.map(e=>e.id));assert.equal(ids.size,events.length);
assert.equal(internationalHealthRows(data).length,3);
for(const [name,s] of Object.entries(data.sources)){assert.ok(s.events.length>0&&s.locatedCount>0,name+' has dated map references');assert.equal(s.locatedCount,s.events.filter(e=>e.frame==='earth').length);for(const e of s.events){assert.equal(e.temporalCorrelationEligible,false);assert.equal(e.spatialCorrelationEligible,false);if(e.frame==='earth'){assert.equal(e.coordinateRole,'observer');assert.ok(e.locationSource.startsWith('https://www.geonames.org/'));assert.equal(e.locationUncertaintyKm,null)}assert.ok(e.url.endsWith('#page='+e.sourcePage));assert.ok(e.originalOccurrenceDate)}}
const copy=structuredClone(data);copy.sources['Chile DGAC SEFAA'].events[0].url='https://example.org/not-official';assert.equal(validateInternationalSnapshot(copy),false);
const invalid=structuredClone(data);invalid.sources['Chile DGAC SEFAA'].events[0].temporalCorrelationEligible=true;assert.equal(validateInternationalSnapshot(invalid),false);
assert.equal(correlate(events.slice(0,300),20000,8760).length,0,'Reported locality references excluded from default matching');
const chile=Object.values(data.sources).flatMap(s=>s.events).find(e=>e.id.startsWith('intl:chile:2168:'));assert.equal(chile.originalLocalStart,'2025-10-27');assert.equal(chile.reportedAt,'29-10-2025','Filename/report date must not become occurrence date');
assert.ok(data.sources['Argentina CIAE / CEFAE'].events.some(e=>e.sourceOutcome==='probable explanation'&&e.status==='Insufficient data'));
console.log('PASS real international snapshots, independent source provenance, unique case IDs, observed/report date separation, source assessments, locality-only coordinates and default correlation exclusions');
