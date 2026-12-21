"""Check the published HWPX archive with the standard XML parser before deployment."""
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

web = Path(__file__).resolve().parents[1]
manifest = json.loads((web / 'src/lib/reportSamplePreview.json').read_text(encoding='utf-8'))
sample = web / 'public' / manifest['source'].lstrip('/')
assert hashlib.sha256(sample.read_bytes()).hexdigest() == manifest['sha256'], 'Preview and download must share the same source'
with ZipFile(sample) as package:
    assert package.testzip() is None, 'Damaged archive'
    assert package.read('mimetype') == b'application/hwp+zip'
    xml_names = [name for name in package.namelist() if name.endswith('.xml')]
    assert 'Contents/section0.xml' in xml_names
    for name in xml_names:
        ElementTree.fromstring(package.read(name))
for page in manifest['pages']:
    ElementTree.parse(web / 'public' / page['src'].lstrip('/'))
print('PASS HWPX sample: ZIP integrity, standard XML parsing, source checksum and SVG previews')
