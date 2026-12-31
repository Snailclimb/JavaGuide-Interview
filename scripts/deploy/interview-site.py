#!/usr/bin/python3
"""Restricted deployment entry point for interview.javaguide.cn (Python 3.6+)."""
import fcntl
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.parse import quote, unquote, urlsplit
import xml.etree.ElementTree as ET

BASE = Path('/srv/javaguide-interview')
STATE = BASE / 'state'
RELEASES = BASE / 'releases'
CURRENT = STATE / 'current'
HISTORY = BASE / 'history/assets'
BASELINE = RELEASES / 'baseline'
ENABLE_PUBLISH = BASE / 'content-review-approved'  # root-owned parent
DOMAIN = 'interview.javaguide.cn'
MARKER = 'site-release.txt'
ARTICLE = 'java/java-basis.html'
BUILD = r'build-[0-9]+-[0-9a-f]{40}'
REHEARSAL = r'rehearsal-[0-9]+-[0-9]+'
VERSION = '(?:baseline|' + BUILD + '|' + REHEARSAL + ')'


def unpack(site):
    size = 0
    with tarfile.open(fileobj=sys.stdin.buffer, mode='r|gz') as tar:
        for item in tar:
            path = Path(item.name)
            if path == Path('.') and item.isdir():
                continue
            if path.is_absolute() or any(p.startswith('.') for p in path.parts):
                raise ValueError('unexpected archive path')
            if re.search(r'\.(?:php\d*|phtml|phar|cgi|shtml)(?:\.|$)', str(path), re.I):
                raise ValueError('expected a static site')
            dest = site / path
            if item.isdir():
                dest.mkdir(parents=True, exist_ok=True)
                continue
            if not item.isfile() or item.size < 0:
                raise ValueError('expected regular files')
            size += item.size
            if size > 512 * 1024 * 1024:
                raise ValueError('expanded archive exceeds 512 MiB')
            dest.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(item) as src, dest.open('xb') as out:
                shutil.copyfileobj(src, out)


def homepage_assets(site):
    urls = re.findall(r'(?:src|href)="(/assets/[^"?]+\.(?:css|js))"',
                      (site / 'index.html').read_text())
    if not urls:
        raise ValueError('expected JS/CSS in homepage')
    names = [url.lstrip('/') for url in urls]
    for name in names:
        if '..' in Path(name).parts or not (site / name).is_file():
            raise ValueError('missing homepage resource ' + name)
    return names


def validate(site):
    homepage_assets(site)
    if not (site / ARTICLE).stat().st_size or not (site / 'sitemap.xml').stat().st_size:
        raise ValueError('empty article or sitemap')
    missing = []
    namespace = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    sitemap = ET.parse(str(BASELINE / 'sitemap.xml')).getroot()
    locations = sitemap.findall(namespace + 'url/' + namespace + 'loc')
    if sitemap.tag != namespace + 'urlset' or not locations:
        raise ValueError('baseline sitemap has no readable page URLs')
    for loc in locations:
        url = urlsplit(loc.text)
        if url.hostname != DOMAIN:
            raise ValueError('unexpected baseline sitemap domain')
        name = unquote(url.path.lstrip('/'))
        path = site / name
        if not path.is_file() and not (path / 'index.html').is_file():
            missing.append(url.path)
    if missing:
        raise ValueError('missing live URLs ({}):\n{}'.format(len(missing), '\n'.join(sorted(missing))))


def add_missing(source, target):
    for file in source.rglob('*'):
        if file.is_file():
            dest = target / file.relative_to(source)
            if not dest.exists():
                dest.parent.mkdir(parents=True, exist_ok=True)
                os.link(str(file), str(dest))


def switch(version):
    tmp = STATE / 'current.next'
    if tmp.is_symlink():
        tmp.unlink()
    tmp.symlink_to(RELEASES / version)
    os.replace(str(tmp), str(CURRENT))


