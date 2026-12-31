import { unzipSync } from 'fflate';
import type {
  ColumnMapping,
  DatasetMappingSummary,
  FieldRole,
  InventoryItem,
  ParsedSheet,
  ParsedWorkbook,
} from '../types/inventory';
import { extractZone } from './locationParser';

// ---------------------------------------------------------------------------
// Error class for friendly user-facing messages
// ---------------------------------------------------------------------------

export class FileParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileParseError';
  }
}

// ---------------------------------------------------------------------------
// Binary / Encoding helpers
// ---------------------------------------------------------------------------

function isLegacyBinaryXls(bytes: Uint8Array): boolean {
  // OLE2 Compound File Binary Format magic header: D0 CF 11 E0 A1 B1 1A E1
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

function isZipArchive(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function decodeTextWithBom(bytes: Uint8Array): string {
  // UTF-16 LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  // UTF-16 BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  // Heuristic UTF-16 without BOM (lots of null bytes in alternating positions)
  if (bytes.length >= 40) {
    let evenNulls = 0;
    let oddNulls = 0;
    const sampleLen = Math.min(bytes.length, 200);
    for (let i = 0; i < sampleLen; i++) {
      if (bytes[i] === 0) {
        if (i % 2 === 0) evenNulls++;
        else oddNulls++;
      }
    }
    if (oddNulls > sampleLen * 0.25 && evenNulls < 5) {
      return new TextDecoder('utf-16le').decode(bytes);
    }
    if (evenNulls > sampleLen * 0.25 && oddNulls < 5) {
      return new TextDecoder('utf-16be').decode(bytes);
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

// ---------------------------------------------------------------------------
// Real OOXML .xlsx parser (sharedStrings, rich text, inlineStr, styles, sparse coords)
// ---------------------------------------------------------------------------

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      idx = idx * 26 + (code - 96);
    }
  }
  return idx - 1;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  return { col: colLettersToIndex(m[1]), row: parseInt(m[2], 10) - 1 };
}

function getElementsByLocalName(parent: Document | Element, localName: string): Element[] {
  const all = parent.getElementsByTagName('*');
  const out: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      out.push(el);
    }
  }
  return out;
}

function getFirstChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === localName) return parent.children[i];
  }
  return null;
}

function extractTextRuns(container: Element): string {
  // Collect <t> text directly or inside <r> rich-text runs, skipping phonetic <rPh>
  let result = '';
  for (let i = 0; i < container.children.length; i++) {
    const child = container.children[i];
    if (child.localName === 't') {
      result += child.textContent ?? '';
    } else if (child.localName === 'r') {
      for (let j = 0; j < child.children.length; j++) {
        if (child.children[j].localName === 't') {
          result += child.children[j].textContent ?? '';
        }
      }
    }
  }
  return result;
}

function normalizeZipPath(path: string): string {
  const stripped = path.replace(/^\/+/, '');
  const segments = stripped.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') resolved.pop();
    else resolved.push(seg);
  }
  return resolved.join('/');
}

function findZipEntry(files: Record<string, Uint8Array>, targetPath: string): Uint8Array | undefined {
  const normalized = normalizeZipPath(targetPath).toLowerCase();
  for (const key of Object.keys(files)) {
    if (normalizeZipPath(key).toLowerCase() === normalized) {
      return files[key];
    }
  }
  return undefined;
}

const BUILTIN_DATE_NUM_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function isDateFormatCode(code: string): boolean {
  // Remove quoted literals and bracketed tags like [Red], [$-409]
  const stripped = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /[dyms]/.test(stripped) && !/^0+(\.0+)?%?$/.test(stripped) && !/#/.test(stripped);
}

interface StylesInfo {
  xfNumFmtIds: number[];
  dateFmtIds: Set<number>;
  percentFmtIds: Set<number>;
  intFmtIds: Set<number>;
}

function parseStylesXml(xml: string | null): StylesInfo {
  const info: StylesInfo = {
    xfNumFmtIds: [],
    dateFmtIds: new Set(BUILTIN_DATE_NUM_FMTS),
    percentFmtIds: new Set([9, 10]),
    intFmtIds: new Set([1, 3, 37, 38]),
  };
  if (!xml) return info;

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const numFmts = getElementsByLocalName(doc, 'numFmt');
  for (const nf of numFmts) {
    const id = parseInt(nf.getAttribute('numFmtId') ?? '', 10);
    const code = nf.getAttribute('formatCode') ?? '';
    if (!Number.isNaN(id)) {
      if (isDateFormatCode(code)) info.dateFmtIds.add(id);
      if (code.includes('%')) info.percentFmtIds.add(id);
    }
  }

  const cellXfs = getElementsByLocalName(doc, 'cellXfs')[0];
  if (cellXfs) {
    for (let i = 0; i < cellXfs.children.length; i++) {
      const xf = cellXfs.children[i];
      if (xf.localName === 'xf') {
        const nfId = parseInt(xf.getAttribute('numFmtId') ?? '0', 10);
        info.xfNumFmtIds.push(Number.isNaN(nfId) ? 0 : nfId);
      }
    }
  }
  return info;
}

