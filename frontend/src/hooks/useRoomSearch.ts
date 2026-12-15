import { useEffect, useState } from 'react';
import { watchRoomList } from '../utils/roomLists';
import { roomService } from '../services/roomService';
import type { RoomSearchRequest } from '../types/room';
import { loadRoomSearchPage, type RoomSearchResult } from '../utils/roomSearch';

const PAGE_SIZE = 24;
interface SearchOutcome {
  requestKey: string;
  searchKey: string;
  result?: RoomSearchResult;
  error?: string;
}

export function useRoomSearch(filters: RoomSearchRequest, initialAi = '') {
  const [nlpQuery, setNlpQuery] = useState(initialAi);
  const [selection, setSelection] = useState<{ searchKey: string; page: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const filtersJson = JSON.stringify(filters);
  const searchKey = JSON.stringify([filtersJson, nlpQuery]);
  // A new filter/query immediately starts on page 1, without an obsolete page request.
  const pageNumber = selection?.searchKey === searchKey ? selection.page : 0;
  const requestKey = JSON.stringify([searchKey, pageNumber, attempt]);

  useEffect(() => {
    let previous: RoomSearchResult | undefined;
    // Refresh without generating another search-history entry or parsing the same query again.
    return watchRoomList(
      () => loadRoomSearchPage(roomService, JSON.parse(filtersJson), nlpQuery, pageNumber, PAGE_SIZE, previous),
      result => {
        const lastPage = Math.max(0, result.page.totalPages - 1);
        if (pageNumber > lastPage) {
          setSelection({ searchKey, page: lastPage });
          return;
        }
        previous = result;
        setOutcome({ requestKey, searchKey, result });
      },
      error => setOutcome({ requestKey, searchKey, error: error instanceof Error
        ? error.message : 'Không thể tải kết quả tìm kiếm. Vui lòng thử lại.' }),
    );
  }, [filtersJson, nlpQuery, pageNumber, requestKey, searchKey]);

  const current = outcome?.requestKey === requestKey ? outcome : null;
  const result = current?.result;
  return {
    rooms: result?.page.content ?? [],
    totalElements: result?.page.totalElements ?? 0,
    totalPages: result?.page.totalPages ?? 0,
    pageSize: result?.page.pageSize ?? PAGE_SIZE,
    pageNumber,
    isLoading: !current,
    isNlpLoading: !!nlpQuery && !current,
    error: current?.error ?? '',
    nlpQuery,
    searchKey,
    requestKey,
    parsedQuery: outcome?.searchKey === searchKey ? outcome.result?.parsedQuery ?? null : null,
    retry: () => setAttempt(value => value + 1),
    goToPage: (page: number) => setSelection({ searchKey, page: Math.max(0, page) }),
    searchByNlp: (query: string) => {
      if (!query.trim()) return;
      setNlpQuery(query.trim());
      setSelection(null);
      setAttempt(value => value + 1);
    },
    clearNlpSearch: () => { setNlpQuery(''); setSelection(null); },
  };
}
