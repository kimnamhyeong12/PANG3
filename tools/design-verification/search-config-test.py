"""Exercise Compose interpolation without loading a real .env or printing values."""
import json, os, subprocess, tempfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix='search-config-') as directory:
    empty=Path(directory)/'empty.env'
    empty.write_text('',encoding='utf-8')
    for provided in (False,True):
        environment=dict(os.environ)
        environment.pop('KAKAO_REST_API_KEY',None)
        if provided:
            environment['KAKAO_REST_API_KEY']='explicit-test-only'
        result=subprocess.run(['docker','compose','--env-file',str(empty),'-f',str(root/'docker-compose.yml'),'config','--format','json'],cwd=root,env=environment,capture_output=True,text=True)
        assert result.returncode==0,'Compose configuration failed'
        actual=json.loads(result.stdout)['services']['backend']['environment'].get('KAKAO_REST_API_KEY')
        assert actual==('explicit-test-only' if provided else None),'Compose must not mask SSM with an empty REST credential'
print('PASS: unset REST credentials stay absent; explicit server overrides remain supported')
