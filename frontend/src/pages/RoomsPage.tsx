import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import RoomCard from "../components/RoomCard";
import { roomService } from "../services/roomService";
import { searchHistoryService } from "../services/searchHistoryService";
import { favoriteService } from "../services/favoriteService";
import { useAuth } from "../hooks/useAuth";
import { useRoomSearch } from "../hooks/useRoomSearch";
import './RoomsPage.css';
import type { SearchHistoryItem } from "../types/favorite";
import type {
  Amenity,
  DistrictCountResponse,
  RoomSearchRequest,
} from "../types/room";

const PROMPT_SUGGESTIONS = [
  "Bình Thạnh dưới 4 triệu có điều hòa và máy giặt",
  "Studio Quận 1 có ban công",
  "Phòng trọ khép kín Thủ Đức dưới 5tr",
  "Gò Vấp tầm 3 triệu có tủ lạnh",
];

const PRICE_PRESETS = [
  { label: "Tất cả", min: undefined, max: undefined },
  { label: "Dưới 3 triệu", min: undefined, max: 3000000 },
  { label: "3 - 5 triệu", min: 3000000, max: 5000000 },
  { label: "5 - 8 triệu", min: 5000000, max: 8000000 },
  { label: "Trên 8 triệu", min: 8000000, max: undefined },
];

const AREA_PRESETS = [
  { label: "Tất cả", min: undefined, max: undefined },
  { label: "Dưới 20m²", min: undefined, max: 20 },
  { label: "20 - 30m²", min: 20, max: 30 },
  { label: "30 - 45m²", min: 30, max: 45 },
  { label: "Trên 45m²", min: 45, max: undefined },
];

export default function RoomsPage() {
  const [searchParams] = useSearchParams();
  const urlDistrict = searchParams.get("district") || "";
  const urlKeyword = searchParams.get("q") || searchParams.get("keyword") || "";
  return <RoomsSearch key={searchParams.toString()} urlDistrict={urlDistrict} urlKeyword={urlKeyword} />;
}

