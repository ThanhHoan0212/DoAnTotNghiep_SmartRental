import { useEffect, useState } from 'react';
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

export function useRoomSearch(filters: RoomSearchRequest) {
  const [nlpQuery, setNlpQuery] = useState('');
  const [selection, setSelection] = useState<{ searchKey: string; page: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<SearchOutcome | null>(null);
  const filtersJson = JSON.stringify(filters);
  const searchKey = JSON.stringify([filtersJson, nlpQuery]);
  // A new filter/query immediately starts on page 1, without an obsolete page request.
  const pageNumber = selection?.searchKey === searchKey ? selection.page : 0;
  const requestKey = JSON.stringify([searchKey, pageNumber, attempt]);

  useEffect(() => {
    let active = true;
    loadRoomSearchPage(roomService, JSON.parse(filtersJson), nlpQuery, pageNumber, PAGE_SIZE)
      .then(result => {
        if (!active) return;
        // Data can shrink while the user is on a later page.
        if (result.page.totalPages > 0 && pageNumber >= result.page.totalPages) {
          setSelection({ searchKey, page: result.page.totalPages - 1 });
          return;
        }
        setOutcome({ requestKey, searchKey, result });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setOutcome({ requestKey, searchKey, error: error instanceof Error
          ? error.message : 'Không thể tải kết quả tìm kiếm. Vui lòng thử lại.' });
      });
    // Superseded requests never replace the current page, filters or error state.
    return () => { active = false; };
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
