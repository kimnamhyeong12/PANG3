"""Fetch official release metadata and the reviewed SheetJS archive; never reads credentials."""
from pathlib import Path
import urllib.request, json, hashlib
root=Path(__file__).resolve().parents[2]
out=root/'output/design-verification/dependency-metadata';out.mkdir(parents=True,exist_ok=True)
releases={'actions/checkout':'v4.2.2','actions/setup-java':'v4.7.1','actions/setup-node':'v4.4.0',
          'docker/login-action':'v3.6.0','docker/build-push-action':'v6.18.0',
          'aws-actions/configure-aws-credentials':'v4.3.1','appleboy/ssh-action':'v1.2.2'}
def get(url):
    req=urllib.request.Request(url,headers={'User-Agent':'PANG3-dependency-verification','Accept':'application/vnd.github+json'})
    with urllib.request.urlopen(req,timeout=40) as response:return response.read()
metadata={}
for repo,tag in releases.items():
    data=json.loads(get(f'https://api.github.com/repos/{repo}/git/ref/tags/{tag}'))['object']
    while data['type']=='tag':data=json.loads(get(data['url']))['object']
    if data['type']!='commit' or len(data['sha'])!=40:raise ValueError('Not a commit')
    metadata[repo]={'tag':tag,'sha':data['sha']}
(out/'actions.json').write_text(json.dumps(metadata,indent=2),encoding='utf-8')
archive=get('https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz')
vendor=root/'vendor';vendor.mkdir(exist_ok=True)
(vendor/'xlsx-0.20.3.tgz').write_bytes(archive)
(out/'sheetjs.json').write_text(json.dumps({'url':'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz','sha256':hashlib.sha256(archive).hexdigest(),'bytes':len(archive)},indent=2),encoding='utf-8')
print('Official Action commit metadata and SheetJS archive saved.')
