import { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import { useNavigationType, useSearchParams } from "react-router-dom";
import {
  ArrowDownUp, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, CircleAlert,
  History, LayoutGrid, List, LoaderCircle, Search, SearchX, SlidersHorizontal, Sparkles, X,
} from 'lucide-react';
import RoomCard from "../components/RoomCard";
import { roomService } from "../services/roomService";
import { searchHistoryService } from "../services/searchHistoryService";
import { useFavoriteRoomIds } from "../hooks/useFavoriteRoomIds";
import { useAuth } from "../hooks/useAuth";
import { useRoomSearch } from "../hooks/useRoomSearch";
import '../components/RoomResults.css';
import './RoomsPage.css';
import type { SearchHistoryItem } from "../types/favorite";
import type {
  Amenity,
  DistrictCountResponse,
  RoomSearchRequest,
} from "../types/room";

const PROMPT_SUGGESTIONS = [
  "Gò Vấp dưới 3 triệu",
  "Bình Thạnh có máy lạnh",
  "Studio Quận 1 có ban công",
  "Thủ Đức từ 25 m²",
];

const SORT_OPTIONS = [
  { sortBy: 'createdAt', sortDirection: 'desc', label: 'Mới nhất' },
  { sortBy: 'createdAt', sortDirection: 'asc', label: 'Cũ nhất' },
  { sortBy: 'price', sortDirection: 'asc', label: 'Giá thấp đến cao' },
  { sortBy: 'price', sortDirection: 'desc', label: 'Giá cao đến thấp' },
  { sortBy: 'area', sortDirection: 'desc', label: 'Diện tích lớn nhất' },
  { sortBy: 'area', sortDirection: 'asc', label: 'Diện tích nhỏ nhất' },
  { sortBy: 'viewCount', sortDirection: 'desc', label: 'Xem nhiều nhất' },
  { sortBy: 'viewCount', sortDirection: 'asc', label: 'Xem ít nhất' },
] as const;

const DEFAULT_DISTRICTS = [
  'Quận 1', 'Quận 3', 'Quận 4', 'Quận 5', 'Quận 7', 'Quận 10', 'Bình Thạnh',
  'Gò Vấp', 'Phú Nhuận', 'Tân Bình', 'Tân Phú', 'Thủ Đức', 'Bình Tân', 'Quận 8', 'Quận 12',
];

const formatMillions = (price: number) =>
  (price / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 6 });

const PRICE_PRESETS = [
  { label: "Tất cả", min: undefined, max: undefined },
  { label: "Đến 3 triệu", min: undefined, max: 3000000 },
  { label: "3 – 5 triệu", min: 3000000, max: 5000000 },
  { label: "5 – 8 triệu", min: 5000000, max: 8000000 },
  { label: "Từ 8 triệu", min: 8000000, max: undefined },
];

const AREA_PRESETS = [
  { label: "Tất cả", min: undefined, max: undefined },
  { label: "Đến 20 m²", min: undefined, max: 20 },
  { label: "20 – 30 m²", min: 20, max: 30 },
  { label: "30 – 45 m²", min: 30, max: 45 },
  { label: "Từ 45 m²", min: 45, max: undefined },
];

function rangeLabel(min: number | undefined, max: number | undefined, unit: 'triệu' | 'm²') {
  const format = unit === 'triệu' ? formatMillions : (value: number) => value.toLocaleString('vi-VN');
  if (min != null && max != null) return min === max
    ? `${format(min)} ${unit}` : `${format(min)} – ${format(max)} ${unit}`;
  if (min != null) return `Từ ${format(min)} ${unit}`;
  if (max != null) return `Đến ${format(max)} ${unit}`;
  return '';
}

type RoomsPageProps = { assistantSlot?: (node: HTMLDivElement | null) => void };

export default function RoomsPage({ assistantSlot }: RoomsPageProps) {
  const [searchParams] = useSearchParams();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (navigationType === 'PUSH') window.scrollTo(0, 0);
  }, [navigationType, searchParams]);
  const urlDistrict = searchParams.get("district") || "";
  const urlKeyword = searchParams.get("q") || searchParams.get("keyword") || "";
  return <RoomsSearch assistantSlot={assistantSlot} initialAi={searchParams.get("ai") || ""} key={searchParams.toString()} urlDistrict={urlDistrict} urlKeyword={urlKeyword} />;
}

