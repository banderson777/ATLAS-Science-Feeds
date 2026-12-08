import {isViolenceEvent,validTerrorismClassification} from './violence.mjs';
export function validEvent(e){return e&&typeof e.id==='string'&&typeof e.source==='string'&&typeof e.type==='string'&&typeof e.title==='string'&&(e.type!=='Terrorist attack'||validTerrorismClassification(e.terrorismClassification))&&Number.isFinite(Date.parse(e.time))&&['earth','sky','space','unknown'].includes(e.frame)&&['Known source','Unknown source','Insufficient data'].includes(e.status)&&(e.lat==null&&e.lon==null||e.frame==='earth'&&Number.isFinite(e.lat)&&Math.abs(e.lat)<=90&&Number.isFinite(e.lon)&&Math.abs(e.lon)<=180)}
export function km(a,b){const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r;const q=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,q)))}
export function correlationEligible(x,{includeReportContext=false,includeMeasurementContext=false,includeConflictContext=false}={}){return x.frame==='earth'&&Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&!['spacecraft','orbital_reference','detector'].includes(x.coordinateRole)&&(includeConflictContext||!isViolenceEvent(x))&&(includeReportContext||!(x.type==='UAP report'&&(x.temporalCorrelationEligible!==true||x.spatialCorrelationEligible!==true)))&&(includeMeasurementContext||x.analysisRole!=='environmental context')}
export function correlate(events,distance,hours,{includeReportContext=false,includeMeasurementContext=false,includeConflictContext=false,sameDay=false,day='',includeSameSource=false}={}){const context=e=>e.type==='UAP report'&&(e.temporalCorrelationEligible!==true||e.spatialCorrelationEligible!==true);const measurement=x=>x.analysisRole==='environmental context';const dayStart=day?Date.parse(day+'T00:00:00Z'):null,dayEnd=dayStart===null?null:dayStart+864e5-1;const e=events.filter(x=>(dayStart===null||inTimeWindow(x,dayStart,dayEnd))&&correlationEligible(x,{includeReportContext,includeMeasurementContext,includeConflictContext})).slice(0,2000),out=[];const interval=x=>{const a=Date.parse(x.time),b=x.intervalEnd?Date.parse(x.intervalEnd):a;return [a,Number.isFinite(b)&&b>=a?b:a]};for(let i=0;i<e.length;i++)for(let j=i+1;j<e.length;j++){const a=e[i],b=e[j];if(a.id===b.id||!includeSameSource&&a.source===b.source)continue;const [a0,a1]=interval(a),[b0,b1]=interval(b);const firstDay=Math.max(Math.floor(a0/864e5),Math.floor(b0/864e5),dayStart===null?-Infinity:Math.floor(dayStart/864e5)),lastDay=Math.min(Math.floor(a1/864e5),Math.floor(b1/864e5),dayEnd===null?Infinity:Math.floor(dayEnd/864e5));if(sameDay&&firstDay>lastDay)continue;const gap=Math.max(0,a0-b1,b0-a1)/36e5;if(gap>hours)continue;const dist=km(a,b);if(dist<=distance)out.push({a,b,gap,dist,sharedDay:sameDay?new Date(firstDay*864e5).toISOString().slice(0,10):null,contextOnly:context(a)||context(b)||measurement(a)||measurement(b)||isViolenceEvent(a)||isViolenceEvent(b)})}return out.sort((a,b)=>a.gap-b.gap)}

export function inTimeWindow(e,start,end){const first=Date.parse(e.time),last=e.intervalEnd?Date.parse(e.intervalEnd):first;return first<=end&&(Number.isFinite(last)&&last>=first?last:first)>=start}

// Reserve room for each represented category while preserving the input order.
export function limitByCategory(records, limit, category = record => record.type) {
  if (records.length <= limit) return records;

  const groups = new Map();
  records.forEach((record, index) => {
    const key = category(record);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(index);
  });

  const chosen = [];
  for (let offset = 0; chosen.length < limit; offset++) {
    for (const group of groups.values()) {
      if (offset < group.length) chosen.push(group[offset]);
      if (chosen.length === limit) break;
    }
  }

  return chosen.sort((a, b) => a - b).map(index => records[index]);
}
