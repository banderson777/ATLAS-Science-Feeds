import assert from 'node:assert/strict';
import {fieldColor,fields} from './public/weather.mjs';
import {weatherResponse} from './lib/weather.mjs';
const data=new Map(),bucket={async get(k){return data.has(k)?{json:async()=>JSON.parse(data.get(k))}:null},async put(k,v){data.set(k,v)}};
const original=globalThis.fetch;let calls=0;
globalThis.fetch=async()=>{calls++;return Response.json({radar:{past:[{time:1,path:'/v2/radar/test'}]}})};
const url=new URL('https://atlas.invalid/api/observatory/weather?kind=radar');
assert.equal((await weatherResponse(url,bucket)).status,200);await weatherResponse(url,bucket);assert.equal(calls,1,'cache prevents redundant upstream fetch');
const saved=JSON.parse(data.get('weather/radar.json'));saved.retrievedAt='2000-01-01T00:00:00Z';data.set('weather/radar.json',JSON.stringify(saved));globalThis.fetch=async()=>{throw Error('provider offline')};const retained=await (await weatherResponse(url,bucket)).json();assert.equal(retained.stale,true);assert.equal(retained.error,'provider offline');assert.equal(retained.data.radar.past.length,1);
assert.equal((await weatherResponse(new URL('https://atlas.invalid/?kind=invalid'),bucket)).status,400);
assert.equal((await weatherResponse(new URL('https://atlas.invalid/?kind=model'),bucket)).status,502);
globalThis.fetch=original;console.log('PASS weather cache, stale retention, failure status and source allowlist');

assert.equal(new Set(Object.keys(fields).map(k=>fieldColor(k,fields[k].min))).size,4);for(const [k,f] of Object.entries(fields)){assert.equal(fieldColor(k,f.min-100),fieldColor(k,f.min));assert.equal(fieldColor(k,f.max+100),fieldColor(k,f.max));assert.notEqual(fieldColor(k,f.min),fieldColor(k,f.max))}
console.log('PASS distinct weather palettes and clamped scalar scales');
