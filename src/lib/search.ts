import type { InventoryItem, SearchResult, SearchScope, SortOption, ZoneSummary } from '../types/inventory';

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function compact(str: string): string {
  return str.toLowerCase().replace(/[\s\-/_.]+/g, '');
}

export function searchAndFilterItems(
  items: InventoryItem[],
  options: {
    query: string;
    scope: SearchScope;
    zoneFilter: string | null;
    datasetFilter: string | null;
    sortBy: SortOption;
  },
): SearchResult[] {
  const { query, scope, zoneFilter, datasetFilter, sortBy } = options;
  const tokens = tokenize(query);
  const compactQuery = compact(query);

  const results: SearchResult[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    if (zoneFilter && item.zone !== zoneFilter) continue;
    if (datasetFilter && item.datasetId !== datasetFilter) continue;

    if (tokens.length === 0) {
      results.push({ item, score: 0 });
      continue;
    }

    const pn = item.partNumber.toLowerCase();
    const loc = item.location.toLowerCase();
    const zn = item.zone.toLowerCase();
    const desc = item.description.toLowerCase();
    const cat = (item.category ?? '').toLowerCase();
    const extraText = Object.values(item.extra).join(' ').toLowerCase();

    const pnCompact = compact(pn);
    const locCompact = compact(loc);

    let targetHaystack: string;
    if (scope === 'partNumber') {
      targetHaystack = `${pn} ${pnCompact}`;
    } else if (scope === 'location') {
      targetHaystack = `${loc} ${zn} ${locCompact}`;
    } else if (scope === 'description') {
      targetHaystack = `${desc} ${cat} ${extraText}`;
    } else {
      targetHaystack = `${pn} ${pnCompact} ${loc} ${locCompact} ${zn} ${desc} ${cat} ${extraText}`;
    }

    // All words must match somewhere in the scoped haystack
    let allMatch = true;
    let score = 0;

    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t];
      const tokCompact = compact(tok);

      const inTarget =
        targetHaystack.includes(tok) || (tokCompact.length >= 2 && targetHaystack.includes(tokCompact));
      if (!inTarget) {
        allMatch = false;
        break;
      }

      if (scope === 'all' || scope === 'partNumber') {
        if (pn === tok || (tokCompact.length >= 2 && pnCompact === tokCompact)) score += 120;
        else if (pn.startsWith(tok) || (tokCompact.length >= 2 && pnCompact.startsWith(tokCompact))) score += 70;
        else if (pn.includes(tok) || (tokCompact.length >= 2 && pnCompact.includes(tokCompact))) score += 45;
      }

      if (scope === 'all' || scope === 'location') {
        if (loc === tok || (tokCompact.length >= 2 && locCompact === tokCompact)) score += 100;
        else if (loc.startsWith(tok) || (tokCompact.length >= 2 && locCompact.startsWith(tokCompact))) score += 60;
        else if (loc.includes(tok)) score += 40;
        else if (zn.includes(tok)) score += 28;
      }

      if (scope === 'all' || scope === 'description') {
        if (desc.startsWith(tok)) score += 32;
        else if (desc.includes(tok)) score += 22;
        else if (cat.includes(tok)) score += 18;
        else if (extraText.includes(tok)) score += 14;
      }
    }

    if (!allMatch) continue;

    // Bonus for full phrase match
    const qLower = query.toLowerCase().trim();
    if (tokens.length > 1) {
      if (pn === qLower || (compactQuery && pnCompact === compactQuery)) score += 200;
      else if (loc === qLower || (compactQuery && locCompact === compactQuery)) score += 180;
      else if (desc.includes(qLower)) score += 50;
    }

    results.push({ item, score });
  }

  // Sort results
  if (sortBy === 'partAsc') {
    results.sort((a, b) => a.item.partNumber.localeCompare(b.item.partNumber, undefined, { numeric: true }));
  } else if (sortBy === 'locationAsc') {
    results.sort((a, b) => a.item.location.localeCompare(b.item.location, undefined, { numeric: true }));
  } else if (sortBy === 'descAsc') {
    results.sort((a, b) => a.item.description.localeCompare(b.item.description, undefined, { sensitivity: 'base' }));
  } else {
    // Best Match (or natural Location order when query is empty)
    if (tokens.length > 0) {
      results.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.item.partNumber.localeCompare(b.item.partNumber, undefined, { numeric: true });
      });
    } else {
      results.sort((a, b) => a.item.location.localeCompare(b.item.location, undefined, { numeric: true }));
    }
  }

  return results;
}

export function computeZoneSummaries(items: InventoryItem[]): ZoneSummary[] {
  const map = new Map<string, { count: number; bins: Set<string> }>();
  for (const item of items) {
    const zone = item.zone || 'Unassigned';
    let entry = map.get(zone);
    if (!entry) {
      entry = { count: 0, bins: new Set<string>() };
      map.set(zone, entry);
    }
    entry.count++;
    if (item.location && item.location !== '—') {
      entry.bins.add(item.location);
    }
  }

  const summaries: ZoneSummary[] = [];
  map.forEach((entry, zone) => {
    const sortedBins = Array.from(entry.bins).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    summaries.push({
      zone,
      itemCount: entry.count,
      uniqueBins: entry.bins.size,
      sampleBins: sortedBins.slice(0, 4),
    });
  });

  return summaries.sort((a, b) => a.zone.localeCompare(b.zone, undefined, { numeric: true }));
}

export function countUniqueLocations(items: InventoryItem[]): number {
  const bins = new Set<string>();
  for (const item of items) {
    if (item.location && item.location !== '—') {
      bins.add(item.location.trim().toUpperCase());
    }
  }
  return bins.size;
}

export function splitHighlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const tokens = tokenize(query)
    .filter((t) => t.length >= 1)
    .sort((a, b) => b.length - a.length);

  if (tokens.length === 0 || !text) {
    return [{ text, match: false }];
  }

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  const out: { text: string; match: boolean }[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const isMatch = i % 2 === 1;
    out.push({ text: part, match: isMatch });
  }
  return out;
}