function RoomsSearch({ urlDistrict, urlKeyword }: { urlDistrict: string; urlKeyword: string }) {
  const [amenities, setAmenities] = useState<Amenity[]>([]);
  const [districtCounts, setDistrictCounts] = useState<DistrictCountResponse[]>([]);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogOutcome, setCatalogOutcome] = useState<{ attempt: number; failed: boolean } | null>(null);
  const catalogLoading = catalogOutcome?.attempt !== catalogAttempt;
  const catalogFailed = !catalogLoading && catalogOutcome?.failed;

  // AI NLP Search state
  const [nlpQuery, setNlpQuery] = useState("");

  // Advanced Filters State
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(Boolean(urlDistrict || urlKeyword));
  const [filters, setFilters] = useState<RoomSearchRequest>({
    keyword: urlKeyword, district: urlDistrict, amenityIds: [], sortBy: 'createdAt', sortDirection: 'desc',
  });
  const keyword = filters.keyword || '';
  const selectedDistrict = filters.district || '';
  const { minPrice, maxPrice, minArea, maxArea, sortBy, sortDirection } = filters;
  const selectedAmenityIds = filters.amenityIds || [];
  const {
    rooms, isLoading, isNlpLoading, parsedQuery, error: searchError,
    pageNumber, totalElements, totalPages, pageSize, retry, goToPage,
    searchByNlp, clearNlpSearch, nlpQuery: activeNlpQuery, requestKey,
  } = useRoomSearch(filters);
  const updateFilters = (patch: Partial<RoomSearchRequest>) => {
    clearNlpSearch();
    setFilters(previous => ({ ...previous, ...patch }));
  };
  const setKeyword = (keyword: string) => updateFilters({ keyword });
  const setSelectedDistrict = (district: string) => updateFilters({ district });
  const setMinPrice = (minPrice?: number) => updateFilters({ minPrice });
  const setMaxPrice = (maxPrice?: number) => updateFilters({ maxPrice });
  const setMinArea = (minArea?: number) => updateFilters({ minArea });
  const setMaxArea = (maxArea?: number) => updateFilters({ maxArea });
  const setSortBy = (sortBy: RoomSearchRequest['sortBy']) => updateFilters({ sortBy });
  const setSortDirection = (sortDirection: RoomSearchRequest['sortDirection']) => updateFilters({ sortDirection });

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

  // Favorite Rooms State: theo dõi các phòng người dùng đã lưu để hiển thị tim đỏ
  const [favorites, setFavorites] = useState<{ owner: string; ids: Set<string> }>({ owner, ids: new Set() });
  const favoriteRoomIds = isAuthenticated && favorites.owner === owner ? favorites.ids : new Set<string>();

  useEffect(() => {
    let active = true;
    if (isAuthenticated) {
      favoriteService.getMyFavoriteRoomIds()
        .then((ids) => { if (active) setFavorites({ owner, ids: new Set(ids) }); })
        .catch((err) => console.warn("Lỗi tải danh sách ID phòng yêu thích:", err));
    }
    return () => { active = false; };
  }, [isAuthenticated, owner]);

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
    if (item.queryText) {
      setNlpQuery(item.queryText);
      handleNlpSearch(item.queryText);
    } else {
      updateFilters({ keyword: '', district: item.district || '', minPrice: item.minPrice,
        maxPrice: item.maxPrice, minArea: undefined, maxArea: undefined, amenityIds: [] });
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

  // Save criteria once after a successful first page, not again on every page change.
  const savedHistoryKey = useRef('');
  useEffect(() => {
    const historyKey = JSON.stringify([owner, requestKey]);
    if (isLoading || searchError || !isAuthenticated || pageNumber !== 0 || savedHistoryKey.current === historyKey) return;
    if (!(activeNlpQuery || keyword.trim() || selectedDistrict || minPrice !== undefined || maxPrice !== undefined)) return;
    savedHistoryKey.current = historyKey;
    searchHistoryService.saveSearchHistory(activeNlpQuery ? { queryText: activeNlpQuery } : {
      queryText: keyword.trim() || undefined, district: selectedDistrict || undefined, minPrice, maxPrice,
    }).then(() => loadRecentSearches()).catch(() => {});
  }, [isLoading, searchError, isAuthenticated, pageNumber, requestKey, owner, activeNlpQuery, keyword,
    selectedDistrict, minPrice, maxPrice, loadRecentSearches]);

  // Execute AI NLP Search
  const handleNlpSearch = (queryTextToRun?: string) => {
    const query = (queryTextToRun || nlpQuery).trim();
    if (!query) return;

    setNlpQuery(query);
    searchByNlp(query);
  };

  // Clear AI search and return to standard filter
  const handleClearAiSearch = () => {
    clearNlpSearch();
    setNlpQuery("");
  };

  // Toggle single amenity ID
  const handleAmenityToggle = (id: number) => {
    updateFilters({ amenityIds: selectedAmenityIds.includes(id)
      ? selectedAmenityIds.filter(item => item !== id) : [...selectedAmenityIds, id] });
  };

  // Reset all manual filters
  const handleResetFilters = () => {
    updateFilters({ keyword: '', district: '', minPrice: undefined, maxPrice: undefined,
      minArea: undefined, maxArea: undefined, amenityIds: [], sortBy: 'createdAt', sortDirection: 'desc' });
    setNlpQuery("");
  };

  // Count active manual filters
  const activeFilterCount =
    (keyword ? 1 : 0) +
    (selectedDistrict ? 1 : 0) +
    (minPrice || maxPrice ? 1 : 0) +
    (minArea || maxArea ? 1 : 0) +
    selectedAmenityIds.length;

  return (
    <main className="page rooms-page">
      <div className="container">
        {/* Header Title */}
        <div className="rooms-header" style={{ marginBottom: 20 }}>
          <div>
            <span className="section-label">Hệ thống tìm kiếm thông minh</span>
            <h1 style={{ margin: "8px 0" }}>Tìm kiếm & Lọc phòng trọ</h1>
            <p style={{ color: "#738174", margin: 0 }}>
              Khám phá phòng trọ với trợ lý AI NLP bóc tách yêu cầu tự nhiên hoặc lọc theo đa tiêu chí.
            </p>
          </div>
        </div>

        {/* 1. AI SMART SEARCH BAR */}
        <div className="ai-search-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="ai-badge">
              ✨ Trợ lý AI NLP Tiếng Việt
            </span>
            <span style={{ fontSize: 12, color: "#059669", fontWeight: 600 }}>
              Hỗ trợ ngôn ngữ tự nhiên
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleNlpSearch();
            }}
            className="ai-input-group"
          >
            <input
              type="text"
              aria-label="Yêu cầu tìm kiếm AI"
              placeholder="Nhập câu tự nhiên: vd 'tìm phòng trọ khép kín ở Bình Thạnh dưới 4 triệu có điều hòa'..."
              value={nlpQuery}
              onChange={(e) => setNlpQuery(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isNlpLoading || !nlpQuery.trim()}
              style={{ minWidth: 140 }}
            >
              {isNlpLoading ? "Đang phân tích..." : "⚡ Tìm kiếm AI"}
            </button>
          </form>

          {/* Prompt chips suggestions */}
          <div className="prompt-chips">
            <span className="prompt-chips-label">Gợi ý tìm kiếm:</span>
            {PROMPT_SUGGESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="prompt-chip"
                onClick={() => handleNlpSearch(prompt)}
              >
                💡 {prompt}
              </button>
            ))}
          </div>

          {/* Recent Searches Bar */}
          {isAuthenticated && recentSearches.length > 0 && (
            <div
              className="recent-searches-bar"
              style={{
                marginTop: "14px",
                paddingTop: "12px",
                borderTop: "1px dashed #dde5dc",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <span
                style={{
                  fontSize: "13px",
                  color: "#475569",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                🕒 Gần đây:
              </span>

              {recentSearches.map((item) => {
                const displayText =
                  item.queryText ||
                  `${item.district || ""} ${
                    item.maxPrice ? `dưới ${(item.maxPrice / 1000000).toFixed(0)}tr` : ""
                  }`.trim();

                if (!displayText) return null;

                return (
                  <span
                    key={item.id}
                    onClick={() => handleApplyHistory(item)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "4px 10px",
                      background: "#f1f5f9",
                      borderRadius: "16px",
                      fontSize: "12px",
                      color: "#334155",
                      cursor: "pointer",
                      border: "1px solid #dde5dc",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "#dde5dc";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "#f1f5f9";
                    }}
                    title="Bấm để tìm kiếm lại theo nội dung này"
                  >
                    <span>{displayText}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteHistoryItem(item.id, e)}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#94a3b8",
                        cursor: "pointer",
                        padding: "0 2px",
                        fontSize: "12px",
                        lineHeight: 1,
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                      title="Xóa khỏi lịch sử"
                    >
                      ✕
                    </button>
                  </span>
                );
              })}

              <button
                type="button"
                onClick={handleClearAllHistory}
                style={{
                  background: "none",
                  border: "none",
                  color: "#94a3b8",
                  fontSize: "12px",
                  cursor: "pointer",
                  textDecoration: "underline",
                  marginLeft: "auto",
                  padding: "4px 6px",
                }}
                title="Xóa toàn bộ lịch sử tìm kiếm"
              >
                Xóa tất cả
              </button>
            </div>
          )}
        </div>

        {/* 2. AI INSIGHTS BANNER (IF AI SEARCH WAS TRIGGERED) */}
        {parsedQuery && (
          <div className="ai-insights-banner">
            <div className="ai-insights-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 16 }}>🤖</span>
                <span>
                  AI đã trích xuất các tiêu chí từ câu: <em>"{parsedQuery.originalQuery}"</em>
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 4,
                    background: parsedQuery.source === "AI_SERVICE" ? "#dbeafe" : "#fef3c7",
                    color: parsedQuery.source === "AI_SERVICE" ? "#1e40af" : "#92400e",
                    fontWeight: 600,
                  }}
                >
                  {parsedQuery.source === "AI_SERVICE" ? "FastAPI AI Model" : "Vietnamese Regex Engine"}
                </span>
                <button
                  type="button"
                  onClick={handleClearAiSearch}
                  className="clear-filters-btn"
                  title="Xóa tìm kiếm AI và quay lại bộ lọc thông thường"
                >
                  ✕ Đóng phân tích
                </button>
              </div>
            </div>

            <div className="ai-entities-list">
              {parsedQuery.district && (
                <span className="ai-entity-tag highlight">
                  📍 Quận: <strong>{parsedQuery.district}</strong>
                </span>
              )}
              {parsedQuery.maxPrice && (
                <span className="ai-entity-tag highlight">
                  💰 Giá tối đa: <strong>{(parsedQuery.maxPrice / 1000000).toFixed(1)} triệu</strong>
                </span>
              )}
              {parsedQuery.minPrice && (
                <span className="ai-entity-tag highlight">
                  💰 Giá tối thiểu: <strong>{(parsedQuery.minPrice / 1000000).toFixed(1)} triệu</strong>
                </span>
              )}
              {parsedQuery.minArea && (
                <span className="ai-entity-tag highlight">
                  📐 Diện tích: <strong>&gt; {parsedQuery.minArea} m²</strong>
                </span>
              )}
              {parsedQuery.detectedAmenities && parsedQuery.detectedAmenities.length > 0 && (
                <span className="ai-entity-tag highlight">
                  🛋️ Tiện ích: <strong>{parsedQuery.detectedAmenities.join(", ")}</strong>
                </span>
              )}
              {parsedQuery.keyword && (
                <span className="ai-entity-tag highlight">
                  🏷️ Từ khóa: <strong>{parsedQuery.keyword}</strong>
                </span>
              )}
            </div>
          </div>
        )}

        {/* 3. ADVANCED FILTER TOGGLE & PANEL */}
        <div className="filter-panel">
          <div
            className="filter-panel-header"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 15, color: "#1e293b" }}>
                🔍 Bộ lọc nâng cao đa tiêu chí
              </span>
              {activeFilterCount > 0 && (
                <span
                  style={{
                    background: "#167c5a",
                    color: "white",
                    borderRadius: 9999,
                    fontSize: 11,
                    padding: "2px 8px",
                    fontWeight: 700,
                  }}
                >
                  {activeFilterCount}
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleResetFilters();
                  }}
                  className="clear-filters-btn"
                >
                  Xóa tất cả
                </button>
              )}
              <span style={{ color: "#738174", fontSize: 14 }}>
                {showAdvancedFilters ? "▲ Thu gọn" : "▼ Mở rộng bộ lọc"}
              </span>
            </div>
          </div>

          {catalogFailed && <div className="rooms-catalog-notice" role="alert">
            <p>Chưa tải đủ danh mục quận và tiện ích. Bạn vẫn có thể tìm phòng theo các tiêu chí hiện có.</p>
            <button type="button" className="btn btn-outline" onClick={() => setCatalogAttempt(value => value + 1)}>Thử lại bộ lọc</button>
          </div>}

          {/* Collapsible Filter Body */}
          {showAdvancedFilters && (
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid #dde5dc" }}>
              {catalogLoading && <p className="rooms-mode-hint" role="status">Đang tải danh mục quận và tiện ích...</p>}
              {activeNlpQuery && <p className="rooms-mode-hint">Thay đổi bộ lọc bên dưới sẽ chuyển sang tìm kiếm theo bộ lọc.</p>}
              <div className="filter-grid">
                {/* Từ khóa */}
                <div className="filter-group">
                  <label htmlFor="room-keyword">Từ khóa</label>
                  <input
                    id="room-keyword"
                    type="text"
                    placeholder="Tên đường, địa chỉ, gác lửng..."
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                  />
                </div>

                {/* Quận / Huyện */}
                <div className="filter-group">
                  <label htmlFor="room-district">Quận / Huyện ({districtCounts.length})</label>
                  <select
                    id="room-district"
                    value={selectedDistrict}
                    onChange={(e) => setSelectedDistrict(e.target.value)}
                  >
                    <option value="">Tất cả quận / huyện</option>
                    {districtCounts.length > 0
                      ? districtCounts.map((d) => (
                          <option key={d.district} value={d.district}>
                            {d.district} ({d.count} phòng)
                          </option>
                        ))
                      : [
                          "Quận 1",
                          "Quận 3",
                          "Quận 4",
                          "Quận 5",
                          "Quận 7",
                          "Quận 10",
                          "Bình Thạnh",
                          "Gò Vấp",
                          "Phú Nhuận",
                          "Tân Bình",
                          "Tân Phú",
                          "Thủ Đức",
                          "Bình Tân",
                          "Quận 8",
                          "Quận 12",
                        ].map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                  </select>
                </div>

                {/* Khoảng giá */}
                <div className="filter-group">
                  <label htmlFor="room-price">Mức giá thuê</label>
                  <select
                    id="room-price"
                    value={
                      PRICE_PRESETS.findIndex(
                        (p) => p.min === minPrice && p.max === maxPrice
                      ) !== -1
                        ? PRICE_PRESETS.findIndex(
                            (p) => p.min === minPrice && p.max === maxPrice
                          )
                        : ""
                    }
                    onChange={(e) => {
                      const idx = parseInt(e.target.value, 10);
                      if (!isNaN(idx) && PRICE_PRESETS[idx]) {
                        setMinPrice(PRICE_PRESETS[idx].min);
                        setMaxPrice(PRICE_PRESETS[idx].max);
                      } else {
                        setMinPrice(undefined);
                        setMaxPrice(undefined);
                      }
                    }}
                  >
                    {PRICE_PRESETS.map((p, idx) => (
                      <option key={p.label} value={idx}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Khoảng diện tích */}
                <div className="filter-group">
                  <label htmlFor="room-area">Diện tích (m²)</label>
                  <select
                    id="room-area"
                    value={
                      AREA_PRESETS.findIndex(
                        (a) => a.min === minArea && a.max === maxArea
                      ) !== -1
                        ? AREA_PRESETS.findIndex(
                            (a) => a.min === minArea && a.max === maxArea
                          )
                        : ""
                    }
                    onChange={(e) => {
                      const idx = parseInt(e.target.value, 10);
                      if (!isNaN(idx) && AREA_PRESETS[idx]) {
                        setMinArea(AREA_PRESETS[idx].min);
                        setMaxArea(AREA_PRESETS[idx].max);
                      } else {
                        setMinArea(undefined);
                        setMaxArea(undefined);
                      }
                    }}
                  >
                    {AREA_PRESETS.map((a, idx) => (
                      <option key={a.label} value={idx}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sắp xếp */}
                <div className="filter-group">
                  <label htmlFor="room-sort">Sắp xếp theo</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <select
                      id="room-sort"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as RoomSearchRequest['sortBy'])}
                      style={{ flex: 1 }}
                    >
                      <option value="createdAt">Ngày đăng mới nhất</option>
                      <option value="price">Giá thuê</option>
                      <option value="area">Diện tích</option>
                      <option value="viewCount">Lượt xem nhiều</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setSortDirection(sortDirection === "asc" ? "desc" : "asc")}
                      title={sortDirection === "asc" ? "Tăng dần" : "Giảm dần"}
                      style={{ minHeight: 40, padding: "0 12px" }}
                    >
                      {sortDirection === "asc" ? "↑ Tăng" : "↓ Giảm"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Lọc Tiện ích (AND logic) */}
              <div style={{ marginTop: 20 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                  Tiện ích bắt buộc (Chọn nhiều - AND logic):
                </label>
                <div className="amenities-checkbox-grid">
                  {amenities.map((amenity) => {
                    const isChecked = selectedAmenityIds.includes(amenity.id);
                    return (
                      <label
                        key={amenity.id}
                        className={`amenity-checkbox-item ${isChecked ? "checked" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleAmenityToggle(amenity.id)}
                          style={{ cursor: "pointer" }}
                        />
                        <span className="amenity-label">{amenity.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 4. ACTIVE FILTERS PILLS (IF ANY) */}
        {activeFilterCount > 0 && !parsedQuery && (
          <div className="active-filters-bar">
            <span style={{ fontSize: 12, fontWeight: 600, color: "#738174" }}>
              Đang lọc theo:
            </span>
            {keyword && (
              <span className="active-filter-tag">
                Từ khóa: "{keyword}"
                <button type="button" onClick={() => setKeyword("")}>✕</button>
              </span>
            )}
            {selectedDistrict && (
              <span className="active-filter-tag">
                Quận: {selectedDistrict}
                <button type="button" onClick={() => setSelectedDistrict("")}>✕</button>
              </span>
            )}
            {(minPrice || maxPrice) && (
              <span className="active-filter-tag">
                Giá: {minPrice ? `${minPrice / 1000000}tr` : "0"} - {maxPrice ? `${maxPrice / 1000000}tr` : "∞"}
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice(undefined);
                    setMaxPrice(undefined);
                  }}
                >
                  ✕
                </button>
              </span>
            )}
            {(minArea || maxArea) && (
              <span className="active-filter-tag">
                Diện tích: {minArea ? `${minArea}m²` : "0"} - {maxArea ? `${maxArea}m²` : "∞"}
                <button
                  type="button"
                  onClick={() => {
                    setMinArea(undefined);
                    setMaxArea(undefined);
                  }}
                >
                  ✕
                </button>
              </span>
            )}
            {selectedAmenityIds.map((id) => {
              const a = amenities.find((item) => item.id === id);
              return (
                <span key={id} className="active-filter-tag">
                  {a?.name || `Tiện ích #${id}`}
                  <button type="button" onClick={() => handleAmenityToggle(id)}>✕</button>
                </span>
              );
            })}
            <button
              type="button"
              className="clear-filters-btn"
              onClick={handleResetFilters}
            >
              Xóa tất cả
            </button>
          </div>
        )}

        {/* 5. RESULTS HEADER */}
        <div className="result-header rooms-result-header" style={{ marginBottom: 16 }}>
          <strong role="status" aria-live="polite">
            {isLoading
              ? "Đang tìm kiếm phòng trọ..."
              : searchError ? "Chưa tải được kết quả tìm kiếm"
              : `${totalElements} phòng trọ phù hợp được tìm thấy`}
          </strong>
          {!isLoading && !searchError && rooms.length > 0 && <span>
            Hiển thị {pageNumber * pageSize + 1}–{pageNumber * pageSize + rooms.length} / {totalElements} phòng
          </span>}
        </div>

        {/* 6. ROOM CARDS GRID & EMPTY STATE */}
        {isLoading ? (
          <div role="status" aria-live="polite" style={{ textAlign: "center", padding: "80px 0" }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⚡</div>
            <p style={{ color: "#738174", fontWeight: 500 }}>Đang tải và lọc dữ liệu từ máy chủ...</p>
          </div>
        ) : searchError ? (
          <div className="rooms-search-error" role="alert">
            <h3>{activeNlpQuery ? 'Chưa thực hiện được tìm kiếm AI' : 'Không thể tải danh sách phòng'}</h3>
            <p>{searchError}</p>
            <div className="rooms-error-actions">
              <button type="button" className="btn btn-primary" onClick={() => {
                retry();
                if (catalogFailed) setCatalogAttempt(value => value + 1);
              }}>Thử lại tìm kiếm</button>
              {activeNlpQuery && <button type="button" className="btn btn-outline" onClick={handleClearAiSearch}>Dùng bộ lọc thông thường</button>}
            </div>
          </div>
        ) : (
          <>
            <div className="room-grid">
              {rooms.map((room) => (
                <RoomCard
                  room={room}
                  key={room.id}
                  initialFavorited={favoriteRoomIds.has(room.id)}
                  onFavoriteToggle={(id, favorited) => {
                    setFavorites((prev) => {
                      const next = new Set(prev.owner === owner ? prev.ids : []);
                      if (favorited) next.add(id);
                      else next.delete(id);
                      return { owner, ids: next };
                    });
                  }}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav className="rooms-pagination" aria-label="Phân trang phòng trọ">
                <button type="button" className="btn btn-outline" disabled={pageNumber === 0}
                  onClick={() => goToPage(pageNumber - 1)}>Trang trước</button>
                <div className="rooms-page-numbers">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, index) => {
                    const start = Math.max(0, Math.min(pageNumber - 2, totalPages - 5));
                    const page = start + index;
                    return <button key={page} type="button" className="rooms-page-number"
                      aria-label={`Trang ${page + 1}`} aria-current={page === pageNumber ? 'page' : undefined}
                      onClick={() => goToPage(page)}>{page + 1}</button>;
                  })}
                </div>
                <span className="rooms-page-indicator">Trang {pageNumber + 1} / {totalPages}</span>
                <button type="button" className="btn btn-outline" disabled={pageNumber + 1 >= totalPages}
                  onClick={() => goToPage(pageNumber + 1)}>Trang sau</button>
              </nav>
            )}

            {rooms.length === 0 && (
              <div className="empty-state" style={{ textAlign: "center", padding: "70px 20px" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>🏡</div>
                <h3 style={{ fontSize: 20, marginBottom: 8 }}>Không tìm thấy phòng trọ phù hợp</h3>
                <p style={{ color: "#738174", maxWidth: 450, margin: "0 auto 20px" }}>
                  Hãy thử nới lỏng các tiêu chí lọc giá, diện tích, hoặc thử tìm kiếm bằng câu tự nhiên khác.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleResetFilters}
                >
                  Đặt lại bộ lọc
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
