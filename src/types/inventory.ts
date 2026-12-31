export type FieldRole =
  | 'partNumber'
  | 'location'
  | 'description'
  | 'quantity'
  | 'category'
  | 'extra'
  | 'ignore';

export interface ColumnMapping {
  colIndex: number;
  header: string;
  role: FieldRole;
}

export interface InventoryItem {
  id: string;
  datasetId: string;
  partNumber: string;
  location: string;
  zone: string;
  description: string;
  quantity?: string;
  category?: string;
  extra: Record<string, string>;
  updatedAt: number;
}

export interface DatasetMappingSummary {
  partNumber?: string;
  location?: string;
  description?: string;
  quantity?: string;
  category?: string;
  extraColumns: string[];
}

export interface DatasetRecord {
  id: string;
  fileName: string;
  sheetName?: string;
  fileType: string;
  delimiter?: string;
  itemCount: number;
  uniqueLocations: number;
  mappingSummary: DatasetMappingSummary;
  importedAt: number;
  isSample?: boolean;
  isBaseData?: boolean;
}

export interface ParsedSheet {
  name: string;
  rows: string[][];
  totalRows: number;
  columnCount: number;
  detectedHeaderRow: number; // 0-indexed row index, or -1 if headerless
  hasHeader: boolean;
  delimiterLabel?: string;
}

export interface ParsedWorkbook {
  fileName: string;
  fileType: 'XLSX' | 'CSV' | 'TSV' | 'TXT' | 'HTML-XLS' | 'PASTE';
  sheets: ParsedSheet[];
}

export type AppTab = 'find' | 'locations' | 'memory';
export type SearchScope = 'all' | 'partNumber' | 'location' | 'description';
export type SortOption = 'relevance' | 'partAsc' | 'locationAsc' | 'descAsc';
export type ImportMode = 'append' | 'replace';

export interface LocationSegment {
  label: string;
  value: string;
}

export interface ParsedLocation {
  zone: string;
  segments: LocationSegment[];
}

export interface ZoneSummary {
  zone: string;
  itemCount: number;
  uniqueBins: number;
  sampleBins: string[];
}

export interface SearchResult {
  item: InventoryItem;
  score: number;
}