function excelSerialToIsoDate(serial: number, date1904: boolean): string {
  const baseMs = date1904
    ? Date.UTC(1904, 0, 1)
    : Date.UTC(1899, 11, 30);
  const wholeDays = Math.floor(serial);
  const d = new Date(baseMs + wholeDays * 86400000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatNumericCell(raw: string, styleIdx: number, styles: StylesInfo, date1904: boolean): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw.trim();

  const nfId = styles.xfNumFmtIds[styleIdx] ?? 0;
  if (styles.dateFmtIds.has(nfId) && num > 1 && num < 100000) {
    return excelSerialToIsoDate(num, date1904);
  }
  if (styles.percentFmtIds.has(nfId)) {
    const pct = num * 100;
    return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
  }
  if (styles.intFmtIds.has(nfId) && Number.isInteger(num)) {
    return String(num);
  }
  // Avoid floating point noise like 12.000000000000002 or scientific notation for IDs
  if (Math.abs(num) >= 1e10 && Number.isInteger(num)) {
    return num.toLocaleString('en-US', { useGrouping: false });
  }
  if (raw.includes('e') || raw.includes('E')) {
    return num.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 6 });
  }
  return String(Number(num.toPrecision(12)));
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const sis = getElementsByLocalName(doc, 'si');
  return sis.map((si) => extractTextRuns(si));
}

