"""Compile CURRENT product sources into a private directory and reproduce design risks.
No existing API, DB, source output directory, or production configuration is used.
"""
from pathlib import Path
import subprocess, shutil, os, datetime, uuid, json, hashlib, sys

sys.stdout.reconfigure(encoding='utf-8')

ROOT=Path(__file__).resolve().parents[2]
HERE=Path(__file__).resolve().parent
stamp=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d')
run=ROOT/'output/design-verification'/(stamp+'-'+uuid.uuid4().hex[:8])
run.mkdir(parents=True)
classes=run/'classes';classes.mkdir()
sources=sorted((ROOT/'backend/src/main/java').rglob('*.java'))
before={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources}
cpfile=ROOT/'backend/target/release-test-classpath.txt'
if not cpfile.exists():raise SystemExit('Offline dependency classpath is missing; no production configuration was loaded.')
deps=cpfile.read_text().strip()
missing=[s for s in deps.split(os.pathsep) if not Path(s).exists()]
if missing:raise SystemExit(f'{len(missing)} offline dependencies are missing')
arguments=['-encoding','UTF-8','-parameters','-cp',deps,'-d',str(classes),*[str(p) for p in sources],*[str(p) for p in HERE.glob('Design*.java')]]
argfile=run/'javac.args'
argfile.write_text('\n'.join('"'+s.replace('\\','/')+'"' for s in arguments),encoding='utf-8')
(run/'probe.properties').write_text('spring.config.import=\n',encoding='utf-8')
excluded=('SPRING_','AWS_','FIELDWORK_','DB_','GEMINI_','KAKAO_','ORS_','SGIS_')
env={k:v for k,v in os.environ.items() if not k.upper().startswith(excluded) and k.upper() not in {'JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS'}}
print('RUN_DIRECTORY '+str(run),flush=True)
with (run/'compile.log').open('w',encoding='utf-8') as log:
    compiled=subprocess.run([shutil.which('javac'),'@'+str(argfile)],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT)
if compiled.returncode:raise SystemExit('Compilation failed; inspect '+str(run/'compile.log'))
agent=next(s for s in deps.split(os.pathsep) if Path(s).name.startswith('byte-buddy-agent-'))
classpath=os.pathsep.join([str(classes),str(ROOT/'backend/src/main/resources'),deps])
with (run/'execution.log').open('w',encoding='utf-8') as log:
    execution=subprocess.run([shutil.which('java'),'-Xmx768m','-Dfile.encoding=UTF-8','-Ddesign.regression=true','-javaagent:'+agent,'-cp',classpath,'designprobe.DesignReproduction',str(run)],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=360)
after={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources}
(run/'source-integrity.json').write_text(json.dumps({'source_count':len(before),'unchanged':before==after,'sha256':before},indent=2),encoding='utf-8')
print('EXIT_CODE '+str(execution.returncode),flush=True)
if (run/'results.json').exists():
    results=json.loads((run/'results.json').read_text(encoding='utf-8'))
    for result in results:print(json.dumps(result,ensure_ascii=False),flush=True)
    if any(r['status'] in {'HARNESS_ERROR','CONTROL_FAIL','REGRESSION_FAIL'} for r in results):raise SystemExit('Incomplete verification; inspect case results')
else:print('No results; inspect execution.log',flush=True)
print('SOURCE_UNCHANGED '+str(before==after),flush=True)
raise SystemExit(execution.returncode)
