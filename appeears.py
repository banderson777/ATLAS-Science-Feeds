"""AppEEARS client. Credentials are prompted, never saved or printed.
Examples:
 python3 appeears.py products
 python3 appeears.py layers ECO_L2T_LSTE.002
 python3 appeears.py submit task.json
 python3 appeears.py status TASK_ID
 python3 appeears.py download TASK_ID --output downloads
"""
import argparse,base64,getpass,json,pathlib,urllib.request,urllib.parse
BASE='https://appeears.earthdatacloud.nasa.gov/api/'
def request(path,token=None,data=None,basic=None):
 headers={'User-Agent':'ATLAS-Open-Science-Explorer/1.1'}
 if token:headers['Authorization']='Bearer '+token
 if basic:headers['Authorization']='Basic '+base64.b64encode(basic.encode()).decode()
 if data is not None:headers['Content-Type']='application/json'
 req=urllib.request.Request(BASE+path,headers=headers,data=json.dumps(data).encode() if data is not None else None)
 with urllib.request.urlopen(req,timeout=90) as r:return r.read()
def main():
 p=argparse.ArgumentParser();p.add_argument('command',choices=['products','layers','submit','status','download']);p.add_argument('value',nargs='?');p.add_argument('--output',default='downloads');a=p.parse_args()
 if a.command=='products':print(request('product').decode());return
 if a.command=='layers':
  if not a.value:p.error('product identifier required')
  print(request('product/'+urllib.parse.quote(a.value,safe='')).decode());return
 if not a.value:p.error('task JSON path or task ID required')
 username=input('Earthdata username: ');password=getpass.getpass('Earthdata password: ')
 token=json.loads(request('login',data={},basic=username+':'+password))['token'];password=None
 if a.command=='submit':
  task=json.loads(pathlib.Path(a.value).read_text())
  if task.get('task_type')!='point' or not task.get('params',{}).get('layers'):raise ValueError('Expected a point extraction task with product layers')
  print(request('task',token,task).decode())
 elif a.command=='status':print(request('task/'+urllib.parse.quote(a.value,safe=''),token).decode())
 else:
  task=urllib.parse.quote(a.value,safe='');bundle=json.loads(request('bundle/'+task,token));out=pathlib.Path(a.output);out.mkdir(parents=True,exist_ok=True)
  for file in bundle['files']:
   name=pathlib.Path(file['file_name']).name;fid=urllib.parse.quote(file['file_id'],safe='')
   (out/name).write_bytes(request('bundle/'+task+'/'+fid,token));print('Downloaded '+name)
if __name__=='__main__':main()