function parseXlsxWorkbook(bytes: Uint8Array, fileName: string): ParsedWorkbook {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new FileParseError('Could not read this .xlsx archive. Make sure the file is not password-protected or corrupted.');
  }

  const decoder = new TextDecoder('utf-8');
  const wbBytes = findZipEntry(files, 'xl/workbook.xml');
  if (!wbBytes) {
    throw new FileParseError('This file does not appear to be a valid Excel (.xlsx) workbook.');
  }

  const wbDoc = new DOMParser().parseFromString(decoder.decode(wbBytes), 'application/xml');
  const wbPr = getElementsByLocalName(wbDoc, 'workbookPr')[0];
  const date1904 = wbPr?.getAttribute('date1904') === '1' || wbPr?.getAttribute('date1904') === 'true';

  // Read relationships to map rId -> worksheet path
  const relsBytes = findZipEntry(files, 'xl/_rels/workbook.xml.rels');
  const relMap = new Map<string, string>();
  if (relsBytes) {
    const relsDoc = new DOMParser().parseFromString(decoder.decode(relsBytes), 'application/xml');
    for (const rel of getElementsByLocalName(relsDoc, 'Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) {
        const resolved = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
        relMap.set(id, normalizeZipPath(resolved));
      }
    }
  }

  // Shared strings & styles
  const ssBytes = findZipEntry(files, 'xl/sharedStrings.xml');
  const sharedStrings = parseSharedStrings(ssBytes ? decoder.decode(ssBytes) : null);
  const stylesBytes = findZipEntry(files, 'xl/styles.xml');
  const styles = parseStylesXml(stylesBytes ? decoder.decode(stylesBytes) : null);

  const sheetEls = getElementsByLocalName(wbDoc, 'sheet');
  const sheets: ParsedSheet[] = [];

  for (let sIdx = 0; sIdx < sheetEls.length; sIdx++) {
    const sheetEl = sheetEls[sIdx];
    const sheetName = sheetEl.getAttribute('name') || `Sheet ${sIdx + 1}`;
    const rId =
      sheetEl.getAttribute('r:id') ||
      sheetEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
      '';
    const targetPath = relMap.get(rId) || `xl/worksheets/sheet${sIdx + 1}.xml`;
    const sheetBytes = findZipEntry(files, targetPath);
    if (!sheetBytes) continue;

    const sheetDoc = new DOMParser().parseFromString(decoder.decode(sheetBytes), 'application/xml');
    const rowEls = getElementsByLocalName(sheetDoc, 'row');
    const sparseRows: { rowIdx: number; cells: Map<number, string> }[] = [];
    let maxCol = 0;

    for (let i = 0; i < rowEls.length; i++) {
      const rowEl = rowEls[i];
      const rAttr = rowEl.getAttribute('r');
      const rowIdx = rAttr ? parseInt(rAttr, 10) - 1 : i;
      const cellMap = new Map<number, string>();
      let nextColFallback = 0;
      let hasAnyValue = false;

      for (let j = 0; j < rowEl.children.length; j++) {
        const cEl = rowEl.children[j];
        if (cEl.localName !== 'c') continue;

        const refAttr = cEl.getAttribute('r');
        const parsedRef = refAttr ? parseCellRef(refAttr) : null;
        const colIdx = parsedRef ? parsedRef.col : nextColFallback;
        nextColFallback = colIdx + 1;

        const cellType = cEl.getAttribute('t') ?? '';
        const styleIdx = parseInt(cEl.getAttribute('s') ?? '0', 10) || 0;
        let value = '';

        if (cellType === 'inlineStr') {
          const isEl = getFirstChildByLocalName(cEl, 'is');
          value = isEl ? extractTextRuns(isEl) : '';
        } else {
          const vEl = getFirstChildByLocalName(cEl, 'v');
          const rawV = vEl?.textContent ?? '';
          if (cellType === 's') {
            const ssIdx = parseInt(rawV, 10);
            value = !Number.isNaN(ssIdx) && ssIdx >= 0 && ssIdx < sharedStrings.length ? sharedStrings[ssIdx] : '';
          } else if (cellType === 'b') {
            value = rawV === '1' ? 'TRUE' : 'FALSE';
          } else if (cellType === 'str' || cellType === 'e') {
            value = rawV;
          } else if (rawV !== '') {
            value = formatNumericCell(rawV, styleIdx, styles, date1904);
          }
        }

        const trimmed = value.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ').trim();
        if (trimmed !== '') {
          cellMap.set(colIdx, trimmed);
          hasAnyValue = true;
          if (colIdx > maxCol) maxCol = colIdx;
        }
      }

      if (hasAnyValue) {
        sparseRows.push({ rowIdx, cells: cellMap });
      }
    }

    if (sparseRows.length === 0) continue;

    sparseRows.sort((a, b) => a.rowIdx - b.rowIdx);
    const colCount = maxCol + 1;
    const rows: string[][] = sparseRows.map((sr) => {
      const arr = new Array<string>(colCount).fill('');
      sr.cells.forEach((val, col) => {
        arr[col] = val;
      });
      return arr;
    });

    const headerInfo = detectHeaderRow(rows);
    sheets.push({
      name: sheetName,
      rows,
      totalRows: rows.length,
      columnCount: colCount,
      detectedHeaderRow: headerInfo.headerRow,
      hasHeader: headerInfo.hasHeader,
      delimiterLabel: 'Excel (.xlsx)',
    });
  }

  if (sheets.length === 0) {
    throw new FileParseError('No non-empty worksheets were found in this Excel workbook.');
  }

  return {
    fileName,
    fileType: 'XLSX',
    sheets,
  };
}

// ---------------------------------------------------------------------------
// HTML-table .xls export parser
// ---------------------------------------------------------------------------

function looksLikeHtmlTable(text: string): boolean {
  const sample = text.slice(0, 4096).toLowerCase();
  return sample.includes('<table') || (sample.includes('<html') && sample.includes('<tr'));
}

function parseHtmlTable(text: string, fileName: string): ParsedWorkbook {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  if (tables.length === 0) {
    throw new FileParseError('No table rows were found inside this HTML-based .xls file.');
  }

  const sheets: ParsedSheet[] = [];
  tables.forEach((table, tIdx) => {
    const rows: string[][] = [];
    let maxCol = 0;
    const trs = table.querySelectorAll('tr');
    trs.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );
      if (cells.some((c) => c !== '')) {
        if (cells.length > maxCol) maxCol = cells.length;
        rows.push(cells);
      }
    });
    if (rows.length > 0) {
      const normalized = rows.map((r) => {
        while (r.length < maxCol) r.push('');
        return r;
      });
      const headerInfo = detectHeaderRow(normalized);
      sheets.push({
        name: tables.length === 1 ? 'Table 1' : `Table ${tIdx + 1}`,
        rows: normalized,
        totalRows: normalized.length,
        columnCount: maxCol,
        detectedHeaderRow: headerInfo.headerRow,
        hasHeader: headerInfo.hasHeader,
        delimiterLabel: 'HTML Table (.xls)',
      });
    }
  });

  if (sheets.length === 0) {
    throw new FileParseError('The HTML table in this file is empty.');
  }

  return { fileName, fileType: 'HTML-XLS', sheets };
}