function RoomsSearch({ assistantSlot, initialAi, urlDistrict, urlKeyword }: RoomsPageProps & {
  initialAi: string; urlDistrict: string; urlKeyword: string;
}) {
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const resultsClass = `room-grid room-results ${layout === 'grid' ? 'room-results-grid' : 'find-list'}`;
  const [showHistory, setShowHistory] = useState(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [districtCounts, setDistrictCounts] = useState<DistrictCountResponse[]>([]);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogOutcome, setCatalogOutcome] = useState<{ attempt: number; failed: boolean } | null>(null);
  const catalogLoading = catalogOutcome?.attempt !== catalogAttempt;
  const catalogFailed = !catalogLoading && catalogOutcome?.failed;

  // AI NLP Search state
  const [nlpQuery, setNlpQuery] = useState(initialAi);

  // Advanced Filters State
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(Boolean(urlDistrict || urlKeyword));
  const [filters, setFilters] = useState<RoomSearchRequest>({
    keyword: urlKeyword, district: urlDistrict, amenityIds: [], sortBy: 'createdAt', sortDirection: 'desc',
  });
  const keyword = filters.keyword || '';
  const selectedDistrict = filters.district || '';
  const { minPrice, maxPrice, minArea, maxArea, sortBy, sortDirection } = filters;
  const selectedAmenityIds = filters.amenityIds || [];
  const excludedAmenityIds = filters.excludedAmenityIds || [];
  const {
    rooms, isLoading, isNlpLoading, parsedQuery, error: searchError,
    pageNumber, totalElements, totalPages, pageSize, retry, goToPage,
    searchByNlp, clearNlpSearch, nlpQuery: activeNlpQuery, requestKey,
  } = useRoomSearch(filters, initialAi);
  const updateFilters = (patch: Partial<RoomSearchRequest>) => {
    if (activeNlpQuery) setNlpQuery('');
    clearNlpSearch();
    setFilters(previous => ({ ...previous, ...patch }));
  };
  const sortIndex = SORT_OPTIONS.findIndex(option => option.sortBy === sortBy && option.sortDirection === sortDirection);
  const changeSort = (index: number) => {
    const { sortBy, sortDirection } = SORT_OPTIONS[index];
    setFilters(prev => ({ ...prev, sortBy, sortDirection }));
  };

  // Search History State
  const { isAuthenticated, user } = useAuth();
  const owner = user?.id || 'guest';
  const [history, setHistory] = useState<{ owner: string; items: SearchHistoryItem[] }>({ owner, items: [] });
  const recentSearches = isAuthenticated && history.owner === owner ? history.items : [];

  const loadRecentSearches = useCallback(async () => {
    if (isAuthenticated) {
      try {
        const items = await searchHistoryService.getRecentSearches();
        setHistory({ owner, items });
      } catch (err) {
        console.warn("Không thể tải lịch sử tìm kiếm:", err);
      }
    }
  }, [isAuthenticated, owner]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    searchHistoryService.getRecentSearches()
      .then(items => { if (active) setHistory({ owner, items }); })
      .catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated, owner]);

  const { favoriteRoomIds, updateFavorite } = useFavoriteRoomIds(isAuthenticated ? owner : undefined);

  const handleDeleteHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await searchHistoryService.deleteSearchHistoryItem(id);
      setHistory(previous => ({ owner, items: previous.owner === owner
        ? previous.items.filter(item => item.id !== id) : [] }));
    } catch (err) {
      console.error("Lỗi khi xóa mục lịch sử:", err);
    }
  };

  const handleClearAllHistory = async () => {
    try {
      await searchHistoryService.clearAllSearchHistory();
      setHistory({ owner, items: [] });
    } catch (err) {
      console.error("Lỗi khi xóa toàn bộ lịch sử:", err);
    }
  };

  const handleApplyHistory = (item: SearchHistoryItem) => {
    setShowHistory(false);
    const sorting = { sortBy: item.sortBy || 'createdAt', sortDirection: item.sortDirection || 'desc' } as const;
    if (item.queryText && item.mode !== 'MANUAL') {
      setFilters(sorting);
      handleNlpSearch(item.queryText);
    } else {
      setNlpQuery('');
      updateFilters({ ...sorting, keyword: item.queryText || '', district: item.district || '',
        minPrice: item.minPrice ?? undefined, maxPrice: item.maxPrice ?? undefined,
        minArea: item.minArea ?? undefined, maxArea: item.maxArea ?? undefined,
        amenityIds: item.amenityIds ?? [], excludedAmenityIds: item.excludedAmenityIds ?? [] });
      setShowAdvancedFilters(true);
    }
  };

  // Load amenities and district summaries on mount
  useEffect(() => {
    let active = true;
    Promise.allSettled([roomService.getAllAmenities(), roomService.getDistrictRoomCounts()])
      .then(([amenityResult, districtResult]) => {
        if (!active) return;
        if (amenityResult.status === 'fulfilled') setAmenities(amenityResult.value);
        if (districtResult.status === 'fulfilled') setDistrictCounts(districtResult.value);
        setCatalogOutcome({ attempt: catalogAttempt,
          failed: amenityResult.status === 'rejected' || districtResult.status === 'rejected' });
      });
    return () => { active = false; };
  }, [catalogAttempt]);

  // Keep counts in the expanded district selector in sync with the current stock.
  useEffect(() => {
    if (!showAdvancedFilters || isLoading || searchError) return;
    let active = true;
    roomService.getDistrictRoomCounts()
      .then(counts => { if (active) setDistrictCounts(counts); })
      .catch(() => { /* Keep the last successful summary until the next refresh. */ });
    return () => { active = false; };
  }, [showAdvancedFilters, rooms, isLoading, searchError]);

  // Save criteria once after a successful first page, not again on every page change.
  const savedHistoryKey = useRef('');
  useEffect(() => {
    const historyKey = JSON.stringify([owner, requestKey]);
    if (isLoading || searchError || !isAuthenticated || pageNumber !== 0 || savedHistoryKey.current === historyKey) return;
    if (!(activeNlpQuery || keyword.trim() || selectedDistrict || minPrice != null || maxPrice != null ||
      minArea != null || maxArea != null || filters.amenityIds?.length || filters.excludedAmenityIds?.length)) return;
    savedHistoryKey.current = historyKey;
    const criteria = activeNlpQuery ? parsedQuery : filters;
    searchHistoryService.saveSearchHistory({
      mode: activeNlpQuery ? 'AI' : 'MANUAL', queryText: activeNlpQuery || keyword.trim() || undefined,
      district: parsedQuery?.districts && parsedQuery.districts.length > 1 ? undefined : criteria?.district || undefined,
      minPrice: criteria?.minPrice, maxPrice: criteria?.maxPrice, minArea: criteria?.minArea, maxArea: criteria?.maxArea,
      amenityIds: criteria?.amenityIds, excludedAmenityIds: criteria?.excludedAmenityIds, sortBy, sortDirection,
    }).then(() => loadRecentSearches()).catch(() => {});
  }, [isLoading, searchError, isAuthenticated, pageNumber, requestKey, owner, activeNlpQuery, keyword,
    selectedDistrict, minPrice, maxPrice, minArea, maxArea, filters, parsedQuery, sortBy, sortDirection, loadRecentSearches]);

  // Execute AI NLP Search
  const handleNlpSearch = (queryTextToRun?: string) => {
    const query = (queryTextToRun || nlpQuery).trim();
    if (!query) return;

    setShowHistory(false);
    setShowAdvancedFilters(false);
    setNlpQuery(query);
    searchByNlp(query);
  };

  // Clear AI search and return to standard filter
  const handleClearAiSearch = () => {
    if (activeNlpQuery) clearNlpSearch();
    setNlpQuery("");
    inputRef.current?.focus();
  };

  // Toggle single amenity ID
  const handleAmenityToggle = (id: number) => {
    updateFilters({ amenityIds: selectedAmenityIds.includes(id)
      ? selectedAmenityIds.filter(item => item !== id) : [...selectedAmenityIds, id],
      excludedAmenityIds: excludedAmenityIds.filter(item => item !== id) });
  };
  const toggleExcluded = (id: number) => {
    updateFilters({ excludedAmenityIds: excludedAmenityIds.includes(id)
      ? excludedAmenityIds.filter(item => item !== id) : [...excludedAmenityIds, id],
      amenityIds: selectedAmenityIds.filter(item => item !== id) });
  };

  // Reset all manual filters
  const handleResetFilters = () => {
    updateFilters({ keyword: '', district: '', minPrice: undefined, maxPrice: undefined,
      minArea: undefined, maxArea: undefined, amenityIds: [], excludedAmenityIds: [], sortBy: 'createdAt', sortDirection: 'desc' });
    setNlpQuery("");
  };

  const amenityName = (id: number) => amenities.find(item => item.id === id)?.name || `Tiện ích #${id}`;
  const priceIndex = PRICE_PRESETS.findIndex(p => p.min === minPrice && p.max === maxPrice);
  const areaIndex = AREA_PRESETS.findIndex(p => p.min === minArea && p.max === maxArea);
  const priceLabel = rangeLabel(minPrice, maxPrice, 'triệu');
  const areaLabel = rangeLabel(minArea, maxArea, 'm²');
  const districtOptions = districtCounts.length
    ? districtCounts.map(item => ({ district: item.district, label: `${item.district} (${item.count} phòng)` }))
    : DEFAULT_DISTRICTS.map(district => ({ district, label: district }));

  const manualTags = [
    { label: keyword.trim() && `“${keyword.trim()}”`, remove: () => updateFilters({ keyword: '' }) },
    { label: selectedDistrict, remove: () => updateFilters({ district: '' }) },
    { label: priceLabel, remove: () => updateFilters({ minPrice: undefined, maxPrice: undefined }) },
    { label: areaLabel, remove: () => updateFilters({ minArea: undefined, maxArea: undefined }) },
    ...selectedAmenityIds.map(id => ({ label: amenityName(id), remove: () => handleAmenityToggle(id) })),
    ...excludedAmenityIds.map(id => ({ label: 'Không có ' + amenityName(id), remove: () => toggleExcluded(id) })),
  ].filter(tag => tag.label);
  const aiTags = parsedQuery ? [
    parsedQuery.districts?.join(' hoặc ') || parsedQuery.district,
    rangeLabel(parsedQuery.minPrice, parsedQuery.maxPrice, 'triệu'),
    rangeLabel(parsedQuery.minArea, parsedQuery.maxArea, 'm²'),
    ...(parsedQuery.detectedAmenities ?? []),
    ...(parsedQuery.amenityGroups ?? []).map(group => group.join(' hoặc ')),
    ...(parsedQuery.excludedAmenities ?? []).map(name => 'Không có ' + name),
    parsedQuery.keyword !== 'phòng trọ' && parsedQuery.keyword,
  ].filter(Boolean) : [];

  const focusResults = () => {
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: 'start' });
  };
  const changePage = (page: number) => {
    goToPage(page);
    focusResults();
  };

  return (
    <main className="page rooms-page">
      <div className="container">
        <div className="find-heading">
          <h1>Tìm phòng trọ</h1>
          {recentSearches.length > 0 && (
            <button type="button" className="btn btn-outline find-history-toggle" aria-label="Tìm kiếm gần đây"
              aria-expanded={showHistory} aria-controls="find-history" onClick={() => setShowHistory(!showHistory)}>
              <History size={18} aria-hidden="true" /><span>Gần đây</span>
            </button>
          )}
          <div ref={assistantSlot} className="find-assistant" />
        </div>

        {showHistory && recentSearches.length > 0 && (
          <section id="find-history" className="find-panel find-history" aria-label="Tìm kiếm gần đây">
            <div className="find-panel-heading">
              <strong>Tìm kiếm gần đây</strong>
              <button type="button" onClick={handleClearAllHistory} className="find-clear">Xóa lịch sử</button>
            </div>
            {recentSearches.map(item => {
              const sort = SORT_OPTIONS.find(option => option.sortBy === item.sortBy && option.sortDirection === item.sortDirection);
              const label = [
                item.queryText,
                ...(item.mode === 'AI' && item.queryText ? [] : [
                  item.district, rangeLabel(item.minPrice, item.maxPrice, 'triệu'),
                  rangeLabel(item.minArea, item.maxArea, 'm²'),
                  ...(item.amenityIds ?? []).map(amenityName),
                  ...(item.excludedAmenityIds ?? []).map(id => 'Không có ' + amenityName(id)),
                ]),
                sort !== SORT_OPTIONS[0] && sort?.label,
              ].filter(Boolean).join(' · ');
              return <div key={item.id} className="find-history-row">
                <button type="button" onClick={() => handleApplyHistory(item)}>
                  <History size={16} aria-hidden="true" />{label || 'Tất cả phòng'}
                </button>
                <button type="button" aria-label={`Xóa “${label}” khỏi lịch sử`} onClick={e => handleDeleteHistoryItem(item.id, e)}>
                  <X size={17} aria-hidden="true" />
                </button>
              </div>;
            })}
          </section>
        )}

        <div className="find-tools">
          <form role="search" className="find-form" onSubmit={e => {
            e.preventDefault();
            if (nlpQuery.trim()) handleNlpSearch();
            else if (activeNlpQuery) handleClearAiSearch();
            else if (inputRef.current) {
              inputRef.current.setCustomValidity('Nhập khu vực, giá thuê hoặc tiện ích bạn cần.');
              inputRef.current.reportValidity();
              inputRef.current.setCustomValidity('');
            }
          }}>
            <label className="find-query-icon" htmlFor="room-ai-query">
              <Sparkles size={21} aria-hidden="true" /><span className="find-sr">Nhu cầu tìm phòng</span>
            </label>
            <input ref={inputRef} id="room-ai-query" aria-label="Nhu cầu tìm phòng" type="text"
              placeholder="Tìm theo nhu cầu" enterKeyHint="search"
              value={nlpQuery} onChange={e => setNlpQuery(e.target.value)} />
            {!!nlpQuery && <button type="button" className="find-erase" aria-label="Xóa nội dung tìm kiếm"
              onClick={handleClearAiSearch}><X size={18} aria-hidden="true" /></button>}
            <button type="submit" className="btn btn-primary" aria-label="Tìm phòng" disabled={isNlpLoading}>
              {isNlpLoading ? <LoaderCircle size={19} className="find-spin" aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
              <span>{isNlpLoading ? 'Đang tìm…' : 'Tìm phòng'}</span>
            </button>
          </form>
          <button type="button" className="filter-toggle" title="Bộ lọc" aria-expanded={showAdvancedFilters}
            aria-controls="room-filter-fields" onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}>
            <SlidersHorizontal size={19} aria-hidden="true" />
            <span>Bộ lọc</span>
            {!activeNlpQuery && manualTags.length > 0 && <span className="find-badge">{manualTags.length}</span>}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>

        {!activeNlpQuery && manualTags.length === 0 && !showAdvancedFilters && (
          <div className="find-prompts" role="group" aria-label="Gợi ý tìm kiếm">
            <span>Gợi ý</span>
            {PROMPT_SUGGESTIONS.map(prompt => (
              <button key={prompt} type="button" onClick={() => handleNlpSearch(prompt)}>
                <ArrowUpRight size={15} aria-hidden="true" />{prompt}
              </button>
            ))}
          </div>
        )}

        {catalogFailed && <div className="rooms-catalog-notice" role="alert">
          <p>Chưa tải đủ danh sách khu vực và tiện ích. Bạn vẫn có thể dùng các bộ lọc hiện có.</p>
          <button type="button" className="btn btn-outline" onClick={() => setCatalogAttempt(value => value + 1)}>Thử lại bộ lọc</button>
        </div>}

        {showAdvancedFilters && (
          <div id="room-filter-fields" role="group" aria-label="Bộ lọc tìm phòng" className="find-panel">
            {catalogLoading && <p className="find-note" role="status">Đang tải khu vực và tiện ích…</p>}
            {activeNlpQuery && <p className="find-note">Thay đổi bộ lọc sẽ thay thế yêu cầu tìm kiếm bằng AI.</p>}
            <div className="find-fields">
              <label htmlFor="room-district">Khu vực
                <select id="room-district" value={selectedDistrict} onChange={e => updateFilters({ district: e.target.value })}>
                  <option value="">Tất cả quận, huyện</option>
                  {selectedDistrict && !districtOptions.some(item => item.district === selectedDistrict) &&
                    <option value={selectedDistrict}>{selectedDistrict}</option>}
                  {districtOptions.map(item => <option key={item.district} value={item.district}>{item.label}</option>)}
                </select>
              </label>
              <label htmlFor="room-price">Giá thuê mỗi tháng
                <select id="room-price" value={priceIndex} onChange={e => {
                  const preset = PRICE_PRESETS[Number(e.target.value)];
                  updateFilters({ minPrice: preset.min, maxPrice: preset.max });
                }}>
                  {priceIndex < 0 && <option value="-1" disabled>{priceLabel}</option>}
                  {PRICE_PRESETS.map((p, index) => <option key={p.label} value={index}>{p.label}</option>)}
                </select>
              </label>
              <label htmlFor="room-area">Diện tích
                <select id="room-area" value={areaIndex} onChange={e => {
                  const preset = AREA_PRESETS[Number(e.target.value)];
                  updateFilters({ minArea: preset.min, maxArea: preset.max });
                }}>
                  {areaIndex < 0 && <option value="-1" disabled>{areaLabel}</option>}
                  {AREA_PRESETS.map((a, index) => <option key={a.label} value={index}>{a.label}</option>)}
                </select>
              </label>
              <label htmlFor="room-keyword">Từ khóa
                <input id="room-keyword" type="text" placeholder="Tên đường, địa chỉ…" value={keyword}
                  onChange={e => updateFilters({ keyword: e.target.value })} />
              </label>
            </div>

            <h3>Tiện ích cần có</h3>
            {amenities.length > 0 && <div className="find-options">
              {amenities.map(item => (
                <label key={item.id}>
                  <input type="checkbox" checked={selectedAmenityIds.includes(item.id)}
                    onChange={() => handleAmenityToggle(item.id)} />{item.name}
                </label>
              ))}
            </div>}
            <details className="find-exclusions" open={excludedAmenityIds.length > 0 || undefined}>
              <summary>Loại phòng có tiện ích sau <ChevronDown size={17} aria-hidden="true" /></summary>
              <div className="find-options">
                {amenities.map(item => (
                  <label key={item.id}>
                    <input type="checkbox" aria-label={`Không có ${item.name}`} checked={excludedAmenityIds.includes(item.id)}
                      onChange={() => toggleExcluded(item.id)} />{item.name}
                  </label>
                ))}
              </div>
            </details>
            <div className="find-panel-actions">
              {(manualTags.length > 0 || activeNlpQuery) &&
                <button type="button" onClick={handleResetFilters} className="find-clear">Xóa bộ lọc</button>}
              <button type="button" className="btn btn-primary" onClick={() => {
                setShowAdvancedFilters(false);
                resultsRef.current?.focus();
              }}>
                {isLoading || searchError || !totalElements ? 'Xem kết quả' : `Xem ${totalElements} phòng`}
              </button>
            </div>
          </div>
        )}

        {parsedQuery && (
          <div className="find-applied" role="group" aria-label="Tiêu chí tìm kiếm bằng AI">
            <span className="find-applied-query">Kết quả cho <strong>“{activeNlpQuery}”</strong></span>
            {aiTags.map((label, index) => <span key={index} className="find-tag">{label}</span>)}
            <button type="button" onClick={handleClearAiSearch} className="find-clear">Xóa tìm kiếm</button>
          </div>
        )}
        {!activeNlpQuery && manualTags.length > 0 && !showAdvancedFilters && (
          <div className="find-applied" role="group" aria-label="Bộ lọc đang áp dụng">
            {manualTags.map(({ label, remove }, index) => (
              <button type="button" className="find-tag" key={index} aria-label={`Bỏ lọc ${label}`} onClick={remove}>
                {label}<X size={15} aria-hidden="true" />
              </button>
            ))}
            <button type="button" onClick={handleResetFilters} className="find-clear">Xóa bộ lọc</button>
          </div>
        )}

        <div ref={resultsRef} className="find-results" tabIndex={-1}>
          <div role="status" aria-live="polite" className="find-count">
            <h2>{isLoading ? 'Đang tìm phòng…' : searchError ? 'Kết quả tìm kiếm'
              : <>{totalElements} phòng <span>{activeNlpQuery || manualTags.length ? 'phù hợp' : 'còn trống'}</span></>}</h2>
            {sortIndex > 0 && <small>{SORT_OPTIONS[sortIndex].label}</small>}
            {!isLoading && !searchError && totalPages > 1 && rooms.length > 0 && <span>
              Hiển thị {pageNumber * pageSize + 1}–{pageNumber * pageSize + rooms.length}
            </span>}
          </div>
          <label htmlFor="room-sort" className="find-sort" title="Sắp xếp theo">
            <ArrowDownUp size={17} aria-hidden="true" />
            <span className="find-sr">Sắp xếp theo</span>
            <span aria-hidden="true">{SORT_OPTIONS[sortIndex]?.label}</span>
            <ChevronDown size={16} aria-hidden="true" />
            <select id="room-sort" value={sortIndex} onChange={e => changeSort(Number(e.target.value))}>
              {SORT_OPTIONS.map((option, index) => <option key={option.label} value={index}>{option.label}</option>)}
            </select>
          </label>
          <div className="find-layout" role="group" aria-label="Kiểu hiển thị">
            <button type="button" aria-label="Dạng lưới" title="Dạng lưới" aria-pressed={layout === 'grid'}
              onClick={() => setLayout('grid')}><LayoutGrid size={18} aria-hidden="true" /></button>
            <button type="button" aria-label="Dạng danh sách" title="Dạng danh sách" aria-pressed={layout === 'list'}
              onClick={() => setLayout('list')}><List size={20} aria-hidden="true" /></button>
          </div>
        </div>

        {isLoading ? (
          <div className={resultsClass} aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="room-card find-skeleton" key={i}>
                <div className="room-image-wrapper" />
                <div className="room-card-body"><span /><span /><span /></div>
              </div>
            ))}
          </div>
        ) : searchError ? (
          <div className="find-empty rooms-search-error" role="alert">
            <CircleAlert size={34} aria-hidden="true" />
            <h3>{activeNlpQuery ? 'Chưa thực hiện được tìm kiếm AI' : 'Không thể tải danh sách phòng'}</h3>
            <p>{searchError}</p>
            <div className="rooms-error-actions">
              <button type="button" className="btn btn-primary" onClick={() => {
                retry();
                if (catalogFailed) setCatalogAttempt(value => value + 1);
              }}>Thử lại tìm kiếm</button>
              {activeNlpQuery && <button type="button" className="btn btn-outline" onClick={() => {
                handleClearAiSearch();
                setShowAdvancedFilters(true);
              }}>Dùng bộ lọc thông thường</button>}
            </div>
          </div>
        ) : rooms.length === 0 ? (
          <div className="find-empty">
            <SearchX size={36} aria-hidden="true" />
            {activeNlpQuery || manualTags.length ? <>
              <h3>Chưa có phòng phù hợp</h3>
              <p>Thử chọn khu vực khác, tăng mức giá hoặc bỏ bớt tiện ích.</p>
              <button type="button" className="btn btn-primary" onClick={handleResetFilters}>Xem tất cả phòng</button>
            </> : <>
              <h3>Chưa có phòng trống</h3>
              <p>Bạn có thể quay lại sau để xem các tin mới.</p>
              <button type="button" className="btn btn-outline" onClick={retry}>Tải lại</button>
            </>}
          </div>
        ) : (
          <div className={resultsClass}>
            {rooms.map(room => (
              <RoomCard room={room} variant="search" key={`${owner}:${room.id}`}
                initialFavorited={favoriteRoomIds.has(room.id)} onFavoriteToggle={updateFavorite} />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="rooms-pagination" aria-label="Phân trang phòng trọ">
            <button type="button" className="btn btn-outline" disabled={pageNumber === 0}
              onClick={() => changePage(pageNumber - 1)} aria-label="Trang trước"><ChevronLeft size={18} aria-hidden="true" /><span>Trang trước</span></button>
            <div className="rooms-page-numbers">
              {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
                const start = Math.max(0, Math.min(pageNumber - 2, totalPages - 5));
                const page = start + index;
                return <button key={page} type="button" className="rooms-page-number"
                  aria-label={`Trang ${page + 1}`} aria-current={page === pageNumber ? 'page' : undefined}
                  onClick={() => changePage(page)}>{page + 1}</button>;
              })}
            </div>
            <span className="rooms-page-indicator">Trang {pageNumber + 1} / {totalPages}</span>
            <button type="button" className="btn btn-outline" disabled={pageNumber + 1 >= totalPages}
              onClick={() => changePage(pageNumber + 1)} aria-label="Trang sau"><span>Trang sau</span><ChevronRight size={18} aria-hidden="true" /></button>
          </nav>
        )}
      </div>
    </main>
  );
}
