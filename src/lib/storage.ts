import type { DatasetRecord, InventoryItem } from '../types/inventory';

const DB_NAME = 'binfinder-db';
const DB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const STORE_ITEMS = 'items';

const LS_DATASETS_KEY = 'binfinder-fallback-datasets';
const LS_ITEMS_KEY = 'binfinder-fallback-items';

let dbPromise: Promise<IDBDatabase> | null = null;
let useLocalStorageFallback = false;

function openDatabase(): Promise<IDBDatabase> {
  if (useLocalStorageFallback) {
    return Promise.reject(new Error('Using localStorage fallback'));
  }
  if (typeof indexedDB === 'undefined') {
    useLocalStorageFallback = true;
    return Promise.reject(new Error('IndexedDB not available'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_DATASETS)) {
          db.createObjectStore(STORE_DATASETS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_ITEMS)) {
          const itemStore = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
          itemStore.createIndex('datasetId', 'datasetId', { unique: false });
          itemStore.createIndex('zone', 'zone', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        useLocalStorageFallback = true;
        reject(request.error ?? new Error('Failed to open IndexedDB'));
      };
      request.onblocked = () => {
        useLocalStorageFallback = true;
        reject(new Error('IndexedDB blocked'));
      };
    } catch (err) {
      useLocalStorageFallback = true;
      reject(err);
    }
  });

  return dbPromise;
}

function readLS(): { datasets: DatasetRecord[]; items: InventoryItem[] } {
  try {
    const rawDs = localStorage.getItem(LS_DATASETS_KEY);
    const rawItems = localStorage.getItem(LS_ITEMS_KEY);
    return {
      datasets: rawDs ? (JSON.parse(rawDs) as DatasetRecord[]) : [],
      items: rawItems ? (JSON.parse(rawItems) as InventoryItem[]) : [],
    };
  } catch {
    return { datasets: [], items: [] };
  }
}

function writeLS(datasets: DatasetRecord[], items: InventoryItem[]): void {
  try {
    localStorage.setItem(LS_DATASETS_KEY, JSON.stringify(datasets));
    localStorage.setItem(LS_ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Quota exceeded in fallback mode; ignore silently after best effort
  }
}

export async function loadAllData(): Promise<{
  datasets: DatasetRecord[];
  items: InventoryItem[];
  storageEngine: 'indexeddb' | 'localstorage';
}> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_ITEMS], 'readonly');
      const dsReq = tx.objectStore(STORE_DATASETS).getAll();
      const itemReq = tx.objectStore(STORE_ITEMS).getAll();

      tx.oncomplete = () => {
        const datasets = (dsReq.result as DatasetRecord[]).sort(
          (a, b) => b.importedAt - a.importedAt,
        );
        const items = itemReq.result as InventoryItem[];
        resolve({ datasets, items, storageEngine: 'indexeddb' });
      };
      tx.onerror = () => reject(tx.error ?? new Error('Read transaction failed'));
    });
  } catch {
    const data = readLS();
    return {
      datasets: data.datasets.sort((a, b) => b.importedAt - a.importedAt),
      items: data.items,
      storageEngine: 'localstorage',
    };
  }
}

export async function saveDatasetBatch(
  dataset: DatasetRecord,
  items: InventoryItem[],
  replaceAll: boolean,
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_ITEMS], 'readwrite');
      const dsStore = tx.objectStore(STORE_DATASETS);
      const itemStore = tx.objectStore(STORE_ITEMS);

      if (replaceAll) {
        dsStore.clear();
        itemStore.clear();
      }
      dsStore.put(dataset);
      for (const item of items) {
        itemStore.put(item);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Write transaction failed'));
    });
  } catch {
    const current = readLS();
    if (replaceAll) {
      writeLS([dataset], items);
    } else {
      writeLS([dataset, ...current.datasets], [...items, ...current.items]);
    }
  }
}

export async function upsertItem(item: InventoryItem, manualDataset?: DatasetRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_ITEMS], 'readwrite');
      if (manualDataset) {
        tx.objectStore(STORE_DATASETS).put(manualDataset);
      }
      tx.objectStore(STORE_ITEMS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Item save failed'));
    });
  } catch {
    const current = readLS();
    const nextItems = current.items.filter((i) => i.id !== item.id);
    nextItems.unshift(item);
    let nextDs = current.datasets;
    if (manualDataset) {
      nextDs = current.datasets.filter((d) => d.id !== manualDataset.id);
      nextDs.unshift(manualDataset);
    }
    writeLS(nextDs, nextItems);
  }
}

export async function updateDatasetStats(dataset: DatasetRecord): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS], 'readwrite');
      tx.objectStore(STORE_DATASETS).put(dataset);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Dataset update failed'));
    });
  } catch {
    const current = readLS();
    const nextDs = current.datasets.map((d) => (d.id === dataset.id ? dataset : d));
    writeLS(nextDs, current.items);
  }
}

export async function deleteItemById(itemId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_ITEMS], 'readwrite');
      tx.objectStore(STORE_ITEMS).delete(itemId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Item delete failed'));
    });
  } catch {
    const current = readLS();
    writeLS(
      current.datasets,
      current.items.filter((i) => i.id !== itemId),
    );
  }
}

export async function deleteDatasetById(datasetId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_ITEMS], 'readwrite');
      tx.objectStore(STORE_DATASETS).delete(datasetId);
      const itemStore = tx.objectStore(STORE_ITEMS);
      const index = itemStore.index('datasetId');
      const cursorReq = index.openCursor(IDBKeyRange.only(datasetId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Dataset delete failed'));
    });
  } catch {
    const current = readLS();
    writeLS(
      current.datasets.filter((d) => d.id !== datasetId),
      current.items.filter((i) => i.datasetId !== datasetId),
    );
  }
}

export async function clearAllData(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DATASETS, STORE_ITEMS], 'readwrite');
      tx.objectStore(STORE_DATASETS).clear();
      tx.objectStore(STORE_ITEMS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Clear failed'));
    });
  } catch {
    try {
      localStorage.removeItem(LS_DATASETS_KEY);
      localStorage.removeItem(LS_ITEMS_KEY);
    } catch {
      // ignore
    }
  }
}

function escapeCsvCell(val: string): string {
  const s = val ?? '';
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportItemsToCSV(items: InventoryItem[], datasets: DatasetRecord[]): void {
  const dsMap = new Map<string, string>();
  datasets.forEach((d) => dsMap.set(d.id, d.sheetName ? `${d.fileName} (${d.sheetName})` : d.fileName));

  const extraKeySet = new Set<string>();
  for (const item of items) {
    Object.keys(item.extra).forEach((k) => extraKeySet.add(k));
  }
  const extraKeys = Array.from(extraKeySet);

  const headers = ['Part Number', 'Location', 'Zone', 'Description', 'Quantity', 'Category', 'Source File', ...extraKeys];
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const item of items) {
    const row = [
      item.partNumber,
      item.location,
      item.zone,
      item.description,
      item.quantity ?? '',
      item.category ?? '',
      dsMap.get(item.datasetId) ?? '',
      ...extraKeys.map((k) => item.extra[k] ?? ''),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  // Prepend UTF-8 BOM so Excel opens international characters properly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `binfinder-backup-${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
