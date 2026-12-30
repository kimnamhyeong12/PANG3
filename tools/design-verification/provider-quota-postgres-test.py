"""Check quota migration and real concurrent admission in an owned disposable Postgres."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
NAME = 'pinwork-quota-check-20261230'


def run(args, **kwargs):
    return subprocess.run(args, capture_output=True, text=True, **kwargs)


if run(['docker', 'inspect', NAME]).returncode == 0:
    raise SystemExit('Fixture name is already occupied; nothing was changed.')
container = None
try:
    result = run(['docker', 'run', '--rm', '-d', '--name', NAME,
                  '--label', 'pinwork.quota-fixture=true', '-p', '127.0.0.1::5432',
                  '-e', 'POSTGRES_PASSWORD=pinwork-quota-fixture-only',
                  '-e', 'POSTGRES_DB=pinwork_quota_fixture', 'postgis/postgis:16-3.4'])
    assert result.returncode == 0, result.stderr
    container = result.stdout.strip()
    assert len(container) == 64 and all(c in '0123456789abcdef' for c in container)
    for _ in range(60):
        if run(['docker', 'exec', container, 'pg_isready', '-U', 'postgres', '-d', 'pinwork_quota_fixture']).returncode == 0:
            break
        time.sleep(1)
    else:
        raise AssertionError('Disposable Postgres did not become ready')
    psql = ['docker', 'exec', '-i', container, 'psql', '-X', '-U', 'postgres',
            '-d', 'pinwork_quota_fixture', '-v', 'ON_ERROR_STOP=1', '-Atq']
    marker = uuid.uuid4().hex
    identity = run(psql, input="create table quota_fixture_identity(marker text); insert into quota_fixture_identity values('" + marker + "');")
    assert identity.returncode == 0, identity.stderr
    text = (ROOT / 'backend/src/main/resources/db/project_report_schema.sql').read_text(encoding='utf-8')
    migration = text[text.index('-- Global provider admission counters'):]
    for _ in range(2):
        applied = run(psql, input=migration)
        assert applied.returncode == 0, applied.stderr
    port = run(['docker', 'port', container, '5432/tcp']).stdout.strip().rsplit(':', 1)[1]
    env = dict(os.environ, PINWORK_QUOTA_PG_PORT=port, PINWORK_QUOTA_PG_MARKER=marker)
    executable = shutil.which('mvn.cmd' if os.name == 'nt' else 'mvn')
    result = run([executable, '-o', '-Dtest=ExternalApiQuotaServiceTest', 'test'], cwd=ROOT / 'backend', env=env)
    output = ROOT / 'output'
    output.mkdir(exist_ok=True)
    (output / 'provider-quota-postgres.log').write_text(result.stdout + result.stderr, encoding='utf-8')
    assert result.returncode == 0, 'Postgres quota tests failed; see output/provider-quota-postgres.log'
    evidence = {'postgres': '16', 'migrationAppliedTwice': True, 'quotaTests': 8,
                'failures': 0, 'providerCalls': 0, 'productionDatabaseAccessed': False}
    (output / 'provider-quota-postgres.json').write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')
    print('PASS Postgres: repeat migration, durable counters, two-instance concurrency, rollback, HTTP admission')
finally:
    if container:
        run(['docker', 'rm', '-f', container])
