"""Verify backup restore + least-privilege migration against an isolated real Postgres in CI."""
import os,pathlib,subprocess,tempfile,shutil,re,socket,urllib.request,time,sys
if os.environ.get('GITHUB_ACTIONS')!='true' and os.environ.get('PINWORK_LOCAL_SECURITY_TEST')!='1':raise SystemExit('Explicit disposable-container test authorization is required.')
root=pathlib.Path(__file__).resolve().parents[2]
def run(args,**kwargs):return subprocess.run(args,capture_output=True,text=True,**kwargs)
if run(['docker','inspect','sahagu-db']).returncode==0:raise SystemExit('Fixture name is already occupied; no container was changed.')
created=False
processes=[]
def boot(project,user,password,port,bootstrap,ddl):
    with socket.socket() as sock:sock.bind(('127.0.0.1',0));api=sock.getsockname()[1]
    env=dict(os.environ,SPRING_CONFIG_LOCATION='classpath:/application.properties',
        SPRING_DATASOURCE_URL=f'jdbc:postgresql://127.0.0.1:{port}/sahagu_fieldwork',
        SPRING_DATASOURCE_USERNAME=user,SPRING_DATASOURCE_PASSWORD=password,
        SPRING_DATASOURCE_DRIVER_CLASS_NAME='org.postgresql.Driver',
        SPRING_JPA_HIBERNATE_DDL_AUTO=ddl,FIELDWORK_SCHEMA_BOOTSTRAP=bootstrap,
        KAKAO_REST_API_KEY='synthetic-ci-only',
        SPRING_CLOUD_AWS_PARAMETERSTORE_ENABLED='false',AWS_EC2_METADATA_DISABLED='true',
        SERVER_ADDRESS='127.0.0.1',SERVER_PORT=str(api),LOGGING_LEVEL_ROOT='WARN',
        FIELDWORK_UPLOAD_BASE_DIR=str(project/'uploads'),FIELDWORK_AI_OUTPUT_DIR=str(project/'output'))
    log=(project/f'boot-{user}.log').open('wb')
    child=subprocess.Popen(['java','-jar',str(root/'backend/target/fieldwork-helper-0.0.1.jar')],env=env,stdout=log,stderr=subprocess.STDOUT)
    processes.append((child,log))
    for _ in range(120):
        if child.poll() is not None:break
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{api}/api/auth/social/providers',timeout=1) as response:
                if response.status==200:return child
        except Exception:pass
        time.sleep(.5)
    log.flush()
    lines=(project/f'boot-{user}.log').read_text(errors='replace').splitlines()
    detail='\n'.join(line for line in lines if 'Caused by:' in line or 'Exception:' in line or 'APPLICATION FAILED' in line or 'Description:' in line or 'could not' in line.lower())[-3000:]
    detail=detail.replace(password,'<synthetic-password-redacted>')
    stop(child)
    raise AssertionError('Real application startup failed for '+user+'; runtime must boot without schema administration.\n'+detail)
def stop(child):
    child.terminate()
    try:child.wait(timeout=15)
    except subprocess.TimeoutExpired:child.kill();child.wait()
    for process,log in processes:
        if process is child:log.close()
try:
    start=run(['docker','run','-d','--name','sahagu-db','-p','127.0.0.1::5432','-e','POSTGRES_USER=sahagu_admin','-e','POSTGRES_DB=sahagu_fieldwork','-e','POSTGRES_PASSWORD=synthetic-ci-only','postgis/postgis:16-3.4'])
    assert start.returncode==0,'Disposable Postgres fixture failed to start';created=True
    import time
    for _ in range(60):
        if run(['docker','exec','sahagu-db','pg_isready','-h','127.0.0.1','-U','sahagu_admin','-d','sahagu_fieldwork']).returncode==0:break
        time.sleep(1)
    with tempfile.TemporaryDirectory(prefix='pinwork-runtime-security-') as directory:
        base=pathlib.Path(directory);project=base/'project';scripts=project/'infra/scripts';scripts.mkdir(parents=True)
        port=run(['docker','port','sahagu-db','5432/tcp']).stdout.strip().rsplit(':',1)[1]
        admin=boot(project,'sahagu_admin','synthetic-ci-only',port,'true','update');stop(admin)
        fixture=run(['docker','exec','-i','sahagu-db','psql','-U','sahagu_admin','-d','sahagu_fieldwork','-v','ON_ERROR_STOP=1'],input="INSERT INTO users(login_id,name,role,password) VALUES ('fixture','synthetic fixture','USER','unused synthetic fixture');")
        assert fixture.returncode==0,'Fixture schema initialization failed'
        schema=project/'backend/src/main/resources/db';schema.mkdir(parents=True)
        shutil.copy2(root/'backend/src/main/resources/db/project_report_schema.sql',schema/'project_report_schema.sql')
        script=scripts/'harden-runtime.py';shutil.copy2(root/'infra/scripts/harden-runtime.py',script)
        (project/'.env').write_text('DB_PASSWORD=synthetic-ci-only\n')
        for attempt in range(2):
            p=run([sys.executable,str(script)])
            assert p.returncode==0,'Backup/restore/runtime migration failed: '+p.stderr
            content=(project/'.env').read_text();password=re.search(r'^DB_RUNTIME_PASSWORD=(.+)$',content,re.M)[1]
            assert password not in p.stdout+p.stderr,'Credential was logged'
            if os.name!='nt':assert (project/'.env').stat().st_mode & 0o077==0,'Secret file permissions too broad'
            query=['docker','exec','-e','PGPASSWORD='+password,'sahagu-db','psql','-h','127.0.0.1','-U','sahagu_app','-d','sahagu_fieldwork','-At','-v','ON_ERROR_STOP=1']
            check=run(query+['-c',"SELECT rolsuper OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname=current_user; UPDATE users SET name='runtime fixture' WHERE login_id='fixture'; SELECT count(*) FROM users;"])
            assert check.returncode==0 and check.stdout.splitlines()[0]=='f','Runtime role must be limited but able to read/write application data'
            assert run(query+['-c','CREATE TABLE forbidden (id int);']).returncode!=0,'Runtime role must not own schema migration privileges'
        assert (base/'deploy-backups/security-runtime-v1/restore-verified').exists(),'Restore verification evidence missing'
        runtime=boot(project,'sahagu_app',password,port,'false','none');stop(runtime)
    print('PASS: real application bootstrap, PostgreSQL backup restore, limited-account application startup, forbidden DDL, secret permissions and repeat deployment')
finally:
    for child,log in processes:
        if child.poll() is None:stop(child)
        log.close()
    if created:subprocess.run(['docker','rm','-f','sahagu-db'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