// ---------------------------------------------------------------------------
// Delimited text parser (CSV, TSV, semicolon, pipe, multi-space, plain lines)
// ---------------------------------------------------------------------------

function parseDelimitedText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }

  return rows;
}

function scoreDelimiter(lines: string[], delim: string): number {
  const counts = lines.map((line) => {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === delim && !inQuotes) count++;
    }
    return count;
  });

  const nonZero = counts.filter((c) => c > 0);
  if (nonZero.length < Math.min(2, lines.length)) return 0;
  const avg = nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
  const modeMap = new Map<number, number>();
  for (const c of nonZero) modeMap.set(c, (modeMap.get(c) ?? 0) + 1);
  let bestFreq = 0;
  modeMap.forEach((f) => {
    if (f > bestFreq) bestFreq = f;
  });
  const consistency = bestFreq / lines.length;
  return avg * consistency * (nonZero.length / lines.length);
}

function parseMultiSpaceRows(lines: string[]): string[][] {
  return lines
    .map((line) => line.trim().split(/\s{2,}/).map((s) => s.trim()))
    .filter((r) => r.some((c) => c !== ''));
}

function parsePlainTextLines(lines: string[]): string[][] {
  // Handle common warehouse plain-text lists like "BRG-6205 - A-02-S4 - Deep Groove Bearing"
  // or "SKU123: Bin B4 - Hex Bolt"
  const rows: string[][] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const dashParts = trimmed.split(/\s+[—–-]\s+/).map((p) => p.trim()).filter(Boolean);
    if (dashParts.length >= 2) {
      rows.push(dashParts);
      continue;
    }
    const colonParts = trimmed.split(/\s*:\s*/).map((p) => p.trim()).filter(Boolean);
    if (colonParts.length >= 2) {
      rows.push(colonParts);
      continue;
    }
    const wsParts = trimmed.split(/\s+/).filter(Boolean);
    if (wsParts.length >= 2) {
      rows.push([wsParts[0], wsParts[1], wsParts.slice(2).join(' ')].filter(Boolean));
    } else {
      rows.push([trimmed]);
    }
  }
  return rows;
}

function normalizeMatrix(rows: string[][]): { rows: string[][]; colCount: number } {
  let maxCol = 0;
  for (const r of rows) {
    if (r.length > maxCol) maxCol = r.length;
  }
  const normalized = rows.map((r) => {
    if (r.length === maxCol) return r;
    const copy = r.slice();
    while (copy.length < maxCol) copy.push('');
    return copy;
  });
  return { rows: normalized, colCount: maxCol };
}

export function parseTextContent(
  rawText: string,
  fileName: string,
  fileType: ParsedWorkbook['fileType'],
): ParsedWorkbook {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new FileParseError('The file or pasted text appears to be empty.');
  }

  if (looksLikeHtmlTable(cleaned)) {
    return parseHtmlTable(cleaned, fileName);
  }

  const lines = cleaned.split(/\r\n|\r|\n/).filter((l) => l.trim() !== '');
  const sampleLines = lines.slice(0, 25);

  const candidates: { delim: string; label: string }[] = [
    { delim: '\t', label: 'Tab (TSV)' },
    { delim: ',', label: 'Comma (CSV)' },
    { delim: ';', label: 'Semicolon (;)' },
    { delim: '|', label: 'Pipe (|)' },
  ];

  // Give TSV extension a gentle tie-breaker if tabs exist
  let bestDelim: { delim: string; label: string } | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    let score = scoreDelimiter(sampleLines, cand.delim);
    if (fileType === 'TSV' && cand.delim === '\t' && score > 0) score *= 1.15;
    if (fileType === 'CSV' && cand.delim === ',' && score > 0) score *= 1.1;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = cand;
    }
  }

  let rawRows: string[][];
  let delimiterLabel: string;

  if (bestDelim && bestScore >= 0.35) {
    rawRows = parseDelimitedText(cleaned, bestDelim.delim);
    delimiterLabel = bestDelim.label;
  } else {
    // Check multi-space fixed columns
    const msRows = parseMultiSpaceRows(sampleLines);
    const msMultiCol = msRows.filter((r) => r.length >= 2).length;
    if (msMultiCol >= Math.max(2, Math.floor(sampleLines.length * 0.5))) {
      rawRows = parseMultiSpaceRows(lines);
      delimiterLabel = 'Multi-space columns';
    } else {
      rawRows = parsePlainTextLines(lines);
      delimiterLabel = 'Plain text lines';
    }
  }

  const { rows, colCount } = normalizeMatrix(rawRows);
  if (rows.length === 0 || colCount === 0) {
    throw new FileParseError('No readable rows were found in this text file.');
  }

  const headerInfo = detectHeaderRow(rows);
  return {
    fileName,
    fileType,
    sheets: [
      {
        name: fileType === 'PASTE' ? 'Pasted Table' : 'Sheet 1',
        rows,
        totalRows: rows.length,
        columnCount: colCount,
        detectedHeaderRow: headerInfo.headerRow,
        hasHeader: headerInfo.hasHeader,
        delimiterLabel,
      },
    ],
  };
}

