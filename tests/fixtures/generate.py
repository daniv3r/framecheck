"""Generate synthetic RGB PNG fixtures; no photographs or third-party assets."""
import struct
import zlib
from pathlib import Path

def chunk(name, data):
    return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))

def make(path, changed=False, width=64, height=48, metadata=False):
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            rows.extend((255 if changed and x < 20 and y < 20 else x * 3, y * 4, 100))
    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    # TIFF IFD0: Make = "FrameCheck". Synthetic metadata, not a camera claim.
    tiff = b'II' + struct.pack('<HIH', 42, 8, 1) + struct.pack('<HHII', 0x010f, 2, 11, 26) + struct.pack('<I', 0) + b'FrameCheck\0'
    exif = chunk(b'eXIf', tiff) if metadata else b''
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + exif + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))

root = Path(__file__).parent
make(root / 'original.png')
make(root / 'identical.png')
make(root / 'altered.png', changed=True)
make(root / 'different-size.png', width=32, height=48)
make(root / 'metadata.png', metadata=True)
