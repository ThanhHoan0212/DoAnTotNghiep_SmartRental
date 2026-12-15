import type { PageResponse } from '../services/roomService';
import type { NlpSearchResponse, ParsedQueryResponse, RoomSearchRequest, RoomSummary } from '../types/room';

export interface RoomSearchClient {
  searchRooms: (filters: RoomSearchRequest) => Promise<PageResponse<RoomSummary>>;
  searchByNlp: (query: string, page: number, size: number, sort?: Pick<RoomSearchRequest, 'sortBy' | 'sortDirection'>) => Promise<NlpSearchResponse>;
}

export interface RoomSearchResult {
  page: PageResponse<RoomSummary>;
  parsedQuery: ParsedQueryResponse | null;
  appliedFilters?: RoomSearchRequest;
}

// Only public search results are filtered here. Favorites and management can show other statuses.
function availablePage(page: PageResponse<RoomSummary>): PageResponse<RoomSummary> {
  const content = page.content.filter(room => room.status === 'APPROVED');
  const removed = page.content.length - content.length;
  if (!removed) return page;
  const totalElements = Math.max(0, page.totalElements - removed);
  const totalPages = Math.ceil(totalElements / page.pageSize);
  return { ...page, content, totalElements, totalPages, isLast: page.pageNumber + 1 >= totalPages };
}

export async function loadRoomSearchPage(
  client: RoomSearchClient,
  filters: RoomSearchRequest,
  nlpQuery: string,
  page: number,
  size: number,
  previous?: RoomSearchResult,
): Promise<RoomSearchResult> {
  if (nlpQuery && !previous?.appliedFilters) {
    const result = filters.sortBy || filters.sortDirection
      ? await client.searchByNlp(nlpQuery, page, size, { sortBy: filters.sortBy, sortDirection: filters.sortDirection })
      : await client.searchByNlp(nlpQuery, page, size);
    return { page: availablePage(result.results), parsedQuery: result.parsedQuery,
      ...(result.appliedFilters && { appliedFilters: result.appliedFilters }) };
  }
  const cached = nlpQuery ? previous : undefined;
  const request = cached?.appliedFilters ?? filters;
  const fresh = await client.searchRooms({ ...request, page, size });
  return { parsedQuery: null, ...cached, page: availablePage(fresh) };
}
