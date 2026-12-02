"""Create one local upload signing identity; never overwrite existing keys or print passwords."""
import pathlib,os,secrets,subprocess
root=pathlib.Path(__file__).resolve().parents[1]
folder=root/'frontend/signing'
folder.mkdir(exist_ok=True)
key=folder/'pinwork-upload.jks';properties=folder/'upload.properties'
if key.exists() or properties.exists():raise SystemExit('Signing identity already exists; leaving it unchanged.')
password=secrets.token_urlsafe(36)
env=dict(os.environ,PINWORK_UPLOAD_SECRET=password)
java=pathlib.Path(os.environ.get('JAVA_HOME',r'C:\Program Files\Microsoft\jdk-17.0.18.8-hotspot'))
subprocess.run([str(java/'bin/keytool.exe') if os.name=='nt' else 'keytool','-genkeypair','-keystore',str(key),'-storepass:env','PINWORK_UPLOAD_SECRET','-keypass:env','PINWORK_UPLOAD_SECRET','-alias','pinwork-upload','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Pinwork,OU=Mobile,O=Pinwork,C=KR','-noprompt'],env=env,check=True,capture_output=True)
properties.write_text('STORE_FILE=../signing/pinwork-upload.jks\nSTORE_PASSWORD='+password+'\nKEY_ALIAS=pinwork-upload\nKEY_PASSWORD='+password+'\n',encoding='ascii')
for p in [folder,key,properties]:p.chmod(0o700 if p.is_dir() else 0o600)
if os.name=='nt':
    user=subprocess.check_output(['whoami'],text=True).strip()
    for p in [key,properties]:subprocess.run(['icacls',str(p),'/inheritance:r','/grant:r',user+':F'],check=True,capture_output=True)
subprocess.run([str(java/'bin/keytool.exe') if os.name=='nt' else 'keytool','-exportcert','-keystore',str(key),'-storepass:env','PINWORK_UPLOAD_SECRET','-alias','pinwork-upload','-file',str(folder/'pinwork-upload.der')],env=env,check=True,capture_output=True)
print('Private upload signing identity created in ignored frontend/signing; public certificate exported.')
