"""Generate vector previews from the downloadable HWPX sample.

Build-only dependency rhwp-python==0.8.1 (MIT). No renderer ships to clients.
"""
import hashlib
import json
import pathlib
import re
from zipfile import ZipFile
from xml.etree import ElementTree
import rhwp

root = pathlib.Path(__file__).resolve().parents[1]
source = root / 'public/samples/pinwork-report.hwpx'
# Validate with a separate XML parser before a permissive renderer can hide errors.
with ZipFile(source) as package:
    for name in package.namelist():
        if name.endswith('.xml'):
            ElementTree.fromstring(package.read(name))
document = rhwp.parse(source)
pages = []
for index in range(document.page_count):
    svg = document.render_svg(index)
    name = f'pinwork-hwpx-page-{index + 1}.svg'
    (source.parent / name).write_text(svg, encoding='utf-8')
    dimensions = [float(value) for value in re.search(r'viewBox="([^"]+)"', svg)[1].split()]
    pages.append({'src': '/samples/' + name, 'width': dimensions[2], 'height': dimensions[3]})
manifest = {'source': '/samples/pinwork-report.hwpx', 'sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
            'renderer': 'rhwp-python 0.8.1 (MIT)', 'pages': pages}
(root / 'src/lib/reportSamplePreview.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Rendered {len(pages)} HWPX pages')
