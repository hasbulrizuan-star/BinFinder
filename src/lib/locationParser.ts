import type { LocationSegment, ParsedLocation } from '../types/inventory';

const KEYWORD_SEGMENT_RE =
  /\b(zone|aisle|ais|rack|rck|bay|shelf|shf|lvl|level|row|tier|bin|loc|slot|sec|section|area|wh|warehouse|dock|floor|flr)\b[\s:#.-]*([a-z0-9]+(?:-[a-z0-9]+)?)/gi;

function normalizeSegmentLabel(rawKey: string): string {
  const k = rawKey.toLowerCase();
  if (k === 'ais' || k === 'aisle') return 'Aisle';
  if (k === 'rck' || k === 'rack') return 'Rack';
  if (k === 'shf' || k === 'shelf') return 'Shelf';
  if (k === 'lvl' || k === 'level') return 'Level';
  if (k === 'sec' || k === 'section') return 'Section';
  if (k === 'wh' || k === 'warehouse') return 'Warehouse';
  if (k === 'flr' || k === 'floor') return 'Floor';
  if (k === 'loc') return 'Location';
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function inferLabelFromToken(token: string, index: number, total: number): string {
  const t = token.toUpperCase();
  if (/^Z\d+[A-Z]?$/.test(t)) return 'Zone';
  if (/^WH\d*$/.test(t)) return 'Warehouse';
  if (/^A\d+$/.test(t)) return 'Aisle';
  if (/^R\d+$/.test(t)) return 'Rack';
  if (/^S\d+$/.test(t)) return 'Shelf';
  if (/^L\d+$/.test(t)) return 'Level';
  if (/^B\d+$/.test(t)) return 'Bin';
  if (/^BAY\d*$/.test(t)) return 'Bay';

  if (total === 2) return index === 0 ? 'Zone / Aisle' : 'Bin';
  if (total === 3) {
    return ['Aisle', 'Rack', 'Bin'][index];
  }
  if (total === 4) {
    return ['Zone', 'Aisle', 'Rack', 'Bin'][index];
  }
  if (total >= 5) {
    const labels = ['Warehouse', 'Zone', 'Aisle', 'Rack', 'Shelf', 'Bin'];
    return labels[index] ?? `Part ${index + 1}`;
  }
  return 'Location';
}

export function extractZone(rawLocation: string): string {
  const cleaned = rawLocation.trim().replace(/[-/\\._,\s]+$/, '');
  if (!cleaned) return 'Unassigned';

  if (/^not\s+in\s+database$/i.test(cleaned)) {
    return 'Not in Database';
  }
  if (/^(n\/?a|none|unassigned|unknown|tbd|#name\?|#ref!|#value!)$/i.test(cleaned)) {
    return 'Unassigned';
  }

  if (/^blue\s*r(?:ac)?k/i.test(cleaned)) {
    return 'BLUE RACK';
  }

  // Pattern 1: Explicit keyword like "Zone C Rack 4 Bin 12" or "Aisle 3 Bay B"
  const zoneMatch = cleaned.match(/\b(zone|aisle|area|section|sec|wh|warehouse)\s*[:#.-]?\s*([a-z0-9]{1,6})\b/i);
  if (zoneMatch) {
    const prefix = normalizeSegmentLabel(zoneMatch[1]);
    const val = zoneMatch[2].toUpperCase();
    return `${prefix} ${val}`;
  }

  // Pattern 2: Delimited code like "A-02-S4", "WH1/B/04/02", "E,K3-L1-B3", "PROD+K3-L1"
  const hasCodeDelimiter = /[-/\\._,+]/.test(cleaned);
  const parts = cleaned.split(/[-/\\._,+\s]+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0].toUpperCase();
    if (/^WH\d+$/i.test(first) && parts[1]) {
      return `${first} · ${parts[1].toUpperCase()}`;
    }
    if (/^[A-Z]\d{1,3}$/.test(first)) {
      const letter = first.match(/^[A-Z]+/)?.[0] ?? first;
      return `Zone ${letter}`;
    }
    if (/^\d{1,3}$/.test(first)) {
      return `Aisle ${first}`;
    }
    if (hasCodeDelimiter && /^[A-Z]{1,3}$/.test(first)) {
      if (first.length <= 2) return `Zone ${first}`;
      return first;
    }
    if (/^IN$/i.test(first) && /^PROD/i.test(parts[1] ?? '')) {
      return 'PROD';
    }
    if (/^PROD/i.test(first)) {
      return 'PROD';
    }
    if (/^CAC$/i.test(first) && /^ROOM/i.test(parts[1] ?? '')) {
      return 'CAC ROOM';
    }
    return first.slice(0, 12);
  }

  // Pattern 3: Single compact code like "A02", "B14", "C204"
  const alphaLead = cleaned.match(/^([A-Za-z]{1,2})\d+/);
  if (alphaLead) {
    return `Zone ${alphaLead[1].toUpperCase()}`;
  }

  // Pattern 4: Pure number like "204"
  if (/^\d+$/.test(cleaned)) {
    return `Bin ${cleaned.slice(0, 1)}xx`;
  }

  return cleaned.toUpperCase().slice(0, 14);
}

export function parseLocationSignage(rawLocation: string): ParsedLocation {
  const cleaned = rawLocation.trim();
  if (!cleaned) {
    return {
      zone: 'Unassigned',
      segments: [{ label: 'Location', value: '—' }],
    };
  }

  const zone = extractZone(cleaned);

  // Try explicit key-value style first: "Zone C Rack 4 Bin 12"
  KEYWORD_SEGMENT_RE.lastIndex = 0;
  const kwMatches: LocationSegment[] = [];
  let match: RegExpExecArray | null;
  while ((match = KEYWORD_SEGMENT_RE.exec(cleaned)) !== null) {
    const label = normalizeSegmentLabel(match[1]);
    const value = match[2].toUpperCase();
    kwMatches.push({ label, value });
  }
  if (kwMatches.length >= 2) {
    return { zone, segments: kwMatches };
  }

  // Try delimited segments: "A-02-S4", "WH1/B/04/02"
  const parts = cleaned.split(/[-/\\_|]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2 && parts.length <= 6) {
    const segments: LocationSegment[] = parts.map((part, idx) => ({
      label: inferLabelFromToken(part, idx, parts.length),
      value: part.toUpperCase(),
    }));
    return { zone, segments };
  }

  // Try whitespace-separated chunks if compact
  const wsParts = cleaned.split(/\s+/).filter(Boolean);
  if (wsParts.length >= 2 && wsParts.length <= 5) {
    const segments: LocationSegment[] = wsParts.map((part, idx) => ({
      label: inferLabelFromToken(part, idx, wsParts.length),
      value: part.toUpperCase(),
    }));
    return { zone, segments };
  }

  // Single token location
  return {
    zone,
    segments: [{ label: 'Bin / Location', value: cleaned.toUpperCase() }],
  };
}
