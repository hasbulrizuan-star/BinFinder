import type { ColumnMapping, DatasetRecord, InventoryItem } from '../types/inventory';
import {
  autoMapColumns,
  buildItemsFromSheet,
  buildMappingSummary,
  parseTextContent,
} from './fileParser';
import { countUniqueLocations } from './search';

export const OLD_BASE_DATASET_IDS = ['base-kanban-csv'] as const;
export const BASE_DATASET_ID = 'base-bin-location-default-csv';
export const BASE_DATA_FILE_NAME = 'Bin_Location_Default_37ca5a3e.csv';
export const BASE_DATA_DISMISSED_KEY = 'binfinder-default-bin-csv-dismissed';

export function getBaseDataUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}assets/aistudio/${BASE_DATA_FILE_NAME}`;
}

export function isBaseDataDismissed(): boolean {
  try {
    return localStorage.getItem(BASE_DATA_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setBaseDataDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      localStorage.setItem(BASE_DATA_DISMISSED_KEY, 'true');
    } else {
      localStorage.removeItem(BASE_DATA_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export async function loadDefaultBinDataset(): Promise<{
  dataset: DatasetRecord;
  items: InventoryItem[];
}> {
  const response = await fetch(getBaseDataUrl());
  if (!response.ok) {
    throw new Error(`Failed to load default bin location CSV (${response.status})`);
  }

  const csvText = await response.text();
  const workbook = parseTextContent(csvText, BASE_DATA_FILE_NAME, 'CSV');
  const sheet = workbook.sheets[0];
  if (!sheet) {
    throw new Error('Default bin location CSV contained no readable sheets');
  }

  const headerRowIdx = sheet.detectedHeaderRow >= 0 ? sheet.detectedHeaderRow : 0;
  const headerRow = sheet.rows[headerRowIdx] ?? [];

  // Deterministic mapping for Material, Material description, Bin (with fallback)
  let mappings: ColumnMapping[];
  const normHeaders = headerRow.map((h) => h.trim().toLowerCase());
  const matIdx = normHeaders.findIndex((h) => h === 'material' || h === 'part number' || h === 'sku');
  const descIdx = normHeaders.findIndex((h) => h === 'material description' || h === 'description');
  const locIdx = normHeaders.findIndex((h) => h === 'bin' || h === 'location');

  if (matIdx >= 0 && descIdx >= 0 && locIdx >= 0) {
    mappings = headerRow.map((header, colIndex) => {
      if (colIndex === matIdx) return { colIndex, header, role: 'partNumber' };
      if (colIndex === descIdx) return { colIndex, header, role: 'description' };
      if (colIndex === locIdx) return { colIndex, header, role: 'location' };
      return { colIndex, header, role: 'extra' };
    });
  } else {
    mappings = autoMapColumns(sheet, headerRowIdx, sheet.hasHeader);
  }

  const items = buildItemsFromSheet(
    sheet,
    mappings,
    BASE_DATASET_ID,
    true,
    headerRowIdx,
  );

  const dataset: DatasetRecord = {
    id: BASE_DATASET_ID,
    fileName: BASE_DATA_FILE_NAME,
    fileType: 'CSV',
    delimiter: sheet.delimiterLabel ?? 'Comma (CSV)',
    itemCount: items.length,
    uniqueLocations: countUniqueLocations(items),
    mappingSummary: buildMappingSummary(mappings),
    importedAt: Date.now(),
    isBaseData: true,
  };

  return { dataset, items };
}
