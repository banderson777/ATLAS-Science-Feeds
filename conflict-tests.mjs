import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validEvent,correlate,inTimeWindow} from './public/core.mjs';
const d=JSON.parse(fs.readFileSync('public/conflicts.json','utf8'));
assert.equal(d.version,'26.01.26.09');assert.equal(d.events.length,16633);assert.equal(new Set(d.events.map(e=>e.id)).size,d.events.length);
const rows=d.events.map(e=>({...d.defaults,...e}));assert(rows.every(validEvent));assert(rows.every(e=>Date.parse(e.intervalEnd)>=Date.parse(e.time)));assert(rows.every(e=>e.sideA&&e.sideB&&e.conflictId&&e.sourceGeoPrecision));assert(rows.some(e=>e.dataQualityWarnings.length));assert(rows.some(e=>e.sourceGeoPrecision>2&&e.coordinateRole==='reported_area'));assert(rows.every(e=>e.status!=='Unknown source'));
const a=rows.find(e=>e.lat!==null),b={...a,id:'science:test',source:'Independent science',type:'Seismic',analysisRole:undefined};assert.equal(correlate([a,b],5,24).length,0);const matches=correlate([a,b],5,24,{includeConflictContext:true});assert.equal(matches.length,1);assert.equal(matches[0].contextOnly,true);assert(inTimeWindow(a,Date.parse(a.time)+3600000,Date.parse(a.intervalEnd)));
console.log('PASS full conflict snapshot validation, stable IDs, actor fields, estimate-quality flags, broad-area roles, occurrence intervals and opt-in context correlation');
