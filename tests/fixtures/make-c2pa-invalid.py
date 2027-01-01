"""Create a modified JPEG test copy at a new path; preserve the signed source."""
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit('Usage: python3 tests/fixtures/make-c2pa-invalid.py OUTPUT.jpg')
source = Path(__file__).with_name('c2pa-valid.jpg').read_bytes()
if not source.endswith(b'\xff\xd9'):
    raise SystemExit('Expected JPEG end marker')
with Path(sys.argv[1]).open('xb') as output:
    output.write(source[:-2] + bytes.fromhex('fffe00045859') + source[-2:])
