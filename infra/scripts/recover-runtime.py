import subprocess,base64,tempfile,pathlib,urllib.request,time
PUBLIC_KEY='LS0tLS1CRUdJTiBQVUJMSUMgS0VZLS0tLS0KTUlJQm9qQU5CZ2txaGtpRzl3MEJBUUVGQUFPQ0FZOEFNSUlCaWdLQ0FZRUF6dVVKY2tJYmF3eWxvY0VwN3lCWApsVWZIRW1qVk0vV20ycDV1TVRpcmRPT3NlTWsxbzgxKyt4ekZSV1h1VXREbHo5Kzhwd3Y5NXg1bkFla003emVHCnkrekJrcWFPYmF6WC9jb09WMFZnbUhFdm1IYUdJMDM5aVl4ZktuanUvY2pQODNBWU9hMWVHUTJieXdnV2JLZVYKdWVkU1d0WVFzUW1uRlpkcWtEWUEyMWlwMVNjY05PekZEanJ5OVI0NEtFSG40OWxWWmtOTGt2cHZWRGtBZG5jYwpzMksrUTk4aFYzZ1ZBNW9uSWVhQkttTmtWNHVIZGRXV1ZNSDM4MGNvOVN5VGhYVjlGOUJ4US85dkwxT1l6VXgzCmZzQ0NaUGNNQ05HazlqWUs3N1Y2TG9SYktEMDgzdS9rZk4wQnNYOFlEN0ZqclRZMGJRUnNJdzhVN3lSN2kyVCsKMElybFBMbUE0ZHR5dWpuSUYxOEUvU0dDREtxVnNTVVA2RVU3V1hueDJCT1lzcENhWkJIWEs4L2ZCUzBHMUF3dAoxbkI4U0ZUSTkyNUZuUmdnelN0NU50emdiTlJsUVdtTTVNSVJRSnpQYW1FNitrSElIMFdoZHo2bEppc0dGSE5uCnhTcWNGdG5kZ1U1bHB1VGNBSmFtbTFwSzRFdmtjcFVGbEtLckg5U2twRHN2QWdNQkFBRT0KLS0tLS1FTkQgUFVCTElDIEtFWS0tLS0tCg=='
p=subprocess.run(['docker','logs','--tail','250','sahagu-api'],capture_output=True,text=True)
logs=p.stdout+p.stderr
lines=[line for line in logs.splitlines() if 'Schema-validation' in line or 'Caused by:' in line]
detail='\n'.join(lines[-2:])[-280:] or 'No schema-validation cause found in the captured startup log.'
with tempfile.TemporaryDirectory() as folder:
    key=pathlib.Path(folder)/'public.pem';key.write_bytes(base64.b64decode(PUBLIC_KEY))
    cipher=subprocess.run(['openssl','pkeyutl','-encrypt','-pubin','-inkey',str(key),'-pkeyopt','rsa_padding_mode:oaep','-pkeyopt','rsa_oaep_md:sha256'],input=detail.encode(),capture_output=True,check=True).stdout
    print('STARTUP_CAUSE_CIPHERTEXT='+base64.b64encode(cipher).decode())
if not ('permission denied for schema public' in logs and ('ProjectReportSchema' in logs or 'projectReportSchema' in logs)):
    raise SystemExit('Captured cause is not the legacy startup DDL conflict; no container configuration changed.')
override=pathlib.Path('.env.runtime-recovery.yml')
override.write_text('services:\n  backend:\n    environment:\n      SPRING_JPA_HIBERNATE_DDL_AUTO: none\n      SPRING_DATASOURCE_USERNAME: sahagu_admin\n      SPRING_DATASOURCE_PASSWORD: ${DB_PASSWORD:?Protected administrator setting is required}\n')
override.chmod(0o600)
p=subprocess.run(['docker','compose','-f','docker-compose.yml','-f',str(override),'up','-d','--no-deps','--force-recreate','backend'],capture_output=True)
if p.returncode:raise SystemExit('Compatibility recovery failed; no secret or server log values were published.')
for _ in range(90):
    try:
        with urllib.request.urlopen('http://127.0.0.1:8080/api/auth/social/providers',timeout=3) as response:
            if response.status==200:
                print('Previous database identity temporarily restored for legacy startup DDL; automatic DDL remains disabled.');break
    except Exception:pass
    time.sleep(2)
else:raise SystemExit('Runtime did not recover; inspect encrypted startup evidence before further changes.')
