import type { PageResponse } from '../services/roomService';
import type { NlpSearchResponse, ParsedQueryResponse, RoomSearchRequest, RoomSummary } from '../types/room';

export interface RoomSearchClient {
  searchRooms: (filters: RoomSearchRequest) => Promise<PageResponse<RoomSummary>>;
  searchByNlp: (query: string, page: number, size: number) => Promise<NlpSearchResponse>;
}

export interface RoomSearchResult {
  page: PageResponse<RoomSummary>;
  parsedQuery: ParsedQueryResponse | null;
}

export async function loadRoomSearchPage(
  client: RoomSearchClient,
  filters: RoomSearchRequest,
  nlpQuery: string,
  page: number,
  size: number,
): Promise<RoomSearchResult> {
  if (nlpQuery) {
    const result = await client.searchByNlp(nlpQuery, page, size);
    return { page: result.results, parsedQuery: result.parsedQuery };
  }
  return { page: await client.searchRooms({ ...filters, page, size }), parsedQuery: null };
}
