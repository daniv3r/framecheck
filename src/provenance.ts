const iptcNamespace = 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/';
const rdfNamespace = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const source = 'XMP Iptc4xmpExt:DigitalSourceType';
const kinds: Record<string, string> = {
  'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia': 'Declared generative AI creation',
  'http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia': 'Declared generative AI editing',
};

export function interpretSourceTypes(values: string[]) {
  return [...new Set(values)].flatMap(value => Object.hasOwn(kinds, value) ? [{ kind: kinds[value], source, value }] : []);
}

export function sourceTypesFromXmp(raw: string): string[] | null {
  // Some containers include an XMP chunk header before the XML packet.
  const start = raw.indexOf('<');
  if (start < 0) return null;
  const document = new DOMParser().parseFromString(raw.slice(start), 'application/xml');
  if (document.getElementsByTagName('parsererror').length) return null;
  const values: string[] = [];
  for (const element of Array.from(document.getElementsByTagName('*'))) {
    const attribute = element.getAttributeNS(iptcNamespace, 'DigitalSourceType');
    if (attribute) values.push(attribute.trim());
    if (element.namespaceURI === iptcNamespace && element.localName === 'DigitalSourceType') {
      const value = element.getAttributeNS(rdfNamespace, 'resource') || element.textContent;
      if (value) values.push(value.trim());
    }
  }
  return values;
}
