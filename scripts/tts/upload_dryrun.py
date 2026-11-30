"""R7: plan the upload of the packed tree to a public Hugging Face dataset. Dry run by default.

  python upload_dryrun.py [--packed DIR] [--repo amosroger91/the-word-audio]

Prints what would be uploaded and the command to run. It never uploads unless --yes is given AND
HF_TOKEN is set; publishing goes out under the owner's account, so only do that with their go-ahead.
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import config
from manifest import validate


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--packed', default=str(config.OUT / 'packed'))
    p.add_argument('--repo', default='amosroger91/the-word-audio')
    p.add_argument('--yes', action='store_true', help='really upload (needs HF_TOKEN)')
    a = p.parse_args()
    packed = Path(a.packed)
    manifest = json.loads((packed / 'manifest.json').read_text(encoding='utf-8'))
    validate(manifest)
    total, bad = 0, []
    for rel, f in manifest['files'].items():
        blob = (packed / rel).read_bytes()
        total += len(blob)
        if hashlib.sha256(blob).hexdigest() != f['sha256']:
            bad.append(rel)
    files = sorted(str(x.relative_to(packed)) for x in packed.rglob('*') if x.is_file())
    print(json.dumps(dict(repo=a.repo, repo_type='dataset', files=len(files), opus_bytes=total, sha_mismatch=bad), indent=1))
    cmd = ['hf', 'upload-large-folder', a.repo, str(packed), '--repo-type', 'dataset']
    print('command:', ' '.join(cmd))
    if bad:
        sys.exit('sha256 mismatch; refusing')
    if not a.yes:
        print('dry run: nothing uploaded')
        return
    if not os.environ.get('HF_TOKEN'):
        sys.exit('HF_TOKEN not set; nothing uploaded')
    subprocess.run(cmd, check=True)


if __name__ == '__main__':
    main()
