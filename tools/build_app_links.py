"""Generate association files only from explicitly configured release identities."""
from pathlib import Path
import os,json,re,argparse
parser=argparse.ArgumentParser();parser.add_argument('--output',default='web/dist/.well-known');args=parser.parse_args()
out=Path(args.output);fingerprints=os.getenv('ANDROID_APP_LINK_SHA256','').split(',')
fingerprints=[value.strip().upper() for value in fingerprints if value.strip()]
if any(not re.fullmatch(r'(?:[0-9A-F]{2}:){31}[0-9A-F]{2}',value) for value in fingerprints):raise SystemExit('Invalid release certificate SHA-256 fingerprint')
if fingerprints:
 out.mkdir(parents=True,exist_ok=True)
 (out/'assetlinks.json').write_text(json.dumps([{'relation':['delegate_permission/common.handle_all_urls'],'target':{'namespace':'android_app','package_name':'com.pang3.fieldworkhelper','sha256_cert_fingerprints':fingerprints}}],indent=2),encoding='utf-8')
team=os.getenv('IOS_APP_LINK_TEAM_ID','')
if team:
 if not re.fullmatch(r'[A-Z0-9]{10}',team):raise SystemExit('Invalid Apple Team ID')
 out.mkdir(parents=True,exist_ok=True)
 (out/'apple-app-site-association').write_text(json.dumps({'applinks':{'apps':[],'details':[{'appID':team+'.com.pang3.fieldworkhelper','paths':['/join/*']}]}}),encoding='utf-8')
print('App link association files generated.' if fingerprints or team else 'Release identities are not configured; association files were not fabricated.')
