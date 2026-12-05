"""Check the rendered interview site against its published SEO metadata."""
import json
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree

ORIGIN = 'https://interview.javaguide.cn'
CATALOG = '/java/'  # Receives search traffic even though the live sitemap omits it.


class PageHead(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_head = False
        self.in_title = False
        self.titles = []
        self.descriptions = []
        self.canonicals = []
        self.robots = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == 'head':
            self.in_head = True
        if not self.in_head:
            return
        if tag == 'title':
            self.in_title = True
            self.titles.append('')
        elif tag == 'link' and 'canonical' in attrs.get('rel', '').lower().split():
            self.canonicals.append(attrs.get('href', ''))
        elif tag == 'meta':
            name = attrs.get('name', '').lower()
            if name == 'description':
                self.descriptions.append(attrs.get('content', ''))
            elif name in ('robots', 'googlebot', 'bingbot'):
                self.robots.extend(attrs.get('content', '').lower().replace(',', ' ').split())

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False
        elif tag == 'head':
            self.in_head = False

    def handle_data(self, data):
        if self.in_title:
            self.titles[-1] += data


def sitemap_paths(site):
    root = ElementTree.parse(site / 'sitemap.xml').getroot()
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    if root.tag != ns + 'urlset':
        raise ValueError('expected a sitemap urlset')
    paths = set()
    for entry in root.findall(ns + 'url'):
        url = entry.findtext(ns + 'loc', '').strip()
        path = urlsplit(url).path
        decoded = unquote(path)
        if (url != ORIGIN + path or not path.startswith('/') or '//' in decoded
                or any(part in ('.', '..') for part in decoded.split('/'))):
            raise ValueError('unexpected sitemap URL: ' + url)
        if path in paths:
            raise ValueError('duplicate sitemap URL: ' + url)
        paths.add(path)
    return paths


def check(site):
    snapshot = Path(__file__).with_name('expected-metadata.json')
    metadata = json.loads(snapshot.read_text(encoding='utf-8'))
    expected = {**metadata['published'], **metadata['new']}
    required = set(expected) - {CATALOG}
    paths = sitemap_paths(site)
    errors = [path + ': missing from sitemap' for path in sorted(required - paths)]
    descriptions = {}
    for path in sorted(paths | set(expected)):
        filename = unquote(path[1:]) + ('index.html' if path.endswith('/') else '')
        html = site / filename
        if not html.is_file():
            errors.append(path + ': missing HTML')
            continue
        head = PageHead()
        head.feed(html.read_text(encoding='utf-8'))
        head.close()
        if head.canonicals != [ORIGIN + path]:
            errors.append(f'{path}: unexpected canonical {head.canonicals!r}')
        if {'noindex', 'none'}.intersection(head.robots):
            errors.append(path + ': indexing is disabled')
        for key, values in [('title', head.titles), ('description', head.descriptions)]:
            if len(values) != 1 or not values[0].strip():
                errors.append(f'{path}: expected one nonempty {key}')
            elif key in expected.get(path, {}) and values[0] != expected[path][key]:
                errors.append(f'{path}: {key} differs from approved metadata')
        if len(head.descriptions) == 1:
            descriptions[path] = head.descriptions[0].strip()

    counts = Counter(descriptions.values())
    for path, desc in descriptions.items():
        if counts[desc] > 1:
            errors.append(path + ': description shared by multiple pages')
    if errors:
        raise ValueError('\n'.join(errors))
    print(f'Passed SEO checks for {len(paths)} sitemap URLs plus {CATALOG}; '
          f"{len(metadata['published'])} live titles and descriptions matched; "
          f"{len(metadata['new'])} new-page metadata record(s) matched.")


if __name__ == '__main__':
    try:
        check(Path(sys.argv[1]))
    except (OSError, ValueError, ElementTree.ParseError) as exc:
        sys.exit(str(exc))
