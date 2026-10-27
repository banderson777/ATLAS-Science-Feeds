"""Convert an AppEEARS point CSV to ATLAS observations without inferring anomalies.
Use column names from your actual CSV and scale/offset from product metadata.
"""
import argparse,csv,datetime as dt,json,pathlib,hashlib

def main():
 p=argparse.ArgumentParser();p.add_argument('csv');p.add_argument('--value-column',required=True);p.add_argument('--latitude-column',default='Latitude');p.add_argument('--longitude-column',default='Longitude');p.add_argument('--date-column',default='Date');p.add_argument('--date-format',default='%Y-%m-%d');p.add_argument('--units',required=True,choices=['Kelvin','Celsius']);p.add_argument('--scale',type=float,default=1);p.add_argument('--offset',type=float,default=0);p.add_argument('--product',required=True);p.add_argument('--output',default='temperature-events.json');a=p.parse_args();events=[]
 with open(a.csv,newline='',encoding='utf-8-sig') as f:
  for i,row in enumerate(csv.DictReader(f)):
   try:
    value=float(row[a.value_column])*a.scale+a.offset;lat=float(row[a.latitude_column]);lon=float(row[a.longitude_column]);date=dt.datetime.strptime(row[a.date_column],a.date_format).replace(tzinfo=dt.timezone.utc)
    if not(-90<=lat<=90 and -180<=lon<=180):raise ValueError('Invalid location')
    # Physical plausibility excludes common fill values, not a quality certification.
    kelvin=value if a.units=='Kelvin' else value+273.15
    if not 100<kelvin<500:continue
   except (ValueError,KeyError):continue
   id=hashlib.sha256((a.product+json.dumps(row,sort_keys=True)).encode()).hexdigest()[:24]
   events.append({'id':'appeears:'+id,'title':a.product+' surface temperature observation','source':'NASA AppEEARS / '+a.product,'type':'Fire / thermal','time':date.isoformat(),'frame':'earth','lat':lat,'lon':lon,'coordinateRole':'footprint','status':'Insufficient data','temperature':value,'units':a.units,'raw':row,'url':'https://appeears.earthdatacloud.nasa.gov/','notes':'Extracted surface temperature, not an identified anomalous event. QA/cloud flags and acquisition-time precision require review; date-only records have daily time uncertainty.','timeUncertaintySeconds':86400 if '%H' not in a.date_format else None})
 pathlib.Path(a.output).write_text(json.dumps(events));print(str(len(events))+' observations exported; QA review required')
if __name__=='__main__':main()
