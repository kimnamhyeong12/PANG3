"""Exercise Compose interpolation without loading a real .env or printing values."""
import json, os, shutil, subprocess, tempfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
optional=('KAKAO_REST_API_KEY','KAKAO_JAVASCRIPT_KEY','S3_BUCKET_NAME',
          'KOREA_HOLIDAY_API_KEY','VWORLD_API_KEY','SGIS_CONSUMER_KEY','SGIS_CONSUMER_SECRET')
with tempfile.TemporaryDirectory(prefix='search-config-') as directory:
    empty=Path(directory)/'empty.env'
    empty.write_text('',encoding='utf-8')
    cases=[(('docker-compose.yml',),{'backend':optional[:2]}),
           (('docker-compose.yml','docker-compose.ai.yml'),{'backend':optional[:3]}),
           (('docker-compose-local.yml',),{'backend':('KOREA_HOLIDAY_API_KEY',)})]
    for files,services in cases:
        for provided in (False,True):
            environment={key:value for key,value in os.environ.items() if key not in optional}
            environment.update(DB_RUNTIME_PASSWORD='synthetic-runtime-credential-only',LOCAL_DB_PASSWORD='synthetic-local-credential-only')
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
print('PASS: Compose optional keys, blank startup values, valid overrides, database placeholders and Java arguments')