def verify_public(version):
    site = RELEASES / version
    names = [MARKER, 'index.html', ARTICLE, 'sitemap.xml',
             homepage_assets(site)[0], homepage_assets(BASELINE)[0]]
    names.extend(p.name for p in (BASE / 'verification').iterdir())
    for name in dict.fromkeys(names):
        path = '' if name == 'index.html' else quote(name)
        url = 'https://{}/{}?release_check={}'.format(DOMAIN, path, int(time.time() * 1e6))
        data = subprocess.check_output(['curl', '-fsS', '--max-time', '20', '--retry', '2', url])
        if hashlib.sha256(data).digest() != hashlib.sha256((site / name).read_bytes()).digest():
            raise ValueError('public content mismatch: ' + name)
    print('Verified public HTTPS: ' + ', '.join(dict.fromkeys(names)), flush=True)


def activate(version):
    old = CURRENT.resolve().name
    add_missing(HISTORY, RELEASES / version / 'assets')
    switch(version)
    try:
        verify_public(version)
    except BaseException:
        switch(old)
        print('Restored ' + old, file=sys.stderr, flush=True)
        raise
    print('Current version: ' + version, flush=True)


def saved():
    return sorted((p for p in RELEASES.iterdir() if re.fullmatch(VERSION, p.name)),
                  key=lambda p: p.stat().st_mtime, reverse=True)


def install(op, version):
    final = RELEASES / version
    if final.exists():
        raise ValueError('version already exists; use rollback to select a verified release')
    previous = CURRENT.resolve().name
    with tempfile.TemporaryDirectory(dir=str(RELEASES), prefix='.prepare-') as tmp:
        site = Path(tmp) / 'site'
        if op == 'rehearse':
            # Source is fixed on this host. No caller-supplied content is accepted.
            shutil.copytree(str(BASELINE), str(site), symlinks=True)
        else:
            site.mkdir(mode=0o755)
            unpack(site)
            shutil.copyfile(str(BASELINE / '.user.ini'), str(site / '.user.ini'))
            (site / '.well-known').symlink_to(BASE / 'acme')
        validate(site)
        for file in (BASE / 'verification').iterdir():
            shutil.copyfile(str(file), str(site / file.name))
        (site / MARKER).write_text(version + '\n')
        add_missing(site / 'assets', HISTORY)
        site.rename(final)
        try:
            activate(version)
        except BaseException:
            if CURRENT.resolve() != final:
                final.rename(site)
            raise
    versions = saved()
    keep = {previous, version, 'baseline'} | {p.name for p in versions[:5]}
    for path in versions:
        if path.name not in keep:
            shutil.rmtree(str(path))


def main():
    os.umask(0o022)
    args = os.environ.get('SSH_ORIGINAL_COMMAND', '').split()
    with (STATE / 'lock').open('a+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args == ['status']:
            print('Current version: ' + CURRENT.resolve().name)
            print('New builds: ' + ('enabled' if ENABLE_PUBLISH.is_file() else 'held for URL review'))
            for path in saved():
                print('- ' + path.name)
            return
        if args == ['check-build']:
            with tempfile.TemporaryDirectory(dir=str(RELEASES), prefix='.check-') as tmp:
                unpack(Path(tmp))
                validate(Path(tmp))
            print('Build covers the baseline URLs; current version: ' + CURRENT.resolve().name)
            return
        if len(args) != 2:
            raise ValueError('unsupported operation')
        op, version = args
        if op == 'rehearse' and re.fullmatch(REHEARSAL, version):
            install(op, version)
        elif op == 'publish' and re.fullmatch(BUILD, version):
            if not ENABLE_PUBLISH.is_file():
                raise ValueError('new releases are held until the live URL review is approved')
            install(op, version)
        elif op == 'rollback' and re.fullmatch(VERSION, version) and (RELEASES / version).is_dir():
            activate(version)
        else:
            raise ValueError('unknown operation or release')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, tarfile.TarError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