export async function parseInventoryFile(file: File): Promise<ParsedWorkbook> {
  const lowerName = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length === 0) {
    throw new FileParseError('This file is empty (0 bytes).');
  }

  // Legacy binary Excel (.xls OLE2)
  if (isLegacyBinaryXls(bytes)) {
    throw new FileParseError(
      'Legacy binary .xls files are not supported directly in offline browser memory. Open the file in Excel, Google Sheets, or LibreOffice and re-save it as .xlsx or .csv, then import it here.',
    );
  }

  // Real OOXML .xlsx (even if renamed)
  if (isZipArchive(bytes) || lowerName.endsWith('.xlsx')) {
    if (!isZipArchive(bytes)) {
      // Sometimes an .xlsx is actually a CSV or HTML table renamed
      const text = decodeTextWithBom(bytes);
      if (looksLikeHtmlTable(text)) return parseHtmlTable(text, file.name);
      return parseTextContent(text, file.name, 'CSV');
    }
    return parseXlsxWorkbook(bytes, file.name);
  }

  const text = decodeTextWithBom(bytes);

  if (lowerName.endsWith('.xls')) {
    if (looksLikeHtmlTable(text)) {
      return parseHtmlTable(text, file.name);
    }
    // Some exports save TSV/CSV with .xls extension
    if (text.includes('\t') || text.includes(',')) {
      return parseTextContent(text, file.name, 'TSV');
    }
    throw new FileParseError(
      'This .xls file cannot be parsed offline. Please re-save it as .xlsx or .csv in Excel or Google Sheets.',
    );
  }

  if (lowerName.endsWith('.tsv')) {
    return parseTextContent(text, file.name, 'TSV');
  }
  if (lowerName.endsWith('.txt')) {
    return parseTextContent(text, file.name, 'TXT');
  }
  return parseTextContent(text, file.name, 'CSV');
}

// ---------------------------------------------------------------------------
// Smart Header Row Detection (scans first 15 rows)
// ---------------------------------------------------------------------------

const HEADER_SYNONYMS: Record<Exclude<FieldRole, 'extra' | 'ignore'>, string[]> = {
  partNumber: [
    'part',
    'part number',
    'part no',
    'part #',
    'part#',
    'p/n',
    'pn',
    'sku',
    'item code',
    'item no',
    'item number',
    'item #',
    'item id',
    'stock code',
    'stock no',
    'material',
    'material no',
    'catalog',
    'cat no',
    'article',
    'code',
    'barcode',
    'upc',
    'ean',
    'id',
  ],
  location: [
    'location',
    'loc',
    'bin',
    'bin location',
    'bin no',
    'bin code',
    'rack',
    'shelf',
    'aisle',
    'bay',
    'zone',
    'slot',
    'position',
    'pos',
    'wh loc',
    'storage',
    'storage bin',
    'storage location',
    'address',
    'locator',
    'place',
  ],
  description: [
    'description',
    'desc',
    'item name',
    'part name',
    'product name',
    'product',
    'title',
    'name',
    'detail',
    'details',
    'specification',
    'spec',
    'item description',
    'material description',
  ],
  quantity: [
    'qty',
    'quantity',
    'on hand',
    'on-hand',
    'oh',
    'stock',
    'stock qty',
    'count',
    'available',
    'avail',
    'balance',
    'bal',
    'units',
    'ea',
    'in stock',
    'pcs',
  ],
  category: [
    'category',
    'cat',
    'group',
    'item group',
    'family',
    'type',
    'class',
    'department',
    'dept',
    'line',
    'brand',
    'manufacturer',
    'mfg',
    'supplier',
    'vendor',
    'section',
  ],
};

