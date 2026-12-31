import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  MapPin,
  HardDrive,
  Upload,
  ClipboardPaste,
  Sun,
  Moon,
  X,
  Copy,
  RotateCcw,
  WifiOff,
  AlertCircle,
  Plus,
} from 'lucide-react';
import type {
  AppTab,
  ColumnMapping,
  DatasetRecord,
  ImportMode,
  InventoryItem,
  ParsedWorkbook,
  SearchScope,
  SortOption,
} from './types/inventory';
import {
  buildItemsFromSheet,
  buildMappingSummary,
  FileParseError,
  parseInventoryFile,
} from './lib/fileParser';
import { extractZone } from './lib/locationParser';
import {
  clearAllData,
  deleteDatasetById,
  deleteItemById,
  exportItemsToCSV,
  loadAllData,
  saveDatasetBatch,
  updateDatasetStats,
  upsertItem,
} from './lib/storage';
import {
  computeZoneSummaries,
  countUniqueLocations,
  searchAndFilterItems,
} from './lib/search';
import { buildSampleDataset } from './lib/sampleData';
import {
  BASE_DATASET_ID,
  OLD_BASE_DATASET_IDS,
  isBaseDataDismissed,
  loadDefaultBinDataset,
  setBaseDataDismissed,
} from './lib/baseData';
import { useTheme } from './hooks/useTheme';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { HighlightText } from './components/HighlightText';
import { EmptyState } from './components/EmptyState';
import { ReviewTableModal } from './components/ReviewTableModal';
import { PasteTableModal } from './components/PasteTableModal';
import { ItemDetailView } from './components/ItemDetailView';
import { ItemFormModal } from './components/ItemFormModal';
import { LocationsTab } from './components/LocationsTab';
import { MemoryFilesTab } from './components/MemoryFilesTab';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Toast, type ToastMessage } from './components/Toast';

const MANUAL_DATASET_ID = 'manual-entries';
const PAGE_SIZE = 80;

const SCOPE_OPTIONS: { id: SearchScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'partNumber', label: 'Part #' },
  { id: 'location', label: 'Location' },
  { id: 'description', label: 'Description' },
];

const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: 'relevance', label: 'Best Match' },
  { id: 'partAsc', label: 'Part # A–Z' },
  { id: 'locationAsc', label: 'Location A–Z' },
  { id: 'descAsc', label: 'Description A–Z' },
];

function BinFinderLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      <svg
        viewBox="0 0 40 40"
        className={compact ? 'w-6 h-6 shrink-0' : 'w-7 h-7 shrink-0'}
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="9" fill="#0F172A" />
        <rect x="7" y="7" width="26" height="26" rx="4" fill="none" stroke="#475569" strokeWidth="2.2" />
        <line x1="7" y1="16" x2="33" y2="16" stroke="#475569" strokeWidth="2" />
        <line x1="7" y1="24" x2="33" y2="24" stroke="#475569" strokeWidth="2" />
        <line x1="20" y1="7" x2="20" y2="33" stroke="#475569" strokeWidth="2" />
        <rect x="21.5" y="17.5" width="10" height="5" rx="1.2" fill="#F59E0B" />
      </svg>
      <span className="font-display font-bold tracking-tight text-slate-900 dark:text-white text-lg leading-none">
        BinFinder
      </span>
    </span>
  );
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const isOnline = useOnlineStatus();

  const [isLoaded, setIsLoaded] = useState(false);
  const [storageEngine, setStorageEngine] = useState<'indexeddb' | 'localstorage'>('indexeddb');
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('find');
  const [searchQuery, setSearchQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [datasetFilter, setDatasetFilter] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>('relevance');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  // Import & modals
  const [pendingWorkbook, setPendingWorkbook] = useState<ParsedWorkbook | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [parseErrorModal, setParseErrorModal] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isLoadingBaseData, setIsLoadingBaseData] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Confirmations
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Load persisted data on startup, removing any discarded legacy default CSV
  // and seeding the new default Bin Location CSV when appropriate
  useEffect(() => {
    let active = true;
    loadAllData()
      .then(async (res) => {
        if (!active) return;
        setStorageEngine(res.storageEngine);

        // Discard previous built-in CSV from existing browser storage if present
        const legacyIds = new Set<string>(OLD_BASE_DATASET_IDS);
        const foundLegacy = res.datasets.filter((d) => legacyIds.has(d.id));
        let currentDatasets = res.datasets;
        let currentItems = res.items;

        if (foundLegacy.length > 0) {
          for (const legacyDs of foundLegacy) {
            await deleteDatasetById(legacyDs.id);
          }
          if (!active) return;
          currentDatasets = currentDatasets.filter((d) => !legacyIds.has(d.id));
          currentItems = currentItems.filter((i) => !legacyIds.has(i.datasetId));
        }

        if (currentDatasets.length === 0 && currentItems.length === 0 && !isBaseDataDismissed()) {
          try {
            const { dataset, items: baseItems } = await loadDefaultBinDataset();
            if (!active) return;
            await saveDatasetBatch(dataset, baseItems, false);
            if (!active) return;
            setDatasets([dataset]);
            setItems(baseItems);
          } catch {
            if (!active) return;
            setDatasets([]);
            setItems([]);
          }
        } else {
          setDatasets(currentDatasets);
          setItems(currentItems);
        }
        setIsLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keyboard shortcuts: / or Ctrl/Cmd+K to focus search, Escape to close modals/sheets
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('find');
        setTimeout(() => searchInputRef.current?.focus(), 20);
        return;
      }

      if (e.key === 'Escape') {
        if (confirmState) {
          setConfirmState(null);
        } else if (parseErrorModal) {
          setParseErrorModal(null);
        } else if (itemFormOpen) {
          setItemFormOpen(false);
          setEditingItem(null);
        } else if (pendingWorkbook) {
          setPendingWorkbook(null);
        } else if (pasteModalOpen) {
          setPasteModalOpen(false);
        } else if (mobileDetailOpen) {
          setMobileDetailOpen(false);
        } else if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
        }
        return;
      }

      if (
        e.key === '/' &&
        !confirmState &&
        !parseErrorModal &&
        !itemFormOpen &&
        !pendingWorkbook &&
        !pasteModalOpen
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          setActiveTab('find');
          setTimeout(() => searchInputRef.current?.focus(), 20);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmState, parseErrorModal, itemFormOpen, pendingWorkbook, pasteModalOpen, mobileDetailOpen]);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, scope, zoneFilter, datasetFilter, sortBy]);

  // Derived analytics & search
  const datasetMap = useMemo(() => {
    const map = new Map<string, DatasetRecord>();
    datasets.forEach((d) => map.set(d.id, d));
    return map;
  }, [datasets]);

  const zoneSummaries = useMemo(() => computeZoneSummaries(items), [items]);
  const uniqueLocations = useMemo(() => countUniqueLocations(items), [items]);

  const searchResults = useMemo(
    () =>
      searchAndFilterItems(items, {
        query: searchQuery,
        scope,
        zoneFilter,
        datasetFilter,
        sortBy,
      }),
    [items, searchQuery, scope, zoneFilter, datasetFilter, sortBy],
  );

  const visibleResults = useMemo(
    () => searchResults.slice(0, visibleCount),
    [searchResults, visibleCount],
  );

  const selectedItem = useMemo(() => {
    if (!selectedItemId) {
      // On desktop, auto-preview first matching item if user hasn't picked one
      return null;
    }
    return items.find((i) => i.id === selectedItemId) ?? null;
  }, [items, selectedItemId]);

  const desktopActiveItem = useMemo(() => {
    if (selectedItem) return selectedItem;
    return searchResults[0]?.item ?? null;
  }, [selectedItem, searchResults]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    scope !== 'all' ||
    zoneFilter !== null ||
    datasetFilter !== null ||
    sortBy !== 'relevance';

  const handleResetFilters = () => {
    setSearchQuery('');
    setScope('all');
    setZoneFilter(null);
    setDatasetFilter(null);
    setSortBy('relevance');
  };

  // File parsing trigger
  const processFile = useCallback(async (file: File) => {
    setIsParsing(true);
    setParseErrorModal(null);
    try {
      const workbook = await parseInventoryFile(file);
      setPendingWorkbook(workbook);
    } catch (err) {
      const msg =
        err instanceof FileParseError
          ? err.message
          : 'Could not read this file. Please check that it is a valid .xlsx, .csv, .tsv, or .txt file.';
      setParseErrorModal(msg);
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    e.target.value = '';
  };

  const triggerFilePicker = () => {
    fileInputRef.current?.click();
  };

  // Desktop drag-and-drop
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const handleDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };
    const handleDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const handleDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };
    const handleDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) void processFile(file);
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [processFile]);

  // Confirm table import from ReviewTableModal
  const handleConfirmImport = async (payload: {
    sheetIndex: number;
    hasHeader: boolean;
    headerRowIdx: number;
    mappings: ColumnMapping[];
    mode: ImportMode;
  }) => {
    if (!pendingWorkbook) return;
    const sheet = pendingWorkbook.sheets[payload.sheetIndex];
    if (!sheet) return;

    const datasetId = `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItems = buildItemsFromSheet(
      sheet,
      payload.mappings,
      datasetId,
      payload.hasHeader,
      payload.headerRowIdx,
    );

    const uniqueBins = new Set(
      newItems.filter((i) => i.location && i.location !== '—').map((i) => i.location.toUpperCase()),
    ).size;

    const dataset: DatasetRecord = {
      id: datasetId,
      fileName: pendingWorkbook.fileName,
      sheetName: pendingWorkbook.sheets.length > 1 ? sheet.name : undefined,
      fileType: pendingWorkbook.fileType,
      delimiter: sheet.delimiterLabel,
      itemCount: newItems.length,
      uniqueLocations: uniqueBins,
      mappingSummary: buildMappingSummary(payload.mappings),
      importedAt: Date.now(),
    };

    const replaceAll = payload.mode === 'replace';
    await saveDatasetBatch(dataset, newItems, replaceAll);

    if (replaceAll) {
      setBaseDataDismissed(true);
      setDatasets([dataset]);
      setItems(newItems);
      setZoneFilter(null);
      setDatasetFilter(null);
      setSelectedItemId(newItems[0]?.id ?? null);
    } else {
      setDatasets((prev) => [dataset, ...prev]);
      setItems((prev) => [...newItems, ...prev]);
      setSelectedItemId(newItems[0]?.id ?? selectedItemId);
    }

    setPendingWorkbook(null);
    setActiveTab('find');
    showToast(`Saved ${newItems.length.toLocaleString()} items offline`);
  };

  // Explicit sample preview loader
  const handleLoadSample = async () => {
    const { dataset, items: sampleItems } = buildSampleDataset();
    await saveDatasetBatch(dataset, sampleItems, false);
    setDatasets((prev) => [dataset, ...prev.filter((d) => d.id !== dataset.id)]);
    setItems((prev) => [...sampleItems, ...prev.filter((i) => i.datasetId !== dataset.id)]);
    setSelectedItemId(sampleItems[0]?.id ?? null);
    setActiveTab('find');
    showToast(`Loaded ${sampleItems.length} sample warehouse items`);
  };

  // Explicit restore of bundled default Bin Location CSV
  const handleRestoreBaseData = useCallback(async () => {
    setIsLoadingBaseData(true);
    try {
      setBaseDataDismissed(false);
      const { dataset, items: baseItems } = await loadDefaultBinDataset();
      await deleteDatasetById(BASE_DATASET_ID);
      await saveDatasetBatch(dataset, baseItems, false);
      setDatasets((prev) => [dataset, ...prev.filter((d) => d.id !== BASE_DATASET_ID)]);
      setItems((prev) => [...baseItems, ...prev.filter((i) => i.datasetId !== BASE_DATASET_ID)]);
      setSelectedItemId(baseItems[0]?.id ?? null);
      setDatasetFilter(null);
      setZoneFilter(null);
      setActiveTab('find');
      showToast(`Loaded ${baseItems.length.toLocaleString()} items from default bin list`);
    } catch {
      showToast('Could not load default bin location CSV', 'error');
    } finally {
      setIsLoadingBaseData(false);
    }
  }, [showToast]);

  // Copy & Share helpers
  const handleCopy = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(label);
    } catch {
      showToast('Could not copy to clipboard', 'error');
    }
  };

  const handleShareItem = async (item: InventoryItem) => {
    const text = `${item.partNumber} → ${item.location}\n${item.description}${item.quantity ? `\nQty: ${item.quantity}` : ''}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${item.partNumber} (${item.location})`, text });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    await handleCopy(text, 'Location details copied to share');
  };

  // Manual Add / Edit Item
  const handleSaveItem = async (data: {
    id?: string;
    partNumber: string;
    location: string;
    description: string;
    quantity?: string;
    category?: string;
    extra: Record<string, string>;
  }) => {
    const now = Date.now();
    const zone = data.location !== '—' ? extractZone(data.location) : 'Unassigned';

    if (data.id && editingItem) {
      const updated: InventoryItem = {
        ...editingItem,
        partNumber: data.partNumber,
        location: data.location,
        zone,
        description: data.description,
        quantity: data.quantity,
        category: data.category,
        extra: data.extra,
        updatedAt: now,
      };
      await upsertItem(updated);
      const nextItems = items.map((i) => (i.id === updated.id ? updated : i));
      setItems(nextItems);

      // Update dataset unique bin count
      const ds = datasetMap.get(updated.datasetId);
      if (ds) {
        const dsItems = nextItems.filter((i) => i.datasetId === ds.id);
        const updatedDs: DatasetRecord = {
          ...ds,
          itemCount: dsItems.length,
          uniqueLocations: countUniqueLocations(dsItems),
        };
        await updateDatasetStats(updatedDs);
        setDatasets((prev) => prev.map((d) => (d.id === ds.id ? updatedDs : d)));
      }

      setItemFormOpen(false);
      setEditingItem(null);
      showToast('Item updated');
      return;
    }

    // New manual item
    const newItem: InventoryItem = {
      id: `manual-${now}-${Math.random().toString(36).slice(2, 6)}`,
      datasetId: MANUAL_DATASET_ID,
      partNumber: data.partNumber,
      location: data.location,
      zone,
      description: data.description,
      quantity: data.quantity,
      category: data.category,
      extra: data.extra,
      updatedAt: now,
    };

    const existingManual = datasetMap.get(MANUAL_DATASET_ID);
    const manualItems = [newItem, ...items.filter((i) => i.datasetId === MANUAL_DATASET_ID)];
    const manualDs: DatasetRecord = existingManual
      ? {
          ...existingManual,
          itemCount: manualItems.length,
          uniqueLocations: countUniqueLocations(manualItems),
          importedAt: now,
        }
      : {
          id: MANUAL_DATASET_ID,
          fileName: 'Manual Entries',
          fileType: 'MANUAL',
          itemCount: 1,
          uniqueLocations: newItem.location !== '—' ? 1 : 0,
          mappingSummary: {
            partNumber: 'Part Number',
            location: 'Location',
            description: 'Description',
            extraColumns: [],
          },
          importedAt: now,
        };

    await upsertItem(newItem, manualDs);
    setItems((prev) => [newItem, ...prev]);
    setDatasets((prev) => [manualDs, ...prev.filter((d) => d.id !== MANUAL_DATASET_ID)]);
    setSelectedItemId(newItem.id);
    setItemFormOpen(false);
    setEditingItem(null);
    showToast('Item added to memory');
  };

  // Delete single item confirmation
  const handleRequestDeleteItem = (item: InventoryItem) => {
    setConfirmState({
      title: 'Delete this item?',
      message: `Remove ${item.partNumber} (${item.location}) from offline memory. This cannot be undone.`,
      confirmLabel: 'Delete Item',
      onConfirm: async () => {
        await deleteItemById(item.id);
        const nextItems = items.filter((i) => i.id !== item.id);
        setItems(nextItems);

        const ds = datasetMap.get(item.datasetId);
        if (ds) {
          const remaining = nextItems.filter((i) => i.datasetId === ds.id);
          if (remaining.length === 0) {
            await deleteDatasetById(ds.id);
            setDatasets((prev) => prev.filter((d) => d.id !== ds.id));
            if (datasetFilter === ds.id) setDatasetFilter(null);
          } else {
            const updatedDs: DatasetRecord = {
              ...ds,
              itemCount: remaining.length,
              uniqueLocations: countUniqueLocations(remaining),
            };
            await updateDatasetStats(updatedDs);
            setDatasets((prev) => prev.map((d) => (d.id === ds.id ? updatedDs : d)));
          }
        }

        if (selectedItemId === item.id) {
          setSelectedItemId(null);
          setMobileDetailOpen(false);
        }
        setConfirmState(null);
        showToast('Item deleted');
      },
    });
  };

  // Delete dataset confirmation
  const handleRequestDeleteDataset = (ds: DatasetRecord) => {
    const isBase = Boolean(ds.isBaseData) || ds.id === BASE_DATASET_ID;
    setConfirmState({
      title: isBase ? 'Discard default bin data?' : 'Delete imported file?',
      message: isBase
        ? `Remove "${ds.fileName}" (${ds.itemCount.toLocaleString()} items) from offline memory. You can restore it anytime from Memory & Files or load a new file.`
        : `Remove "${ds.fileName}" and its ${ds.itemCount.toLocaleString()} items from device memory.`,
      confirmLabel: isBase ? 'Discard Default Data' : 'Delete File',
      onConfirm: async () => {
        await deleteDatasetById(ds.id);
        if (isBase) setBaseDataDismissed(true);
        setDatasets((prev) => prev.filter((d) => d.id !== ds.id));
        setItems((prev) => prev.filter((i) => i.datasetId !== ds.id));
        if (datasetFilter === ds.id) setDatasetFilter(null);
        setSelectedItemId(null);
        setMobileDetailOpen(false);
        setConfirmState(null);
        showToast(isBase ? 'Default bin data discarded' : `Deleted ${ds.fileName}`);
      },
    });
  };

  // Clear all memory confirmation
  const handleRequestClearAll = () => {
    setConfirmState({
      title: 'Clear all offline memory?',
      message: `This permanently deletes all ${items.length.toLocaleString()} items across ${datasets.length} loaded files from this browser.`,
      confirmLabel: 'Clear Everything',
      onConfirm: async () => {
        await clearAllData();
        setBaseDataDismissed(true);
        setDatasets([]);
        setItems([]);
        setSelectedItemId(null);
        setMobileDetailOpen(false);
        handleResetFilters();
        setConfirmState(null);
        showToast('Offline memory cleared');
      },
    });
  };

  const handleSelectZoneFromTab = (zone: string) => {
    setZoneFilter(zone);
    setActiveTab('find');
  };

  const handleFilterByDataset = (datasetId: string) => {
    if (datasetFilter === datasetId) {
      setDatasetFilter(null);
      showToast('Showing all files', 'info');
    } else {
      setDatasetFilter(datasetId);
      setActiveTab('find');
    }
  };

  const handleOpenItem = (item: InventoryItem) => {
    setSelectedItemId(item.id);
    // Open slide-up sheet only below desktop lg breakpoint
    if (window.innerWidth < 1024) {
      setMobileDetailOpen(true);
    }
  };

  const handleExportBackup = () => {
    if (items.length === 0) return;
    exportItemsToCSV(items, datasets);
    showToast('CSV backup downloaded');
  };

  const navItems: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'find', label: 'Find', icon: Search },
    { id: 'locations', label: 'Locations', icon: MapPin },
    { id: 'memory', label: 'Memory & Files', icon: HardDrive },
  ];

  const activeDatasetName = datasetFilter ? datasetMap.get(datasetFilter)?.fileName : null;
  const hasBaseDataset = datasets.some((d) => d.isBaseData || d.id === BASE_DATASET_ID);

  return (
    <div className="h-[100dvh] flex flex-col lg:flex-row bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100 overflow-hidden">
      {/* Hidden file picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.csv,.tsv,.txt,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values,text/plain"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1626] p-4">
        <div className="px-2 pt-1 pb-5 border-b border-slate-100 dark:border-slate-800/80">
          <BinFinderLogo />
        </div>

        <nav className="mt-4 space-y-1" aria-label="Primary navigation">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`w-full min-h-[46px] flex items-center gap-3 px-3 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F172A] dark:bg-amber-400 text-white dark:text-slate-950'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span className="truncate">{nav.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick import actions */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          <button
            type="button"
            onClick={triggerFilePicker}
            className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Import File</span>
          </button>
          <button
            type="button"
            onClick={() => setPasteModalOpen(true)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>Paste Table</span>
          </button>
        </div>

        {/* Bottom utilities */}
        <div className="mt-auto pt-4 space-y-2.5 border-t border-slate-100 dark:border-slate-800/80">
          {items.length > 0 && (
            <div className="px-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {items.length.toLocaleString()} items · {uniqueLocations.toLocaleString()} bins
            </div>
          )}

          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full min-h-[44px] flex items-center justify-between px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-amber-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-600" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Compact Mobile/Tablet Header (48px) */}
        <header className="lg:hidden shrink-0 h-12 px-3 sm:px-5 bg-white/95 dark:bg-[#0E1626]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 z-30">
          <BinFinderLogo compact />

          <div className="flex items-center gap-1 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={triggerFilePicker}
              aria-label="Import file"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
            >
              <Upload className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Real Offline Banner (only shown when actually offline) */}
        {!isOnline && (
          <div className="shrink-0 bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-semibold flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline Mode — searching local browser memory</span>
          </div>
        )}

        {/* Loading bootstrap */}
        {!isLoaded ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Loading offline memory…
          </div>
        ) : activeTab === 'locations' ? (
          <LocationsTab
            zones={zoneSummaries}
            activeZone={zoneFilter}
            totalBins={uniqueLocations}
            totalItems={items.length}
            onSelectZone={handleSelectZoneFromTab}
            onImportClick={triggerFilePicker}
          />
        ) : activeTab === 'memory' ? (
          <MemoryFilesTab
            datasets={datasets}
            totalItems={items.length}
            uniqueLocations={uniqueLocations}
            storageEngine={storageEngine}
            activeDatasetFilter={datasetFilter}
            hasBaseDataset={hasBaseDataset}
            isLoadingBaseData={isLoadingBaseData}
            onImportClick={triggerFilePicker}
            onPasteClick={() => setPasteModalOpen(true)}
            onAddItemClick={() => {
              setEditingItem(null);
              setItemFormOpen(true);
            }}
            onExportCSV={handleExportBackup}
            onFilterByDataset={handleFilterByDataset}
            onRestoreBaseData={handleRestoreBaseData}
            onRequestDeleteDataset={handleRequestDeleteDataset}
            onRequestClearAll={handleRequestClearAll}
          />
        ) : items.length === 0 ? (
          <div className="flex-1 overflow-y-auto flex pb-20 lg:pb-0">
            <EmptyState
              onImportClick={triggerFilePicker}
              onPasteClick={() => setPasteModalOpen(true)}
              onLoadSample={handleLoadSample}
              onRestoreBaseData={handleRestoreBaseData}
              isLoadingBaseData={isLoadingBaseData}
              isDragging={isDraggingFile}
            />
          </div>
        ) : (
          /* Find View: Split List-Detail on Desktop, Single Column + Sheet on Mobile */
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Search & Results Column */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Search & Filter Controls */}
              <div className="shrink-0 bg-white dark:bg-[#131C2E] border-b border-slate-200 dark:border-slate-800 px-3.5 sm:px-5 pt-3.5 pb-3 space-y-2.5">
                {/* Search input */}
                <div className="relative flex items-center">
                  <Search className="w-5 h-5 text-slate-400 absolute left-3.5 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search part #, location, zone, or description…"
                    aria-label="Search inventory"
                    className="w-full min-h-[50px] pl-11 pr-20 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 text-base text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#0B1120] focus:border-amber-500 focus:outline-none transition-colors"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="absolute right-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    >
                      <X className="w-4.5 h-4.5" />
                    </button>
                  ) : (
                    <kbd className="hidden sm:inline-flex absolute right-3 items-center px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400 pointer-events-none">
                      /
                    </kbd>
                  )}
                </div>

                {/* Scope Filter Chips + Sort + Reset */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] overflow-x-auto no-scrollbar max-w-full">
                    {SCOPE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScope(opt.id)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          scope === opt.id
                            ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-amber-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <select
                      aria-label="Sort results"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="min-h-[40px] px-3 inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Zone/Aisle Filter Rail */}
                {zoneSummaries.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5">
                    <button
                      type="button"
                      onClick={() => setZoneFilter(null)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                        zoneFilter === null
                          ? 'bg-[#0F172A] dark:bg-amber-400 text-white dark:text-slate-950 border-[#0F172A] dark:border-amber-400'
                          : 'bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                      }`}
                    >
                      All Zones
                    </button>
                    {zoneSummaries.map((z) => (
                      <button
                        key={z.zone}
                        type="button"
                        onClick={() => setZoneFilter(zoneFilter === z.zone ? null : z.zone)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                          zoneFilter === z.zone
                            ? 'bg-amber-400 text-slate-950 border-amber-400'
                            : 'bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400/60'
                        }`}
                      >
                        {z.zone}
                        <span className="ml-1.5 opacity-65 font-mono text-[11px]">{z.itemCount}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Result count & active dataset indicator */}
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="tabular-nums">
                    Showing <strong className="text-slate-800 dark:text-slate-200">{searchResults.length.toLocaleString()}</strong>
                    {searchResults.length !== items.length && ` of ${items.length.toLocaleString()}`}
                    {' '}{searchResults.length === 1 ? 'item' : 'items'}
                    {activeDatasetName && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-sky-700 dark:text-sky-400 font-medium">
                          File: {activeDatasetName}
                        </span>
                      </>
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(null);
                      setItemFormOpen(true);
                    }}
                    className="hidden sm:inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>

              {/* Results List */}
              <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 pb-24 lg:pb-6 space-y-2.5">
                {searchResults.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-[#131C2E] border border-slate-200 dark:border-slate-800 p-8 text-center my-6">
                    <p className="text-base font-bold text-slate-900 dark:text-white">
                      No matching items found
                    </p>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                      Try fewer words, switch scope to All, or reset active zone filters.
                    </p>
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="mt-4 min-h-[46px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors"
                    >
                      Reset Search &amp; Filters
                    </button>
                  </div>
                ) : (
                  <>
                    {visibleResults.map(({ item }) => {
                      const isSelected = desktopActiveItem?.id === item.id;
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleOpenItem(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenItem(item);
                            }
                          }}
                          className={`group rounded-2xl bg-white dark:bg-[#131C2E] border p-3.5 sm:p-4 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            isSelected
                              ? 'lg:border-amber-500 lg:dark:border-amber-400 lg:ring-1 lg:ring-amber-500/40 border-slate-200 dark:border-slate-800'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            {/* Top row: Location badge + Part # */}
                            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1.5">
                              <span className="inline-flex items-center font-mono text-sm sm:text-base font-bold px-2.5 py-1 rounded-md bg-amber-400 text-slate-950 tracking-tight leading-none shrink-0">
                                <HighlightText
                                  text={item.location}
                                  query={searchQuery}
                                  highlightClassName="bg-slate-950 text-amber-300 rounded-[2px] px-0.5"
                                />
                              </span>
                              <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                                <HighlightText text={item.partNumber} query={searchQuery} />
                              </span>
                            </div>

                            {/* Description */}
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-snug line-clamp-2">
                              <HighlightText text={item.description} query={searchQuery} />
                            </p>

                            {/* Quiet unboxed metadata line */}
                            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                              <span>
                                <HighlightText text={item.zone} query={searchQuery} />
                              </span>
                              {item.category && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    <HighlightText text={item.category} query={searchQuery} />
                                  </span>
                                </>
                              )}
                              {item.quantity && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                                    Qty {item.quantity}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* One-tap Copy Location */}
                          <button
                            type="button"
                            aria-label={`Copy location ${item.location}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopy(item.location, `Copied ${item.location}`);
                            }}
                            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-amber-400 hover:border-amber-400 hover:text-slate-950 transition-colors shrink-0 self-center"
                          >
                            <Copy className="w-4.5 h-4.5" />
                          </button>
                        </div>
                      );
                    })}

                    {searchResults.length > visibleCount && (
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C2E] text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        Show more ({(searchResults.length - visibleCount).toLocaleString()} remaining)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Desktop Split-Pane Warehouse Signage Detail Inspector */}
            <aside className="hidden lg:flex lg:flex-col w-[390px] xl:w-[440px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C2E] min-h-0">
              {desktopActiveItem ? (
                <ItemDetailView
                  item={desktopActiveItem}
                  sourceFileName={datasetMap.get(desktopActiveItem.datasetId)?.fileName}
                  onCopy={handleCopy}
                  onShare={handleShareItem}
                  onEdit={(it) => {
                    setEditingItem(it);
                    setItemFormOpen(true);
                  }}
                  onDelete={handleRequestDeleteItem}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Select an item from the list to view full warehouse signage and details.
                </div>
              )}
            </aside>
          </div>
        )}

        {/* Mobile Bottom Navigation Bar (56px + safe-area inset) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0E1626]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
        >
          <div className="grid grid-cols-3 h-14">
            {navItems.map((nav) => {
              const Icon = nav.icon;
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors ${
                    active
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                    {nav.id === 'memory' ? 'Memory' : nav.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Mobile/Tablet Bottom Sheet for Item Detail Signage */}
      {mobileDetailOpen && selectedItem && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 backdrop-blur-[2px] animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileDetailOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[88dvh] bg-white dark:bg-[#131C2E] rounded-t-3xl shadow-2xl border-t border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <ItemDetailView
              item={selectedItem}
              sourceFileName={datasetMap.get(selectedItem.datasetId)?.fileName}
              isModal
              onClose={() => setMobileDetailOpen(false)}
              onCopy={handleCopy}
              onShare={handleShareItem}
              onEdit={(it) => {
                setEditingItem(it);
                setItemFormOpen(true);
              }}
              onDelete={handleRequestDeleteItem}
            />
          </div>
        </div>
      )}

      {/* Drag-and-drop full viewport overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-3xl border-2 border-dashed border-amber-400 bg-slate-900/90 px-10 py-12 text-center text-white shadow-2xl">
            <Upload className="w-10 h-10 text-amber-400 mx-auto mb-3" />
            <div className="text-xl font-bold">Drop inventory file to inspect</div>
            <div className="mt-1 text-sm text-slate-300">.xlsx, .csv, .tsv, or .txt</div>
          </div>
        </div>
      )}

      {/* Parsing overlay */}
      {isParsing && (
        <div className="fixed inset-0 z-[75] bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="rounded-2xl bg-white dark:bg-[#131C2E] px-6 py-5 shadow-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white">
            Reading file and detecting columns…
          </div>
        </div>
      )}

      {/* Parse Error Modal (e.g., legacy binary .xls guidance) */}
      {parseErrorModal && (
        <div
          className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          onClick={() => setParseErrorModal(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-[#131C2E] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 p-6 pb-safe shadow-2xl animate-sheet-up sm:animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Could not import file</h3>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {parseErrorModal}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setParseErrorModal(null)}
              className="mt-6 w-full min-h-[48px] rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-sm font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Interactive Review Detected Table Modal */}
      <ReviewTableModal
        workbook={pendingWorkbook}
        hasExistingData={items.length > 0}
        onCancel={() => setPendingWorkbook(null)}
        onConfirm={handleConfirmImport}
      />

      {/* Paste Table Modal */}
      <PasteTableModal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        onParsed={(wb) => {
          setPasteModalOpen(false);
          setPendingWorkbook(wb);
        }}
      />

      {/* Add / Edit Item Form Modal */}
      <ItemFormModal
        open={itemFormOpen}
        editingItem={editingItem}
        onClose={() => {
          setItemFormOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
      />

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title ?? ''}
        message={confirmState?.message ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => {
          void confirmState?.onConfirm();
        }}
      />

      {/* Toast Notifications */}
      <Toast toast={toast} />
    </div>
  );
}
