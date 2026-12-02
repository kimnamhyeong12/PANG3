"""Verify backup restore + least-privilege migration against an isolated real Postgres in CI."""
import os,pathlib,subprocess,tempfile,shutil,re
if os.environ.get('GITHUB_ACTIONS')!='true':raise SystemExit('This disposable-container test runs only on the CI runner.')
root=pathlib.Path(__file__).resolve().parents[2]
def run(args,**kwargs):return subprocess.run(args,capture_output=True,text=True,**kwargs)
if run(['docker','inspect','sahagu-db']).returncode==0:raise SystemExit('Fixture name is already occupied; no container was changed.')
created=False
try:
    start=run(['docker','run','-d','--name','sahagu-db','-e','POSTGRES_USER=sahagu_admin','-e','POSTGRES_DB=sahagu_fieldwork','-e','POSTGRES_PASSWORD=synthetic-ci-only','postgis/postgis:16-3.4'])
    assert start.returncode==0,'Disposable Postgres fixture failed to start';created=True
    import time
    for _ in range(60):
        if run(['docker','exec','sahagu-db','pg_isready','-h','127.0.0.1','-U','sahagu_admin','-d','sahagu_fieldwork']).returncode==0:break
        time.sleep(1)
    fixture=run(['docker','exec','-i','sahagu-db','psql','-U','sahagu_admin','-d','sahagu_fieldwork','-v','ON_ERROR_STOP=1'],input='CREATE TABLE users (id bigserial primary key, name text); INSERT INTO users(name) VALUES (\'synthetic fixture\');')
    assert fixture.returncode==0,'Fixture schema initialization failed'
    with tempfile.TemporaryDirectory(prefix='pinwork-runtime-security-') as directory:
        base=pathlib.Path(directory);project=base/'project';scripts=project/'infra/scripts';scripts.mkdir(parents=True)
        script=scripts/'harden-runtime.py';shutil.copy2(root/'infra/scripts/harden-runtime.py',script)
        (project/'.env').write_text('DB_PASSWORD=synthetic-ci-only\n')
        for attempt in range(2):
            p=run(['python3',str(script)])
            assert p.returncode==0,'Backup/restore/runtime migration failed: '+p.stderr
            content=(project/'.env').read_text();password=re.search(r'^DB_RUNTIME_PASSWORD=(.+)$',content,re.M)[1]
            assert password not in p.stdout+p.stderr,'Credential was logged'
            assert (project/'.env').stat().st_mode & 0o077==0,'Secret file permissions too broad'
            query=['docker','exec','-e','PGPASSWORD='+password,'sahagu-db','psql','-h','127.0.0.1','-U','sahagu_app','-d','sahagu_fieldwork','-At','-v','ON_ERROR_STOP=1']
            check=run(query+['-c',"SELECT rolsuper OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname=current_user; INSERT INTO users(name) VALUES ('runtime fixture'); SELECT count(*) FROM users;"])
            assert check.returncode==0 and check.stdout.splitlines()[0]=='f','Runtime role must be limited but able to read/write application data'
            assert run(query+['-c','CREATE TABLE forbidden (id int);']).returncode!=0,'Runtime role must not own schema migration privileges'
        assert (base/'deploy-backups/security-runtime-v1/restore-verified').exists(),'Restore verification evidence missing'
    print('PASS: real PostgreSQL backup restore, limited runtime role, forbidden DDL, secret permissions and repeat deployment')
finally:
    if created:subprocess.run(['docker','rm','-f','sahagu-db'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
