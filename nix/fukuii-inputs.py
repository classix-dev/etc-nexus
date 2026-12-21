"""Verify pre-staged Maven jars and extract only third-party dependencies."""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import tarfile

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from runner import directory

ROOT = Path(__file__).resolve().parents[1]
ART = directory('NEXUS_INFRA')/'artifacts'
NIX = ROOT/'nix/local'


def digest(stream):
    return hashlib.file_digest(stream, 'sha256').hexdigest()


def check(condition):
    if not condition:
        raise ValueError('Unexpected compiler or dependency input')


def add(folder, expected):
    actual = subprocess.check_output([NIX, 'hash', 'path', folder], text=True).strip()
    check(actual == expected)
    subprocess.run([NIX, 'store', 'add', '--mode', 'nar', folder], check=True)


def stage():
    compiler = ART/'fukuii-toolchain'
    names = set()
    for row in (ROOT/'nix/fukuii-compiler.sha256').read_text().splitlines():
        sha, name = row.split()
        names.add(name)
        with (compiler/name).open('rb') as stream:
            check(digest(stream) == sha)
    check(names == {p.name for p in compiler.iterdir()})
    add(compiler, 'sha256-YvwtS8eR7OqavHuEmjhc3JFOLMhftDpZIZxcZ5rMCk0=')
    libs = ART/'fukuii-libs'
    if not libs.exists():
        with tarfile.open(ART/'wasp/fukuii.oci') as archive:
            manifest = archive.extractfile('blobs/sha256/1505403a7cbbc38a54d6250873bd71c596200d748fa883bde7c7a6966ee8c918')
            layer = json.load(manifest)['layers'][6]['digest'].split(':')[1]
            entry = 'blobs/sha256/'+layer
            check(digest(archive.extractfile(entry)) == layer)
            libs.mkdir()
            with tarfile.open(fileobj=archive.extractfile(entry), mode='r|gz') as jars:
                for member in jars:
                    path = Path(member.name)
                    if not member.isfile() or path.parent != Path('app/fukuii/lib') or path.suffix != '.jar':
                        continue
                    if 'chipprbots' in path.name or 'fukuii' in path.name:
                        continue
                    with (libs/path.name).open('xb') as out:
                        shutil.copyfileobj(jars.extractfile(member), out)
    add(libs, 'sha256-gKSO2hjabnxcQ1ibBvkR2HYm/6gpNrN8x2sWx+ugt90=')


if __name__ == '__main__':
    stage()
