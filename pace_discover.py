"""Refresh public PACE collection metadata from CMR; no credentials required."""
import datetime as dt,json,pathlib,urllib.request,urllib.parse
URL='https://cmr.earthdata.nasa.gov/search/collections.json?'+urllib.parse.urlencode({'short_name':'PACE_*','options[short_name][pattern]':'true','page_size':200})
def main():
 rows=[]
 for page in range(1,21):
  with urllib.request.urlopen(URL+'&page_num='+str(page),timeout=60) as r:data=json.load(r)
  entries=data['feed']['entry'];rows.extend(e for e in entries if e.get('short_name','').startswith('PACE_'))
  if len(entries)<200:break
 else:raise ValueError('Collection pagination exceeded safety cap; previous snapshot retained')
 if not rows:raise ValueError('No PACE collections found; previous snapshot retained')
 out={'retrievedAt':dt.datetime.now(dt.timezone.utc).isoformat(),'url':URL,'collections':[{'id':e['id'],'shortName':e['short_name'],'title':e['title'],'version':e.get('version_id'),'start':e.get('time_start'),'end':e.get('time_end'),'provider':e.get('data_center'),'summary':e.get('summary','')[:1000],'links':e.get('links',[])} for e in rows]}
 path=pathlib.Path(__file__).parent/'public'/'pace-collections.json';tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(out));tmp.replace(path);print(str(len(rows))+' PACE collections retrieved')
if __name__=='__main__':main()
