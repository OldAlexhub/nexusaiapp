"""Build the Web package and a checked, paired developer-import bundle."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--sdk', type=Path, default=root / '.local/memomind-toolkit')
args = parser.parse_args()
sdk = args.sdk.resolve()
revision = subprocess.check_output(['git', '-C', str(sdk), 'rev-parse', 'HEAD'], text=True).strip()
expected = 'fc11250cc2e302977df60338089f3c4c2400d8cf'
if revision != expected:
    raise SystemExit('Use the documented SDK revision; review compatibility before changing it.')
version = json.loads((root / 'memomind/manifest.json').read_text())['version']
release = '.'.join(version.split('.')[:2])
artifacts = root / 'artifacts'
web = artifacts / f'Nexus-Life-{release}.mmpkg'
bundle = artifacts / f'Nexus-Life-MemoMind-{release}.zip'
bridge = artifacts / 'memomind'
subprocess.run(['node', str(sdk / 'PhoneSDK/tools/build-mmpkg.mjs'), str(root / 'memomind'), str(web)], check=True)
# This uses the documented four-file import format, not an assertion of Studio execution.
with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as archive:
    for source, name in [(web, web.name), (bridge / 'web_bridge.gmp', 'web_bridge.gmp'),
                         (bridge / 'web_bridge.review.json', 'review.json'),
                         (bridge / 'web_bridge.review-source.enc', 'source.enc')]:
        archive.write(source, name)
subprocess.run(['python', str(sdk / '.agents/skills/memomind-example-app/scripts/check_pair.py'),
                '--delivery', '--web', str(web), '--glass', str(bridge / 'manifest.json'),
                '--gmp', str(bridge / 'web_bridge.gmp'), '--bundle', str(bundle)], check=True)
evidence = {'version': version, 'sdk': revision, 'bundle': bundle.name,
            'sha256': hashlib.sha256(bundle.read_bytes()).hexdigest(),
            'builtWith': 'official MMPKG packager + documented paired ZIP format',
            'desktopStudioExecuted': False, 'physicalGlassesTested': False}
(artifacts / f'Nexus-Life-MemoMind-{release}.json').write_text(json.dumps(evidence, indent=2) + '\n')
print(f'Paired bundle: {bundle}')