function normalizeHeaderText(h: string): string {
  return h
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9/# ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headerMatchesKeyword(header: string): boolean {
  const norm = normalizeHeaderText(header);
  if (!norm) return false;
  for (const role of Object.keys(HEADER_SYNONYMS) as (keyof typeof HEADER_SYNONYMS)[]) {
    for (const kw of HEADER_SYNONYMS[role]) {
      if (norm === kw || norm.startsWith(`${kw} `) || norm.endsWith(` ${kw}`) || norm.includes(` ${kw} `)) {
        return true;
      }
    }
  }
  return false;
}

function looksLikeDataCode(cell: string): boolean {
  const c = cell.trim();
  if (!c) return false;
  // Looks like a bin code (A-02-S4, R3-B12) or SKU with digits (BRG-6205, 10042)
  if (/^[A-Za-z]{1,4}[-/._]\d+/.test(c)) return true;
  if (/^\d{4,}$/.test(c)) return true;
  if (/^[A-Z0-9]{2,}[-/][A-Z0-9]{1,}[-/][A-Z0-9]{1,}$/i.test(c)) return true;
  return false;
}

export function detectHeaderRow(rows: string[][]): { headerRow: number; hasHeader: boolean } {
  if (rows.length === 0) return { headerRow: 0, hasHeader: false };
  if (rows.length === 1) {
    const kwHits = rows[0].filter(headerMatchesKeyword).length;
    return { headerRow: kwHits >= 1 ? 0 : -1, hasHeader: kwHits >= 1 };
  }

  const scanLimit = Math.min(15, rows.length);
  // Typical width across the sheet
  const widths = rows.slice(0, Math.min(30, rows.length)).map((r) => r.filter((c) => c !== '').length);
  const maxWidth = Math.max(...widths, 1);

  let bestIdx = 0;
  let bestScore = -999;

  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    const nonEmpty = row.filter((c) => c !== '');
    if (nonEmpty.length === 0) continue;

    // Report title row penalty (single cell spanning a wide table)
    if (nonEmpty.length === 1 && maxWidth >= 2) {
      continue;
    }

    const kwHits = nonEmpty.filter(headerMatchesKeyword).length;
    const uniqueRatio = new Set(nonEmpty.map((s) => s.toLowerCase())).size / nonEmpty.length;
    const numericCount = nonEmpty.filter((s) => /^\d+([.,]\d+)?$/.test(s)).length;
    const codeCount = nonEmpty.filter(looksLikeDataCode).length;
    const textCount = nonEmpty.length - numericCount - codeCount;
    const widthCoverage = nonEmpty.length / maxWidth;
    const shortHeaderLike = nonEmpty.filter((s) => s.length <= 28 && !/\d{4,}/.test(s)).length / nonEmpty.length;

    let score =
      kwHits * 5.0 +
      widthCoverage * 3.0 +
      uniqueRatio * 2.0 +
      (textCount / nonEmpty.length) * 2.5 +
      shortHeaderLike * 1.5 -
      numericCount * 2.0 -
      codeCount * 2.2 -
      i * 0.12;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  // Decide if the best candidate truly looks like a header row vs headerless data
  const bestRow = rows[bestIdx] ?? [];
  const bestNonEmpty = bestRow.filter((c) => c !== '');
  const bestKwHits = bestNonEmpty.filter(headerMatchesKeyword).length;
  const bestCodes = bestNonEmpty.filter(looksLikeDataCode).length;
  const bestNums = bestNonEmpty.filter((s) => /^\d+([.,]\d+)?$/.test(s)).length;

  const isHeaderless = bestKwHits === 0 && (bestCodes >= 1 || bestNums >= 1 || bestScore < 4.5);
  if (isHeaderless) {
    return { headerRow: -1, hasHeader: false };
  }

  return { headerRow: bestIdx, hasHeader: true };
}

// ---------------------------------------------------------------------------
// Auto Column Role Mapping (header synonyms + cell value heuristics)
// ---------------------------------------------------------------------------

function scoreHeaderForRole(header: string, role: keyof typeof HEADER_SYNONYMS): number {
  const norm = normalizeHeaderText(header);
  if (!norm) return 0;
  let best = 0;
  for (const kw of HEADER_SYNONYMS[role]) {
    if (norm === kw) {
      best = Math.max(best, 10);
    } else if (norm.startsWith(`${kw} `) || norm.endsWith(` ${kw}`) || norm.includes(` ${kw} `)) {
      best = Math.max(best, 7.5);
    } else if (norm.includes(kw) && kw.length >= 3) {
      best = Math.max(best, 5);
    }
  }
  return best;
}

