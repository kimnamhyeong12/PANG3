"""Read-only provider probe. Never prints credential values or response bodies."""
import json, sys
from urllib.request import Request, urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError

with open(sys.argv[1], encoding='utf-8') as source:
    payload=json.load(source)
parameter=payload['Parameter']
parameters=[(parameter['Name'],parameter['Value'])]
print(json.dumps({'searchParameterNames':[name for name,_ in parameters]}))
for name,value in parameters:
    if 'rest' not in name.lower():
        continue
    key=value.strip()
    result={'parameter':name,'nonempty':bool(key)}
    if key:
        for operation in ('keyword','address'):
            url='https://dapi.kakao.com/v2/local/search/'+operation+'.json?'+urlencode({'query':'동아대','size':1})
            request=Request(url,headers={'Authorization':'KakaoAK '+key})
            try:
                with urlopen(request,timeout=10) as response:
                    body=json.load(response)
                    result[operation]={'status':response.status,'count':body.get('meta',{}).get('total_count'),'documents':len(body.get('documents',[]))}
            except HTTPError as error:
                result[operation]={'status':error.code}
            except Exception as error:
                result[operation]={'failure':type(error).__name__}
    print(json.dumps(result,ensure_ascii=False))
