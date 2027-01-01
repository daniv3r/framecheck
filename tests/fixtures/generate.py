"""Generate synthetic RGB PNG fixtures; no photographs or third-party assets."""
import struct
import zlib
from pathlib import Path

def chunk(name, data):
    return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))

def make(path, changed=False, width=64, height=48, metadata=False, source_type=None, source_namespace='http://iptc.org/std/Iptc4xmpExt/2008-02-29/', malformed=False, remote=False):
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            rows.extend((255 if changed and x < 20 and y < 20 else x * 3, y * 4, 100))
    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    # TIFF IFD0: Make = "FrameCheck". Synthetic metadata, not a camera claim.
    tiff = b'II' + struct.pack('<HIH', 42, 8, 1) + struct.pack('<HHII', 0x010f, 2, 11, 26) + struct.pack('<I', 0) + b'FrameCheck\0'
    exif = chunk(b'eXIf', tiff) if metadata else b''
    xmp = b''
    if source_type or remote:
        xml = ('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:Iptc4xmpExt="' + source_namespace + '" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/' + source_type + '"/></rdf:RDF></x:xmpmeta>').encode()
        if remote:
            xml = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dcterms="http://purl.org/dc/terms/" dcterms:provenance="https://example.invalid/framecheck-c2pa"/></rdf:RDF></x:xmpmeta>'
        if malformed:
            xml = b'<broken>'
        xmp = chunk(b'iTXt', b'XML:com.adobe.xmp\0\0\0\0\0' + xml)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + exif + xmp + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))

root = Path(__file__).parent
make(root / 'original.png')
make(root / 'identical.png')
make(root / 'altered.png', changed=True)
make(root / 'different-size.png', width=32, height=48)
make(root / 'metadata.png', metadata=True)
make(root / 'declared-generated.png', source_type='trainedAlgorithmicMedia')
make(root / 'declared-edited.png', source_type='compositeWithTrainedAlgorithmicMedia')
make(root / 'wrong-namespace.png', source_type='trainedAlgorithmicMedia', source_namespace='http://example.org/not-iptc/')
make(root / 'malformed-xmp.png', source_type='trainedAlgorithmicMedia', malformed=True)
make(root / 'remote-c2pa.png', source_type='', remote=True)