function scoreValuesForRole(values: string[], role: keyof typeof HEADER_SYNONYMS): number {
  const nonEmpty = values.filter((v) => v.trim() !== '').slice(0, 40);
  if (nonEmpty.length === 0) return 0;
  const n = nonEmpty.length;

  if (role === 'location') {
    const locMatches = nonEmpty.filter((v) => {
      const s = v.trim();
      return (
        /\b(zone|aisle|rack|shelf|bin|bay|level|slot|wh)\b/i.test(s) ||
        /^[A-Z]{1,3}[-/._]\d{1,3}(?:[-/._][A-Z0-9]{1,4}){1,3}$/i.test(s) ||
        /^[A-Z]{1,2}\d{1,2}[-/][A-Z0-9]{1,4}$/i.test(s) ||
        /^[A-Z]{1}\d{2,3}$/i.test(s)
      );
    }).length;
    return (locMatches / n) * 9;
  }

  if (role === 'partNumber') {
    const skuMatches = nonEmpty.filter((v) => {
      const s = v.trim();
      return (
        s.length >= 3 &&
        s.length <= 24 &&
        !/\s{2,}/.test(s) &&
        !s.includes(' ') &&
        (/[A-Za-z].*\d|\d.*[A-Za-z]/.test(s) || /^\d{5,}$/.test(s))
      );
    }).length;
    const uniqueRatio = new Set(nonEmpty.map((s) => s.toLowerCase())).size / n;
    // Penalize if clearly bin-location format like A-02-S4 or Zone C Rack 4
    const locLike = nonEmpty.filter(
      (v) =>
        /\b(zone|aisle|rack|shelf|bin|bay)\b/i.test(v) ||
        /^[A-Z]{1,2}[-/]\d{1,2}[-/][A-Z0-9]{1,4}$/i.test(v),
    ).length;
    return Math.max(0, (skuMatches / n) * 6 + uniqueRatio * 2.5 - (locLike / n) * 4);
  }

  if (role === 'quantity') {
    const qtyMatches = nonEmpty.filter((v) => /^\d{1,6}([.,]\d{1,2})?(\s?(ea|pcs|pc|units?|box|set|roll|m|kg|lbs?))?$/i.test(v.trim())).length;
    const pureLongId = nonEmpty.filter((v) => /^\d{6,}$/.test(v.trim())).length;
    return Math.max(0, (qtyMatches / n) * 8.5 - (pureLongId / n) * 5);
  }

  if (role === 'description') {
    const avgLen = nonEmpty.reduce((a, b) => a + b.length, 0) / n;
    const withSpaces = nonEmpty.filter((v) => /\s/.test(v.trim())).length / n;
    const hasLocKeyword = nonEmpty.filter((v) => /\b(zone|aisle|rack|shelf|bin|bay)\s+\w+/i.test(v)).length / n;
    return Math.max(0, (avgLen >= 10 ? 3.5 : avgLen >= 6 ? 1.5 : 0) + withSpaces * 4 - hasLocKeyword * 4);
  }

  if (role === 'category') {
    const uniqueRatio = new Set(nonEmpty.map((s) => s.toLowerCase())).size / n;
    const wordy = nonEmpty.filter((v) => /^[A-Za-z][A-Za-z &/-]{1,22}$/.test(v.trim())).length / n;
    if (n >= 4 && uniqueRatio <= 0.65 && wordy >= 0.7) {
      return 4.5 + (1 - uniqueRatio) * 3;
    }
    return 0;
  }

  return 0;
}

