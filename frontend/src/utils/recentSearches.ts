import type { SearchHistoryItem } from '../types/favorite';

const textKey = (value?: string) => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function uniqueRecentSearches(items: SearchHistoryItem[]): SearchHistoryItem[] {
  const seen = new Set<string>();
  return [...items].sort((a, b) => Date.parse(b.searchedAt) - Date.parse(a.searchedAt)).filter(item => {
    const key = JSON.stringify([textKey(item.queryText), textKey(item.district), item.minPrice ?? null, item.maxPrice ?? null,
      item.mode, item.minArea, item.maxArea, [...(item.amenityIds ?? [])].sort(), [...(item.excludedAmenityIds ?? [])].sort(),
      item.sortBy, item.sortDirection]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 10);
}
