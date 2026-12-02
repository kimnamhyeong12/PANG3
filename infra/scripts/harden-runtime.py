"""Back up and restore-check the existing DB before installing a limited runtime role.

Run on the deployment host before docker compose resolves its runtime credentials.
Secrets, SQL, data and backup paths are never printed to Actions logs.
"""
import os,pathlib,subprocess,secrets,re,shutil,time
ROOT=pathlib.Path(__file__).resolve().parents[2]
os.chdir(ROOT);os.umask(0o077)
ENV=ROOT/'.env';STATE=ROOT.parent/'deploy-backups/security-runtime-v1'
STATE.mkdir(parents=True,exist_ok=True);STATE.chmod(0o700)
if ENV.exists():ENV.chmod(0o600)
def run(command,*,data=None,output=None):
    p=subprocess.run(command,input=data,stdout=output if output is not None else subprocess.PIPE,stderr=subprocess.PIPE)
    if p.returncode:raise RuntimeError('Security preparation command failed; server credentials and data were not logged.')
    return p.stdout
def sql(statement,db='sahagu_fieldwork'):
    return run(['docker','exec','-i','sahagu-db','psql','-X','-v','ON_ERROR_STOP=1','-U','sahagu_admin','-d',db,'-Atq'],data=statement.encode())
marker=STATE/'restore-verified'
if not marker.exists():
    size=int(sql('select pg_database_size(current_database());').strip())
    if shutil.disk_usage(STATE).free < size*3+512*1024*1024:raise RuntimeError('Insufficient free space for backup and restore verification; database unchanged.')
    backup=STATE/'database.dump'
    with backup.open('wb') as out:
        run(['docker','exec','sahagu-db','pg_dump','-U','sahagu_admin','-d','sahagu_fieldwork','-Fc'],output=out)
    backup.chmod(0o600)
    check='security_restore_'+secrets.token_hex(6)
    sql('CREATE DATABASE '+check+';',db='postgres')
    try:
        with backup.open('rb') as source:
            p=subprocess.run(['docker','exec','-i','sahagu-db','pg_restore','--exit-on-error','--no-owner','--no-acl','-U','sahagu_admin','-d',check],stdin=source,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        if p.returncode:raise RuntimeError('Backup restore failed; runtime role was not changed.')
        assert int(sql("select count(*) from information_schema.tables where table_schema='public';",check))>0
        sql('select count(*) from users;',check)
        marker.write_text('Database backup restored and validated before runtime role migration.\n')
    finally:sql('DROP DATABASE '+check+' WITH (FORCE);',db='postgres')
values={}
sql((ROOT/'backend/src/main/resources/db/project_report_schema.sql').read_text(encoding='utf-8'))
for line in ENV.read_text().splitlines() if ENV.exists() else []:
    m=re.match(r'\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)',line)
    if m:values[m[1]]=m[2].strip().strip(chr(34)+chr(39))
password=values.get('DB_RUNTIME_PASSWORD') or secrets.token_urlsafe(36)
if not re.fullmatch(r'[A-Za-z0-9_-]{32,128}',password):raise RuntimeError('Unexpected runtime credential format; leaving configuration untouched.')
sql("DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sahagu_app') THEN CREATE ROLE sahagu_app; END IF; END $$;\n"
    +"ALTER ROLE sahagu_app LOGIN PASSWORD '"+password+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;\n"
    +"GRANT CONNECT ON DATABASE sahagu_fieldwork TO sahagu_app;\nGRANT USAGE ON SCHEMA public TO sahagu_app;\n"
    +"GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO sahagu_app;\n"
    +"GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO sahagu_app;\n"
    +"ALTER DEFAULT PRIVILEGES FOR ROLE sahagu_admin IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO sahagu_app;\n"
    +"ALTER DEFAULT PRIVILEGES FOR ROLE sahagu_admin IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO sahagu_app;")
lines=[line for line in ENV.read_text().splitlines() if not re.match(r'\s*(?:DB_RUNTIME_USER|DB_RUNTIME_PASSWORD|GEMINI_API_KEY|GOOGLE_API_KEY|ORS_API_KEY|SSM_GEMINI_PARAM)=',line)] if ENV.exists() else []
temporary=ENV.with_suffix('.security-tmp')
tag=os.environ.get('API_IMAGE_TAG')
if tag:
    if not re.fullmatch(r'source-[0-9a-f]{20}',tag):raise RuntimeError('Unexpected immutable image tag; deployment stopped.')
    lines=[line for line in lines if not line.startswith('API_IMAGE_TAG=')]
    lines.append('API_IMAGE_TAG='+tag)
temporary.write_text('\n'.join(lines)+f'\nDB_RUNTIME_USER=sahagu_app\nDB_RUNTIME_PASSWORD={password}\n')
temporary.chmod(0o600);temporary.replace(ENV);ENV.chmod(0o600)
print('Database backup restore verified; limited runtime account and secret-file permissions prepared.')
