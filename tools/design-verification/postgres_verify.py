"""Fresh isolated PostGIS database; never accepts a database URL or credentials.
Requires the local Docker engine and the existing postgis/postgis:16-3.4 image.
Always removes only the container created by this run; retains test artifacts.
"""
from pathlib import Path
import subprocess, os, shutil, uuid, time, json

root=Path(__file__).resolve().parents[2]
out=root/'output/design-verification'/('postgres-'+uuid.uuid4().hex[:8]);out.mkdir(parents=True)
print(out,flush=True)
env={k:v for k,v in os.environ.items() if not k.upper().startswith(('SPRING_','AWS_','FIELDWORK_','DB_','GEMINI_','KAKAO_','ORS_','SGIS_')) and k.upper() not in {'JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS'}}
classes=out/'classes';classes.mkdir()
deps=(root/'backend/target/release-test-classpath.txt').read_text().strip()
sources=[*(root/'backend/src/main/java').rglob('*.java'),*[(root/'tools/design-verification'/s) for s in ['DesignReproduction.java','DesignRegression.java','PostgresVerification.java']]]
args=['-encoding','UTF-8','-parameters','-cp',deps,'-d',str(classes),*map(str,sources)]
(out/'javac.args').write_text('\n'.join('"'+s.replace('\\','/')+'"' for s in args),encoding='utf-8')
with (out/'compile.log').open('w',encoding='utf-8') as log:
    result=subprocess.run([shutil.which('javac'),'@'+str(out/'javac.args')],env=env,stdout=log,stderr=subprocess.STDOUT)
if result.returncode:raise SystemExit('Compile failed; see compile.log')
(out/'probe.properties').write_text('spring.config.import=\n',encoding='utf-8')
name='pang3-design-'+uuid.uuid4().hex[:12]
owned=False
try:
    # No preexisting containers or database volumes are reused, stopped or removed.
    subprocess.run(['docker','run','--pull=never','--detach','--name',name,'--publish','127.0.0.1::5432',
        '--tmpfs','/var/lib/postgresql/data','--env','POSTGRES_HOST_AUTH_METHOD=trust','--env','POSTGRES_DB=pang3_design',
        'postgis/postgis:16-3.4'],check=True,stdout=subprocess.DEVNULL)
    owned=True
    for attempt in range(60):
        if subprocess.run(['docker','exec',name,'pg_isready','-U','postgres','-d','pang3_design'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:break
        time.sleep(1)
    else:raise RuntimeError('Temporary PostgreSQL did not become ready')
    port=int(subprocess.check_output(['docker','port',name,'5432/tcp'],text=True).strip().split(':')[-1])
    agent=next(s for s in deps.split(os.pathsep) if Path(s).name.startswith('byte-buddy-agent-'))
    cp=os.pathsep.join(map(str,[classes,root/'backend/src/main/resources',deps]))
    with (out/'execution.log').open('w',encoding='utf-8') as log:
        result=subprocess.run([shutil.which('java'),'-ea','-Xmx768m','-Dfile.encoding=UTF-8','-javaagent:'+agent,'-cp',cp,
            'designprobe.PostgresVerification',str(out),str(port)],cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=300)
    if result.returncode:raise SystemExit('Verification failed; see execution.log')
    print((out/'results.json').read_text(),flush=True)
finally:
    if owned:subprocess.run(['docker','rm','--force',name],check=True,stdout=subprocess.DEVNULL)
