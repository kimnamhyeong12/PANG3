"""Exercise Compose interpolation without loading a real .env or printing values."""
import json, os, shutil, subprocess, tempfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
optional=('KAKAO_REST_API_KEY','KAKAO_JAVASCRIPT_KEY','GEMINI_API_KEY','S3_BUCKET_NAME',
          'KOREA_HOLIDAY_API_KEY','VWORLD_API_KEY','SGIS_CONSUMER_KEY','SGIS_CONSUMER_SECRET')
with tempfile.TemporaryDirectory(prefix='search-config-') as directory:
    empty=Path(directory)/'empty.env'
    empty.write_text('',encoding='utf-8')
    cases=[(('docker-compose.yml',),{'backend':optional[:3]}),
           (('docker-compose.yml','docker-compose.ai.yml'),{'backend':optional[:4],'ai':('GEMINI_API_KEY',)}),
           (('docker-compose-local.yml',),{'backend':('KOREA_HOLIDAY_API_KEY',)})]
    for files,services in cases:
        for provided in (False,True):
            environment={key:value for key,value in os.environ.items() if key not in optional}
            if provided:environment.update({name:'explicit-test-only' for name in optional})
            command=['docker','compose','--env-file',str(empty),'--profile','*']
            for file in files:command+=['-f',str(root/file)]
            result=subprocess.run(command+['config','--format','json'],cwd=root,env=environment,capture_output=True,text=True)
            assert result.returncode==0,'Compose configuration failed'
            config=json.loads(result.stdout)
            for service,names in services.items():
                for name in names:
                    actual=config['services'][service]['environment'].get(name)
                    assert actual==('explicit-test-only' if provided else None),f'{files}/{service}/{name} must preserve SSM fallback'
    shell='C:/Program Files/Git/bin/bash.exe' if os.name=='nt' else shutil.which('bash')
    assert shell and Path(shell).is_file(),'Bash is required to verify container startup'
    fake_bin=Path(directory)/'bin';fake_bin.mkdir()
    probe_names=optional+('SPRING_DATASOURCE_PASSWORD','KEEP_EMPTY')
    java=fake_bin/'java'
    java.write_text('#!/bin/sh\n'+''.join(f'if [ "${{{name}+x}}" = x ]; then echo "{name}:set"; else echo "{name}:unset"; fi\n' for name in probe_names)+"printf 'ARG:%s\\n' \"$@\"\n",encoding='utf-8');java.chmod(0o755)
    bootstrap='probe_bin="$1"; shift; probe_bin=$(cygpath -u "$probe_bin" 2>/dev/null || printf "%s" "$probe_bin"); PATH="$probe_bin:/usr/bin:/bin"; export PATH; exec sh "$@"'
    for supplied in ('',' \t\n','explicit-test-only'):
        environment=dict(os.environ);environment.update({name:supplied for name in optional})
        environment.update({'SPRING_DATASOURCE_PASSWORD':'${db.password}','KEEP_EMPTY':''})
        result=subprocess.run([shell,'-c',bootstrap,'probe',fake_bin.as_posix(),(root/'backend/docker-entrypoint.sh').as_posix(),'--test-forwarded=true'],env=environment,capture_output=True,text=True)
        assert result.returncode==0,'Container startup probe failed: '+result.stderr
        for name in optional:assert f'{name}:{"set" if supplied.strip() else "unset"}' in result.stdout,f'{name}: blank values must not mask SSM'
        assert 'SPRING_DATASOURCE_PASSWORD:set' in result.stdout and 'KEEP_EMPTY:set' in result.stdout,'Unrelated settings must remain unchanged'
        assert 'ARG:-jar' in result.stdout and 'ARG:--test-forwarded=true' in result.stdout,'Java arguments must be preserved'
    # Source a copy so an operator's real infra/config.env is never loaded.
    copied_loader=Path(directory)/'infra/scripts/load-gemini-key.sh'
    copied_loader.parent.mkdir(parents=True)
    copied_loader.write_text((root/'infra/scripts/load-gemini-key.sh').read_text(encoding='utf-8'),encoding='utf-8')
    aws=fake_bin/'aws'
    aws.write_text('#!/bin/sh\ncase "$TASK_TEST_AWS_MODE" in\n fail) exit 1;;\n empty) printf " \\n";;\n good) printf "ssm-test-only";;\nesac\n',encoding='utf-8');aws.chmod(0o755)
    runner=Path(directory)/'check-loader.sh'
    runner.write_text('''#!/bin/bash
status=0
source "$1" >/dev/null 2>&1 || status=$?
if [ "$TASK_TEST_AWS_MODE" = good ]; then
  [ "$status" -eq 0 ] && [ "$GEMINI_API_KEY" = ssm-test-only ]
else
  [ "$status" -eq 1 ] && [ "$GEMINI_API_KEY" = existing-test-only ]
fi
''',encoding='utf-8')
    for mode in ('fail','empty','good'):
        environment=dict(os.environ,TASK_TEST_AWS_MODE=mode,GEMINI_API_KEY='existing-test-only')
        result=subprocess.run([shell,'-c',bootstrap.replace('exec sh','exec bash'),'probe',fake_bin.as_posix(),runner.as_posix(),copied_loader.as_posix()],env=environment,capture_output=True,text=True)
        assert result.returncode==0,f'SSM loader must preserve existing values on {mode} and commit only a valid result'
print('PASS: production/local/AI Compose optional keys; blank/whitespace startup values; valid overrides; database placeholders; Java arguments')
print('PASS: SSM loader preserves an existing key on read failure/blank response and replaces it only on successful loading')
