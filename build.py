"""Rebuild the offline shooting prop with Python 3 and its standard library."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def data_url(path, media_type):
    encoded = base64.b64encode(path.read_bytes()).decode('ascii')
    return 'data:' + media_type + ';base64,' + encoded


def build():
    template = (ROOT / 'src' / 'app.html').read_text(encoding='utf-8')
    script = (ROOT / 'src' / 'app.js').read_text(encoding='utf-8')
    graph = json.loads((ROOT / 'src' / 'graph.json').read_text(encoding='utf-8'))
    images = {key: data_url(ROOT / 'media' / 'stills' / (key + '.jpg'), 'image/jpeg')
              for key in graph.pop('image_keys')}
    graph['images'] = images
    data = json.dumps(graph, ensure_ascii=False, separators=(',', ':'))
    for token, value in (('@@DATA@@', data),
                         ('@@VIDEO@@', data_url(ROOT / 'media' / 'la-berge.mp4', 'video/mp4')),
                         ('@@EXPORT_CSS@@', (ROOT / 'src' / 'export.css').read_text(encoding='utf-8')),
                         ('@@EXPORT_VIEW@@', (ROOT / 'src' / 'export.html').read_text(encoding='utf-8')),
                         ('@@EXPORT_JS@@', (ROOT / 'src' / 'export.js').read_text(encoding='utf-8')),
                         ('@@APP@@', script)):
        if template.count(token) != 1:
            raise ValueError('Missing or duplicated template token: ' + token)
        template = template.replace(token, value)
    with (ROOT / 'La_berge_nodes.html').open('w', encoding='utf-8', newline='\n') as output:
        output.write(template)


if __name__ == '__main__':
    build()
