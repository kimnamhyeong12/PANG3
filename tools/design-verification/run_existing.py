"""Run focused existing JUnit tests offline, without stale Maven target classes."""
from pathlib import Path
import subprocess, shutil, os, uuid, sys
root=Path(__file__).resolve().parents[2]
out=root/'output/design-verification'/('existing-'+uuid.uuid4().hex[:8])
out.mkdir(parents=True)
classes=out/'classes';classes.mkdir()
deps=(root/'backend/target/release-test-classpath.txt').read_text().strip()
launcher=Path.home()/'.m2/repository/org/junit/platform/junit-platform-launcher/1.12.2/junit-platform-launcher-1.12.2.jar'
deps+=os.pathsep+str(launcher)
sources=[*(root/'backend/src/main/java').rglob('*.java'),*(root/'backend/src/test/java').rglob('*.java'),root/'tools/design-verification/ExistingTests.java']
args=['-encoding','UTF-8','-parameters','-cp',deps,'-d',str(classes),*map(str,sources)]
argfile=out/'javac.args';argfile.write_text('\n'.join('"'+s.replace('\\','/')+'"' for s in args),encoding='utf-8')
env={k:v for k,v in os.environ.items() if not k.upper().startswith(('SPRING_','AWS_','FIELDWORK_','DB_','GEMINI_','KAKAO_','ORS_','SGIS_')) and k.upper() not in {'JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS'}}
print(out,flush=True)
with (out/'compile.log').open('w',encoding='utf-8') as log:
    result=subprocess.run([shutil.which('javac'),'@'+str(argfile)],env=env,stdout=log,stderr=subprocess.STDOUT)
if result.returncode:raise SystemExit('Compile failed; see compile.log')
names=['SupportInquiryServiceTest','GroupMemberRemovalTest','PhotoLocationServiceTest','ProjectReportServiceTest','ProjectProgressEditTest','ReportRetentionServiceTest','ReportPreparationTest','ProjectPlaceWorkflowTest','LocalReportServiceTest']
tests=['com.fieldwork.service.'+s for s in names]+['com.fieldwork.security.TaskTransferHistoryTest','com.fieldwork.security.ReleaseAuthIntegrationTest']
if len(sys.argv)>1:tests=sys.argv[1:]
if tests==['--all']:
    tracked=subprocess.check_output(['git','ls-files','backend/src/test/java'],cwd=root,text=True).splitlines()
    tests=[p.removeprefix('backend/src/test/java/').removesuffix('.java').replace('/','.') for p in tracked if p.endswith('Test.java')]
agent=next(s for s in deps.split(os.pathsep) if Path(s).name.startswith('byte-buddy-agent-'))
cp=os.pathsep.join(map(str,[classes,root/'backend/src/test/resources',root/'backend/src/main/resources',deps]))
main=tests[1:] if tests[0]=='--main' else ['designprobe.ExistingTests',*tests]
with (out/'execution.log').open('w',encoding='utf-8') as log:
    result=subprocess.run([shutil.which('java'),'-ea','-Xmx768m','-Dfile.encoding=UTF-8','-javaagent:'+agent,'-cp',cp,*main],cwd=root/'backend',env=env,stdout=log,stderr=subprocess.STDOUT,timeout=240)
print('EXIT_CODE',result.returncode,flush=True)
raise SystemExit(result.returncode)
