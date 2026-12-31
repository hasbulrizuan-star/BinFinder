import type { DatasetRecord, InventoryItem } from '../types/inventory';
import { extractZone } from './locationParser';

export function buildSampleDataset(): { dataset: DatasetRecord; items: InventoryItem[] } {
  const datasetId = 'sample-warehouse-list';
  const now = Date.now();

  const raw: {
    partNumber: string;
    location: string;
    description: string;
    quantity: string;
    category: string;
    extra: Record<string, string>;
  }[] = [
    {
      partNumber: 'BRG-6205-2RS',
      location: 'A-01-S2-B04',
      description: 'Deep Groove Ball Bearing 25x52x15mm Rubber Sealed',
      quantity: '48',
      category: 'Bearings',
      extra: { Supplier: 'SKF Industrial', Unit: 'EA', 'Min Stock': '12' },
    },
    {
      partNumber: 'BRG-6306-ZZ',
      location: 'A-01-S3-B01',
      description: 'Shielded Ball Bearing 30x72x19mm High-Speed',
      quantity: '26',
      category: 'Bearings',
      extra: { Supplier: 'NSK Motion', Unit: 'EA', 'Min Stock': '8' },
    },
    {
      partNumber: 'BRG-UCF-208',
      location: 'A-02-S1-B02',
      description: '4-Bolt Flange Pillow Block Bearing 40mm Bore',
      quantity: '14',
      category: 'Bearings',
      extra: { Supplier: 'Timken', Unit: 'EA', 'Min Stock': '4' },
    },
    {
      partNumber: 'HYD-HOSE-12M',
      location: 'B-03-S1-B06',
      description: 'Hydraulic Hose Assembly 1/2" 2-Wire 1.2m JIC',
      quantity: '19',
      category: 'Hydraulics',
      extra: { Supplier: 'Parker Hannifin', Pressure: '4000 PSI', Unit: 'EA' },
    },
    {
      partNumber: 'HYD-SEAL-45X62',
      location: 'B-03-S4-B11',
      description: 'Polyurethane Rod Seal Kit 45mm Cylinder',
      quantity: '62',
      category: 'Hydraulics',
      extra: { Supplier: 'Freudenberg', Material: 'PU-95A', Unit: 'KIT' },
    },
    {
      partNumber: 'HYD-VAL-SOL24',
      location: 'B-04-S2-B03',
      description: 'Directional Solenoid Valve 24VDC 4-Way CETOP 3',
      quantity: '7',
      category: 'Hydraulics',
      extra: { Supplier: 'Bosch Rexroth', Voltage: '24V DC', Unit: 'EA' },
    },
    {
      partNumber: 'FLT-OIL-P551',
      location: 'Zone C Rack 1 Bin 04',
      description: 'Spin-On Lube Oil Filter Element Heavy Duty',
      quantity: '35',
      category: 'Filters',
      extra: { Supplier: 'Donaldson', Micron: '15µm', Unit: 'EA' },
    },
    {
      partNumber: 'FLT-AIR-AF25',
      location: 'Zone C Rack 1 Bin 09',
      description: 'Primary Radial Seal Air Filter Cartridge',
      quantity: '18',
      category: 'Filters',
      extra: { Supplier: 'Fleetguard', Unit: 'EA', 'Min Stock': '6' },
    },
    {
      partNumber: 'FLT-HYD-HF65',
      location: 'Zone C Rack 2 Bin 02',
      description: 'Return Line Hydraulic Filter 10 Micron',
      quantity: '22',
      category: 'Filters',
      extra: { Supplier: 'Baldwin', Micron: '10µm', Unit: 'EA' },
    },
    {
      partNumber: 'FST-M10-40-SS',
      location: 'D-01-S3-B18',
      description: 'Hex Head Cap Screw M10 x 40mm Stainless A4-80',
      quantity: '450',
      category: 'Fasteners',
      extra: { Grade: 'A4-80', Pack: '50 pcs', Unit: 'EA' },
    },
    {
      partNumber: 'FST-M12-NUT-NY',
      location: 'D-01-S4-B05',
      description: 'M12 Nylon Insert Lock Nut Zinc Plated DIN 985',
      quantity: '380',
      category: 'Fasteners',
      extra: { Grade: 'Class 8', Unit: 'EA' },
    },
    {
      partNumber: 'FST-WASHER-M8',
      location: 'D-02-S2-B09',
      description: 'Flat Washer M8 Oversized Fender Zinc',
      quantity: '920',
      category: 'Fasteners',
      extra: { Finish: 'Clear Zinc', Unit: 'EA' },
    },
    {
      partNumber: 'ELC-RLY-24V',
      location: 'E-02-S2-B04',
      description: 'DIN Rail Control Relay 24VDC DPDT 10A w/ Socket',
      quantity: '31',
      category: 'Electrical',
      extra: { Supplier: 'Omron', Coil: '24VDC', Unit: 'SET' },
    },
    {
      partNumber: 'ELC-SNS-M18P',
      location: 'E-03-S1-B07',
      description: 'Inductive Proximity Sensor M18 PNP NO 8mm Range',
      quantity: '15',
      category: 'Electrical',
      extra: { Supplier: 'SICK', Cable: '2m PUR', Unit: 'EA' },
    },
    {
      partNumber: 'ELC-FUSE-10A',
      location: 'E-03-S3-B14',
      description: 'Ceramic Time-Delay Cartridge Fuse 10x38mm 10A',
      quantity: '110',
      category: 'Electrical',
      extra: { Voltage: '500VAC', Unit: 'EA' },
    },
    {
      partNumber: 'BLT-V-B68',
      location: 'F-01-S2-B01',
      description: 'Wrapped Industrial V-Belt Section B 68" Inside',
      quantity: '12',
      category: 'Drive & Belts',
      extra: { Supplier: 'Gates', Profile: 'B-Section', Unit: 'EA' },
    },
  ];

  const items: InventoryItem[] = raw.map((r, i) => ({
    id: `${datasetId}-${i}`,
    datasetId,
    partNumber: r.partNumber,
    location: r.location,
    zone: extractZone(r.location),
    description: r.description,
    quantity: r.quantity,
    category: r.category,
    extra: r.extra,
    updatedAt: now,
  }));

  const uniqueLocations = new Set(items.map((i) => i.location.toUpperCase())).size;

  const dataset: DatasetRecord = {
    id: datasetId,
    fileName: 'sample-warehouse-inventory.xlsx',
    sheetName: 'Main Floor',
    fileType: 'XLSX',
    delimiter: 'Excel (.xlsx)',
    itemCount: items.length,
    uniqueLocations,
    mappingSummary: {
      partNumber: 'Part Number',
      location: 'Bin Location',
      description: 'Description',
      quantity: 'Qty On Hand',
      category: 'Category',
      extraColumns: ['Supplier', 'Unit', 'Min Stock'],
    },
    importedAt: now,
    isSample: true,
  };

  return { dataset, items };
}
