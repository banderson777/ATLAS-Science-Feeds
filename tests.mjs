import assert from 'node:assert/strict';
import {validEvent,km,correlate} from './dist/core.mjs';
const a={id:'a',source:'one',type:'Seismic',title:'test',time:'2026-01-01T00:00:00Z',frame:'earth',lat:0,lon:0,status:'Unknown source'};
assert(validEvent(a));assert(!validEvent({...a,lat:100}));assert(!validEvent({...a,frame:'sky'}));assert(!validEvent({...a,time:'bad'}));assert(!validEvent({...a,lon:null}));
assert(Math.abs(km(a,{...a,lon:1})-111.195)<.01);assert(Math.abs(km({...a,lon:179.9},{...a,lon:-179.9})-22.239)<.01);
const b={...a,id:'b',source:'two',time:'2026-01-01T01:00:00Z',lon:.1};assert.equal(correlate([a,b],20,2).length,1);assert.equal(correlate([a,b],1,2).length,0);assert.equal(correlate([a,b],20,.5).length,0);assert.equal(correlate([a,{...b,source:'one'}],20,2).length,0);assert.equal(correlate([a,{...b,frame:'space'}],20,2).length,0);
console.log('All scientific screening and validation checks passed.');
