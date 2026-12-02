"""Check build/deployment configuration without printing credential values."""
from pathlib import Path
import json,subprocess,xml.etree.ElementTree as ET,re
root=Path(__file__).resolve().parents[2]
out=root/'output/design-verification/config-12-25';out.mkdir(exist_ok=True,parents=True)
ns='{http://schemas.android.com/apk/res/android}'
candidates=list((root/'frontend/android/app/build/intermediates').glob('merged_manifests/release/**/AndroidManifest.xml'))+list((root/'frontend/android/app/build/intermediates').glob('merged_manifest/release/**/AndroidManifest.xml'))
assert candidates,'Release manifest missing'
manifest=max(candidates,key=lambda p:p.stat().st_mtime);doc=ET.parse(manifest).getroot();app=doc.find('application')
assert app.get(ns+'usesCleartextTraffic')=='false'
assert any(node.get(ns+'host')=='pinwork.co.kr' and node.get(ns+'scheme')=='https' for node in app.iter('data'))
bundles=list((root/'frontend/android/app/build/generated').rglob('index.android.bundle'));assert bundles
bundle=max(bundles,key=lambda p:p.stat().st_mtime).read_bytes()
# Compare only the previous client REST credential; never print or persist its value.
old=json.loads(subprocess.check_output(['git','show','HEAD:frontend/eas.json'],cwd=root))
keys={cfg.get('env',{}).get('EXPO_PUBLIC_KAKAO_REST_API_KEY') for cfg in old.get('build',{}).values()};keys.discard(None)
assert not any(key.encode() in bundle for key in keys)
assert b'EXPO_PUBLIC_KAKAO_REST_API_KEY' not in bundle
def yaml_file(path):
    script="const fs=require('fs'),yaml=require('./frontend/node_modules/yaml');process.stdout.write(JSON.stringify(yaml.parse(fs.readFileSync(process.argv[1],'utf8'))));"
    return json.loads(subprocess.check_output(['node','-e',script,str(path)],cwd=root))
for name in ['application.yml','application-local-backup.yml']:
    cfg=yaml_file(root/'backend/src/main/resources'/name)
    assert cfg['kakao']['rest-api-key']=='${KAKAO_REST_API_KEY:}'
workflow=yaml_file(root/'.github/workflows/deploy.yml')
assert workflow['jobs']['build-and-push']['needs']=='verify'
for job in workflow['jobs'].values():
    for step in job.get('steps',[]):
        if 'uses' in step:assert re.search(r'@[a-f0-9]{40}$',step['uses'])
compose=subprocess.run(['docker','compose','config','--no-interpolate','--format','json'],cwd=root,capture_output=True,text=True)
assert compose.returncode==0,'Compose config failed'
services=json.loads(compose.stdout)['services']
assert all(port['host_ip']=='127.0.0.1' for name in ['db','backend'] for port in services[name]['ports'])
checks={'releaseCleartextTraffic':False,'httpsInviteIntent':True,'oldRestKeysInReleaseBundle':False,'clientRestVariableInReleaseBundle':False,'serverRestKeysFromEnvironment':True,'actionsPinned':True,'ciTestGate':True,'composePortsLoopbackOnly':True,'releaseManifest':str(manifest.relative_to(root))}
(out/'results.json').write_text(json.dumps(checks,indent=2),encoding='utf-8');print(json.dumps(checks))
