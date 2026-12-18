// The Gene ID export has one worksheet with five columns of text. Use
// inline strings so Excel reads identifiers as text, including leading zeros.
const sheetNS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageNS = "http://schemas.openxmlformats.org/package/2006";
const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };
function rowXml(values: readonly string[], index: number): string {
  const cells = values.map((value) =>
    `<c t="inlineStr"><is><t xml:space="preserve">${value.replace(/[&<>]/g, (c) => entities[c]!)}</t></is></c>`,
  );
  return `<row r="${index}">${cells.join("")}</row>`;
}

export function geneIdWorkbook(headers: readonly string[], rows: readonly (readonly string[])[]): Blob {
  const content = [
    ["[Content_Types].xml",
      `<Types xmlns="${packageNS}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${workbookType}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${workbookType}.worksheet+xml"/></Types>`],
    ["_rels/.rels",
      `<Relationships xmlns="${packageNS}/relationships"><Relationship Id="rId1" Type="${relNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml",
      `<workbook xmlns="${sheetNS}" xmlns:r="${relNS}"><sheets><sheet name="Gene IDs" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels",
      `<Relationships xmlns="${packageNS}/relationships"><Relationship Id="rId1" Type="${relNS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml",
      `<worksheet xmlns="${sheetNS}"><sheetData>${rowXml(headers, 1)}${rows.map((row, i) => rowXml(row, i + 2)).join("")}</sheetData></worksheet>`],
  ] as const;
  return new Blob(zipParts(content), { type: `${workbookType}.sheet` });
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!;
  return crc ^ 0xffffffff;
}

// Store the five entries directly. Blob joins the parts without copying them
// through another temporary buffer.
function zipParts(content: readonly (readonly [string, string])[]): BlobPart[] {
  const encoder = new TextEncoder();
  const files: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let directorySize = 0;
  for (const [file, text] of content) {
    const name = encoder.encode(file);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // ZIP date for 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    files.push(local.buffer, name, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    directory.push(central.buffer, name);
    directorySize += central.byteLength + name.length;
    offset += local.byteLength + name.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, content.length, true);
  end.setUint16(10, content.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return [...files, ...directory, end.buffer];
}
