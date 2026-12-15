import { useState, useEffect } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, MapPin, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import RoomCard from "../components/RoomCard";
import { roomService } from "../services/roomService";
import { useFavoriteRoomIds } from "../hooks/useFavoriteRoomIds";
import { aiService } from "../services/aiService";
import { useAuth } from "../hooks/useAuth";
import type { DistrictCountResponse, RoomSummary } from "../types/room";
import { watchRoomList } from "../utils/roomLists";
import type { RecommendationResponse } from "../types/ai";
import { getRecommendationPresentation, getRecommendedRoomIds, resolveHomeRecommendations, type HomeRecommendations } from "../utils/homeRecommendations";
import '../components/RoomResults.css';
import './HomePage.css';

interface FeaturedState {
  status: 'loading' | 'ready' | 'empty' | 'error';
  rooms: RoomSummary[];
  total?: number;
}

type RecommendationState = Omit<HomeRecommendations, 'status'> & {
  owner: string;
  status: HomeRecommendations['status'] | 'loading';
};

const quickSearches = ['Dưới 3 triệu', 'Có máy lạnh', 'Có ban công'];

function HomeDistricts() {
  const [districts, setDistricts] = useState<DistrictCountResponse[] | null>([]);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => watchRoomList(
    () => roomService.getDistrictRoomCounts(),
    items => setDistricts(items.filter(item => item.district?.trim() && item.count > 0)),
    () => setDistricts(null),
  ), [attempt]);

  if (!districts?.length) {
    return districts === null ? (
      <div className="home-district-fallback">
        <Link to="/rooms">Xem tất cả khu vực <ArrowRight size={16} aria-hidden="true" /></Link>
        <button type="button" className="btn btn-outline" onClick={() => setAttempt(value => value + 1)}>Tải lại khu vực</button>
      </div>
    ) : null;
  }

  return (
    <section className="home-section" aria-labelledby="home-areas-title">
      <div className="home-section-heading">
        <h2 id="home-areas-title">Tìm phòng theo khu vực</h2>
        {districts.length > 8 && (
          <button type="button" className="home-more" aria-controls="home-districts" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? 'Thu gọn' : 'Xem thêm'}</button>
        )}
      </div>
      <div className="home-districts" id="home-districts">
        {(expanded ? districts : districts.slice(0, 8)).map(({ district, count }) => (
          <Link to={`/rooms?district=${encodeURIComponent(district)}`} key={district}>
            <MapPin size={20} aria-hidden="true" />
            <span>{district}<small>{count} phòng trống</small></span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function HomeShowcase({ rooms }: { rooms: RoomSummary[] }) {
  const [currentId, setCurrentId] = useState('');
  const [broken, setBroken] = useState<string[]>([]);
  const slides = rooms.filter(room => room.primaryImageUrl && !broken.includes(room.primaryImageUrl));
  const index = Math.max(0, slides.findIndex(room => room.id === currentId));
  const room = slides[index];
  if (!room) return null;

  const step = (offset: number) => setCurrentId(slides[(index + offset + slides.length) % slides.length].id);
  return (
    <div className="home-showcase" role="group" aria-label="Phòng còn trống">
      <img key={room.primaryImageUrl} src={room.primaryImageUrl} alt={room.title} fetchPriority="high"
        onError={event => {
          const failed = event.currentTarget.getAttribute('src');
          if (failed) setBroken(previous => [...previous, failed]);
        }} />
      <div className="home-photo-tools">
        <div aria-live="polite" aria-atomic="true">
          <Link to={`/rooms/${room.id}`} title={room.title}>
            <span><MapPin size={16} aria-hidden="true" />{room.district || room.city || 'Xem phòng'} · {room.area} m²</span>
            <strong>{room.price.toLocaleString('vi-VN')} đ<small>/tháng</small><ArrowUpRight size={17} aria-hidden="true" /></strong>
          </Link>
        </div>
        {slides.length > 1 && <>
          <button type="button" aria-label="Phòng trước" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
          <button type="button" aria-label="Phòng tiếp theo" onClick={() => step(1)}><ChevronRight size={20} /></button>
        </>}
      </div>
    </div>
  );
}

type HomePageProps = { assistantSlot?: (node: HTMLDivElement | null) => void };

export default function HomePage({ assistantSlot }: HomePageProps) {
  const [featured, setFeatured] = useState<FeaturedState>({ status: 'loading', rooms: [] });
  const [featuredAttempt, setFeaturedAttempt] = useState(0);
  const [recommendationAttempt, setRecommendationAttempt] = useState(0);
  const [smartSearch, setSmartSearch] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const navigate = useNavigate();

  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  const owner = user?.id || 'guest';
  const [recommendations, setRecommendations] = useState<RecommendationState>({ owner, status: 'loading', rooms: [], strategy: '', reasons: {} });
  const { favoriteRoomIds, updateFavorite } = useFavoriteRoomIds(isAuthenticated ? owner : undefined);
  const recommendationsLoading = authLoading || recommendations.owner !== owner || recommendations.status === 'loading';
  const hasAiRecs = !recommendationsLoading && recommendations.status === 'ready';
  const recommendationPresentation = getRecommendationPresentation(recommendations.strategy);

  useEffect(() => watchRoomList(
    () => roomService.getApprovedRooms({ size: 4 }),
    res => {
      const rooms = res.content.filter(room => room.status === 'APPROVED');
      setFeatured({ rooms, status: rooms.length ? 'ready' : 'empty',
        total: res.totalElements - (res.content.length - rooms.length) });
    },
    () => setFeatured({ rooms: [], status: 'error' }),
  ), [featuredAttempt]);

  useEffect(() => {
    if (authLoading) return;
    // Keep the original ranking while checking only the suggested rooms for availability.
    let ranking: RecommendationResponse | undefined;
    return watchRoomList(
      async () => {
        ranking ??= await aiService.getRecommendations(4);
        const roomIds = getRecommendedRoomIds(ranking);
        return resolveHomeRecommendations(ranking, page =>
          roomService.searchRooms({ roomIds, city: '', page, size: roomIds.length }));
      },
      result => setRecommendations({ ...result, owner }),
      () => setRecommendations({ owner, status: 'unavailable', rooms: [], strategy: '', reasons: {} }),
    );
  }, [owner, authLoading, recommendationAttempt]);

  const retryFeatured = () => {
    setFeatured({ status: 'loading', rooms: [] });
    setFeaturedAttempt(attempt => attempt + 1);
  };
  const retryRecommendations = () => {
    setRecommendations({ owner, status: 'loading', rooms: [], strategy: '', reasons: {} });
    setRecommendationAttempt(attempt => attempt + 1);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      navigate(`/rooms?${smartSearch ? "ai" : "q"}=${encodeURIComponent(searchInput.trim())}`);
    } else {
      navigate('/rooms');
    }
  };

  const listingRooms = hasAiRecs ? recommendations.rooms : featured.rooms;
  const showReasons = hasAiRecs && ['recent_search', 'content_based'].includes(recommendations.strategy);
  const refreshLabel = recommendationsLoading ? 'Đang tải gợi ý' : hasAiRecs ? 'Làm mới gợi ý' : 'Gợi ý cho tôi';

  return (
    <main className="home-page">
      <div className="container">
        <section className="home-banner" aria-labelledby="home-title">
          <div className="home-intro">
            <div className="home-banner-top">
              <Link to="/rooms" className="home-available">
                {featured.status === 'ready' && !!featured.total ? `${featured.total} phòng còn trống` : 'Khám phá phòng trọ'}
              </Link>
              <div className="home-assistant" ref={assistantSlot} />
            </div>
            <h1 id="home-title">Tìm phòng trọ ưng ý</h1>
            <form role="search" onSubmit={handleSearchSubmit}>
              <div className="home-modes" role="group" aria-label="Cách tìm phòng">
                <button type="button" aria-pressed={smartSearch} onClick={() => setSmartSearch(true)}>
                  <Sparkles size={17} aria-hidden="true" />Tìm bằng AI
                </button>
                <button type="button" aria-pressed={!smartSearch} onClick={() => setSmartSearch(false)}>
                  <MapPin size={17} aria-hidden="true" />Tên hoặc địa chỉ
                </button>
              </div>
              <div className="home-search">
                <input type="text" aria-label="Tìm phòng" enterKeyHint="search"
                  placeholder={smartSearch ? 'Gò Vấp dưới 2,5 triệu, có máy lạnh' : 'Nhập tên phòng hoặc địa chỉ'}
                  value={searchInput} onChange={e => setSearchInput(e.target.value)} />
                {searchInput && <button type="button" className="home-erase" aria-label="Xóa nội dung tìm kiếm"
                  onClick={() => setSearchInput('')}><X size={18} aria-hidden="true" /></button>}
                <button type="submit" className="btn btn-primary" aria-label="Tìm phòng">
                  <Search size={19} aria-hidden="true" /><span>Tìm phòng</span>
                </button>
              </div>
            </form>
            <div className="home-shortcuts" role="group" aria-label="Tìm nhanh">
              {quickSearches.map(text => (
                <Link key={text} to={`/rooms?ai=${encodeURIComponent('Phòng ' + text.toLocaleLowerCase('vi-VN'))}`}>{text}</Link>
              ))}
            </div>
          </div>
          <HomeShowcase rooms={featured.rooms} />
        </section>

        <section className="home-section" aria-labelledby="home-rooms-title">
          <div className="home-section-heading">
            <h2 id="home-rooms-title">{hasAiRecs ? recommendationPresentation.heading : 'Phòng trọ nổi bật'}</h2>
            <button type="button" className="home-refresh" title={refreshLabel} aria-label={refreshLabel}
              disabled={recommendationsLoading} onClick={retryRecommendations}>
              <RefreshCw size={17} aria-hidden="true" /><span>{refreshLabel}</span>
            </button>
            <Link to="/rooms" className="home-more">Xem tất cả <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>

          {hasAiRecs && <p className="home-recommendation-description">{recommendationPresentation.description}</p>}
          {!hasAiRecs && !recommendationsLoading && recommendationAttempt > 0 && <p className="home-recommendation-description" role="status">
            {recommendations.status === 'unavailable' ? 'Chưa tải được gợi ý. Bạn có thể xem các phòng bên dưới hoặc thử lại.' : 'Chưa có gợi ý phù hợp. Bạn có thể tìm thêm theo khu vực và mức giá.'}
          </p>}
          {!hasAiRecs && featured.status === 'loading' && <div className="home-room-state" role="status">Đang tải danh sách phòng…</div>}
          {!hasAiRecs && featured.status === 'error' && <div className="home-room-state home-room-state-error" role="alert">
            <p>Không tải được danh sách phòng. Vui lòng kiểm tra kết nối và thử lại.</p>
            <button type="button" className="btn btn-primary" onClick={retryFeatured}>Thử lại tải phòng</button>
          </div>}
          {!hasAiRecs && featured.status === 'empty' && <div className="home-room-state" role="status">
            <p>Chưa có phòng nào được đăng công khai.</p>
            <button type="button" className="btn btn-outline" onClick={retryFeatured}>Tải lại danh sách</button>
          </div>}
          <div className="home-listings room-results room-results-grid">
            {listingRooms.map(room => (
              <div key={`${owner}:${room.id}`} className="home-suggestion">
                <RoomCard room={room} variant="search" initialFavorited={favoriteRoomIds.has(room.id)} onFavoriteToggle={updateFavorite} />
                {showReasons && recommendations.reasons[room.id] && (
                  <details className="home-room-reason">
                    <summary><Sparkles size={15} aria-hidden="true" />Vì sao có gợi ý này?<ChevronDown size={16} aria-hidden="true" /></summary>
                    <p>{recommendations.reasons[room.id]}</p>
                  </details>
                )}
              </div>
            ))}
          </div>
        </section>

        <HomeDistricts />
      </div>
    </main>
  );
}
