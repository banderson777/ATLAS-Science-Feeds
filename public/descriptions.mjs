const clean=x=>typeof x==='string'?x.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim():'';
function brief(text){const s=clean(text);if(s.length<=460)return s;const cut=s.slice(0,457);return cut.slice(0,Math.max(350,cut.lastIndexOf(' ')))+'…'}
export function eventDescription(e,document){const narrative=clean(e.description)||clean(e.summary)||clean(document?.description);if(narrative)return {label:'Source synopsis',text:brief(narrative)};
 let text='';
 if(e.type==='UAP report')text=`Archival or reported UAP reference${e.locationLabel?' associated with '+e.locationLabel:''}. ${e.evidenceKind==='archival case index'?'This index supplies a reference period, not a verified observation or an independent sighting.':'This report has not been independently verified by ATLAS.'} No event narrative is available in the loaded record.`;
 else if(e.type==='Aircraft / launches'&&e.launchStatus)text=`${e.title}. ${e.provider?'Launch provider: '+e.provider+'. ':''}Reported outcome: ${e.launchStatus}.${e.locationLabel?' Launch site: '+e.locationLabel+'.':''} The map marks the reported launch pad.`;
 else if(e.type==='Volcanic activity')text=clean(e.notes)||'A curated volcanic activity report; consult the source to distinguish an eruption, unrest, or ongoing emissions.';
 else if(e.type==='Seismic')text=`Cataloged seismic event${Number.isFinite(e.magnitude)?' with reported magnitude '+e.magnitude:''}${Number.isFinite(e.depthKm)?' at a depth of '+e.depthKm+' km':''}. The catalog record does not by itself determine whether the cause was natural or induced.`;
 else if(e.source==='NOAA SWPC Kp')text=`Planetary geomagnetic Kp index${Number.isFinite(e.value)?': '+e.value+' on the 0–9 scale':''}. This is a three-hour global measurement aggregated from ground magnetic observations, not a localized event.`;
 else if(e.type==='Space weather')text=`${e.title}. A cataloged space-weather record from ${e.source}. Solar activity and global geomagnetic effects are shown on the activity timeline; this record does not supply an Earth-source point.`;
 else if(e.type==='Gamma / radiation')text=clean(e.notes)||`Instrument gamma-ray trigger reported by ${e.source}. A trigger is not necessarily a confirmed astrophysical burst.`;
 else if(e.evidenceKind==='model estimate')text=`${e.title}. Modeled environmental conditions from ${e.source}, rather than a direct sensor observation.${Number.isFinite(e.value)?' Reported value: '+e.value+' '+(e.units||'')+'.':''}`;
 else if(e.evidenceKind==='measurement')text=`${e.title}.${Number.isFinite(e.value)?' Reported measurement: '+e.value+' '+(e.units||'')+'.':''} ${clean(e.notes)||'Routine measurement context; inclusion does not establish an anomaly.'}`;
 else text=clean(e.notes)||`${e.title}. A ${e.type.toLowerCase()} record from ${e.source}. No additional event narrative is available in the loaded source.`;
 return {label:'Record description',text:brief(text)};
}

export function safeURL(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function eventSourceLinks(event, document) {
  const links = new Map();
  function add(value, label) {
    const url = safeURL(value);
    if (url && !links.has(url)) links.set(url, {url, label});
  }

  const page = Number(event.sourcePage);
  const pageLabel = Number.isInteger(page) && page > 0 ? ` · PDF page ${page}` : '';
  add(event.url, 'Source record or dataset' + pageLabel);
  add(document?.url, typeof document?.title === 'string' && document.title.trim()
    ? document.title : 'Source document');
  add(event.catalogURL, 'Source catalog');
  add(event.publicationUrl, 'Publisher’s case page');
  if (Array.isArray(event.sources)) {
    for (const source of event.sources) {
      add(source?.url, source?.title || source?.id || 'Referenced report');
    }
  }
  return [...links.values()];
}
