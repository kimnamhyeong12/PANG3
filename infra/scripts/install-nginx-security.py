"""Install reviewed headers and overwrite forwarded identity at the local edge."""
import pathlib,re,shutil,subprocess,tempfile,os
root=pathlib.Path(__file__).resolve().parents[2]
target=pathlib.Path('/etc/nginx/snippets/pinwork-security.conf')
subprocess.run(['sudo','install','-m','644',str(root/'infra/nginx/pinwork-security.conf'),str(target)],check=True)
backups=[]
try:
    files={p.resolve() for folder in ['/etc/nginx/sites-enabled','/etc/nginx/conf.d'] for p in pathlib.Path(folder).glob('*') if p.is_file()}
    for p in files:
        old=p.read_text();s=old
        if not re.search(r'server_name\s+[^;]*\bpinwork\.co\.kr\b',s):continue
        edits=[]
        for m in re.finditer(r'\bserver\s*\{',s):
            end=m.end();depth=1
            while end<len(s) and depth:depth+=(s[end]=='{')-(s[end]=='}');end+=1
            block=s[m.end():end-1]
            if not re.search(r'server_name\s+[^;]*\bpinwork\.co\.kr\b',block):continue
            secured=re.sub(r'proxy_set_header\s+X-Forwarded-For\s+[^;]+;', '',block)
            secured=re.sub(r'\bproxy_pass\s+', 'proxy_set_header X-Forwarded-For $remote_addr;\n        proxy_pass ',secured)
            if re.search(r'listen\s+[^;]*\b443\b',block) and str(target) not in block:
                secured='\n    include '+str(target)+';\n'+secured
            edits.append((m.end(),end-1,secured))
        for start,end,value in reversed(edits):s=s[:start]+value+s[end:]
        if s!=old:
            with tempfile.NamedTemporaryFile(mode='w',delete=False) as f:f.write(s);name=f.name
            backups.append((p,old));subprocess.run(['sudo','cp',name,str(p)],check=True);os.unlink(name)
    subprocess.run(['sudo','nginx','-t'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    subprocess.run(['sudo','systemctl','reload','nginx'],check=True)
except Exception:
    for p,old in backups:
        with tempfile.NamedTemporaryFile(mode='w',delete=False) as f:f.write(old);name=f.name
        subprocess.run(['sudo','cp',name,str(p)],check=True);os.unlink(name)
    raise
print('Nginx security configuration verified and reloaded')