export function autoMapColumns(sheet: ParsedSheet, headerRowIdx: number, hasHeader: boolean): ColumnMapping[] {
  const colCount = sheet.columnCount;
  const headerRow = hasHeader && headerRowIdx >= 0 ? sheet.rows[headerRowIdx] ?? [] : [];
  const dataStart = hasHeader && headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const sampleRows = sheet.rows.slice(dataStart, dataStart + 40);

  const headers: string[] = [];
  for (let c = 0; c < colCount; c++) {
    const h = (headerRow[c] ?? '').trim();
    headers.push(h || `Column ${c + 1}`);
  }

  const roles: (keyof typeof HEADER_SYNONYMS)[] = [
    'partNumber',
    'location',
    'description',
    'quantity',
    'category',
  ];

  // Build score matrix
  const candidates: { col: number; role: keyof typeof HEADER_SYNONYMS; score: number }[] = [];
  for (let c = 0; c < colCount; c++) {
    const colValues = sampleRows.map((r) => r[c] ?? '');
    if (colValues.every((v) => v === '') && (!hasHeader || !headerRow[c])) {
      continue;
    }
    for (const role of roles) {
      const hScore = hasHeader ? scoreHeaderForRole(headerRow[c] ?? '', role) : 0;
      const vScore = scoreValuesForRole(colValues, role);
      const total = hScore * 1.35 + vScore;
      if (total >= 3.2) {
        candidates.push({ col: c, role, score: total });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const assignedCols = new Map<number, FieldRole>();
  const usedRoles = new Set<FieldRole>();

  for (const cand of candidates) {
    if (assignedCols.has(cand.col) || usedRoles.has(cand.role)) continue;
    assignedCols.set(cand.col, cand.role);
    usedRoles.add(cand.role);
  }

  // Fallback for very simple 2- or 3-column headerless sheets
  if (!usedRoles.has('partNumber') && colCount >= 1) {
    for (let c = 0; c < colCount; c++) {
      if (!assignedCols.has(c)) {
        assignedCols.set(c, 'partNumber');
        usedRoles.add('partNumber');
        break;
      }
    }
  }
  if (!usedRoles.has('location') && colCount >= 2) {
    for (let c = 0; c < colCount; c++) {
      if (!assignedCols.has(c)) {
        assignedCols.set(c, 'location');
        usedRoles.add('location');
        break;
      }
    }
  }
  if (!usedRoles.has('description') && colCount >= 3) {
    for (let c = 0; c < colCount; c++) {
      if (!assignedCols.has(c)) {
        assignedCols.set(c, 'description');
        usedRoles.add('description');
        break;
      }
    }
  }

  const mappings: ColumnMapping[] = [];
  for (let c = 0; c < colCount; c++) {
    const colValues = sampleRows.map((r) => r[c] ?? '');
    const isEmptyCol = colValues.every((v) => v === '') && (!hasHeader || !headerRow[c]);
    mappings.push({
      colIndex: c,
      header: headers[c],
      role: assignedCols.get(c) ?? (isEmptyCol ? 'ignore' : 'extra'),
    });
  }
  return mappings;
}

// ---------------------------------------------------------------------------
// Build InventoryItem[] & Dataset summary from confirmed mapping
// ---------------------------------------------------------------------------

export function buildMappingSummary(mappings: ColumnMapping[]): DatasetMappingSummary {
  const summary: DatasetMappingSummary = { extraColumns: [] };
  for (const m of mappings) {
    if (m.role === 'partNumber') summary.partNumber = m.header;
    else if (m.role === 'location') summary.location = m.header;
    else if (m.role === 'description') summary.description = m.header;
    else if (m.role === 'quantity') summary.quantity = m.header;
    else if (m.role === 'category') summary.category = m.header;
    else if (m.role === 'extra') summary.extraColumns.push(m.header);
  }
  return summary;
}

export function buildItemsFromSheet(
  sheet: ParsedSheet,
  mappings: ColumnMapping[],
  datasetId: string,
  hasHeader: boolean,
  headerRowIdx: number,
): InventoryItem[] {
  const startRow = hasHeader && headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const now = Date.now();
  const items: InventoryItem[] = [];

  for (let r = startRow; r < sheet.rows.length; r++) {
    const row = sheet.rows[r];
    if (!row || row.every((c) => !c || c.trim() === '')) continue;

    let partNumber = '';
    let location = '';
    let description = '';
    let quantity = '';
    let category = '';
    const extra: Record<string, string> = {};

    for (const m of mappings) {
      if (m.role === 'ignore') continue;
      const val = (row[m.colIndex] ?? '').trim();
      if (!val) continue;

      if (m.role === 'partNumber') {
        partNumber = partNumber ? `${partNumber} ${val}` : val;
      } else if (m.role === 'location') {
        location = location ? `${location} ${val}` : val;
      } else if (m.role === 'description') {
        description = description ? `${description} — ${val}` : val;
      } else if (m.role === 'quantity') {
        quantity = val;
      } else if (m.role === 'category') {
        category = val;
      } else if (m.role === 'extra') {
        extra[m.header] = val;
      }
    }

    if (!partNumber && !location && !description) continue;

    const zone = location ? extractZone(location) : 'Unassigned';
    items.push({
      id: `${datasetId}-${r}-${Math.random().toString(36).slice(2, 7)}`,
      datasetId,
      partNumber: partNumber || '—',
      location: location || '—',
      zone,
      description: description || 'No description provided',
      quantity: quantity || undefined,
      category: category || undefined,
      extra,
      updatedAt: now,
    });
  }

  return items;
}
