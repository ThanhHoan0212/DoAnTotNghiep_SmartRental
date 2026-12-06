import { useState, useEffect } from "react";
import { Search, Sparkles, ArrowUpRight, Heart, MapPin } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import RoomCard from "../components/RoomCard";
import { roomService } from "../services/roomService";
import { favoriteService } from "../services/favoriteService";
import { aiService } from "../services/aiService";
import { useAuth } from "../hooks/useAuth";
import type { RoomSummary } from "../types/room";
import { getRecommendationPresentation, resolveHomeRecommendations, type HomeRecommendations } from "../utils/homeRecommendations";
import './HomePage.css';

interface FeaturedState {
  status: 'loading' | 'ready' | 'empty' | 'error';
  rooms: RoomSummary[];
}

type RecommendationState = Omit<HomeRecommendations, 'status'> & {
  owner: string;
  status: HomeRecommendations['status'] | 'loading';
};

export default function HomePage() {
  const [featured, setFeatured] = useState<FeaturedState>({ status: 'loading', rooms: [] });
  const [featuredAttempt, setFeaturedAttempt] = useState(0);
  const [recommendationAttempt, setRecommendationAttempt] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const navigate = useNavigate();

  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  const owner = user?.id || 'guest';
  const [recommendations, setRecommendations] = useState<RecommendationState>({ owner, status: 'loading', rooms: [], strategy: '', reasons: {} });
  const [favorites, setFavorites] = useState<{ owner: string; ids: Set<string> }>({ owner, ids: new Set() });
  const favoriteRoomIds = favorites.owner === owner ? favorites.ids : new Set<string>();
  const recommendationsLoading = authLoading || recommendations.owner !== owner || recommendations.status === 'loading';
  const hasAiRecs = !recommendationsLoading && recommendations.status === 'ready';
  const recommendationPresentation = getRecommendationPresentation(recommendations.strategy);

  useEffect(() => {
    let active = true;
    roomService.getApprovedRooms({ size: 4 })
      .then((res) => {
        if (active) setFeatured({ rooms: res.content, status: res.content.length ? 'ready' : 'empty' });
      })
      .catch(() => {
        if (active) setFeatured({ rooms: [], status: 'error' });
      });
    return () => { active = false; };
  }, [featuredAttempt]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    aiService.getRecommendations(4)
      .then(response => resolveHomeRecommendations(response, async page => {
        if (!active) return { content: [], pageNumber: page, pageSize: 100, totalElements: 0, totalPages: 0, isLast: true };
        return roomService.getApprovedRooms({ page, size: 100 });
      }))
      .then(result => { if (active) setRecommendations({ ...result, owner }); })
      .catch(() => { if (active) setRecommendations({ owner, status: 'unavailable', rooms: [], strategy: '', reasons: {} }); });
    return () => { active = false; };
  }, [owner, authLoading, recommendationAttempt]);

  useEffect(() => {
    let active = true;
    if (isAuthenticated) {
      favoriteService.getMyFavoriteRoomIds()
        .then((ids) => { if (active) setFavorites({ owner, ids: new Set(ids) }); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [isAuthenticated, owner]);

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
      navigate(`/rooms?q=${encodeURIComponent(searchInput.trim())}`);
    } else {
      navigate('/rooms');
    }
  };

  return (
    <>
      <section className="hero"><div className="container home-hero-layout">
        <div className="container hero-content">
          <span className="hero-badge">Tìm phòng thông minh</span>

          <h1>
            Tìm phòng trọ
            <br />
            phù hợp với bạn
          </h1>

          <p>
            Khám phá hàng ngàn phòng trọ chất lượng với thông tin minh bạch,
            hình ảnh thực tế và tích hợp AI hỗ trợ tìm kiếm tối ưu.
          </p>

          <form onSubmit={handleSearchSubmit} className="search-box">
            <Search size={21} />

            <input
              type="text"
              aria-label="Tìm phòng theo từ khóa"
              placeholder="Nhập tên phòng, địa chỉ hoặc từ khóa…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />

            <button type="submit" className="btn btn-primary search-button">
              Tìm kiếm
            </button>
          </form>

          <div className="popular-search">
            <span>Phổ biến:</span>
            <Link to="/rooms?district=Bình Thạnh">Bình Thạnh</Link>
            <Link to="/rooms?district=Quận 1">Quận 1</Link>
            <Link to="/rooms?district=Thủ Đức">Thủ Đức</Link>
            <Link to="/rooms?district=Gò Vấp">Gò Vấp</Link>
          </div>
        </div>
        <div className="home-hero-visual">
          <img src="https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1000&q=85" alt="Không gian căn hộ sáng thoáng với khu vực sinh hoạt và phòng ngủ" fetchPriority="high" />
          <Link to="/rooms" className="home-hero-card"><span className="home-hero-icon"><MapPin size={22} /></span><span><small>BẮT ĐẦU TÌM KIẾM</small><strong>Nơi ở tiếp theo của bạn</strong></span><ArrowUpRight size={20} /></Link>
          <Link to="/favorites" className="home-hero-save"><Heart size={17} /> Phòng bạn yêu thích</Link>
        </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-heading">
            <div>
              <span className="section-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color="#2563eb" /> {hasAiRecs ? recommendationPresentation.label : 'Khám phá phòng trọ'}
              </span>
              <h2>{hasAiRecs ? recommendationPresentation.heading : 'Phòng trọ nổi bật'}</h2>
            </div>

            <div className="home-recommendation-actions">
              {hasAiRecs && <button type="button" className="btn btn-outline" onClick={retryRecommendations}>Làm mới gợi ý</button>}
              <Link to="/rooms" className="view-all">Xem tất cả →</Link>
            </div>
          </div>

          {hasAiRecs && <p className="home-recommendation-description">{recommendationPresentation.description}</p>}

          {!hasAiRecs && (
            <div className="home-room-notice" role="status" aria-live="polite">
              <p>{recommendationsLoading ? 'Đang tải gợi ý AI…' : recommendations.status === 'unavailable'
                ? 'Gợi ý AI hiện chưa khả dụng. Bạn vẫn có thể khám phá các phòng nổi bật bên dưới.'
                : recommendations.status === 'unmatched'
                  ? 'Các phòng AI đề xuất hiện không còn trong danh sách công khai. Bạn có thể xem các phòng nổi bật bên dưới.'
                  : 'Chưa có gợi ý AI phù hợp. Bạn có thể khám phá các phòng nổi bật bên dưới.'}</p>
              {!recommendationsLoading && <button type="button" className="btn btn-outline" onClick={retryRecommendations}>Thử lại gợi ý AI</button>}
            </div>
          )}
          {!hasAiRecs && featured.status === 'loading' && <div className="home-room-state" role="status">Đang tải danh sách phòng…</div>}
          {!hasAiRecs && featured.status === 'error' && <div className="home-room-state home-room-state-error" role="alert"><p>Không tải được danh sách phòng. Vui lòng kiểm tra kết nối và thử lại.</p><button type="button" className="btn btn-primary" onClick={retryFeatured}>Thử lại tải phòng</button></div>}
          {!hasAiRecs && featured.status === 'empty' && <div className="home-room-state" role="status"><p>Chưa có phòng nào được đăng công khai.</p><button type="button" className="btn btn-outline" onClick={retryFeatured}>Tải lại danh sách</button></div>}
          <div className="room-grid">
            {(hasAiRecs ? recommendations.rooms : featured.rooms).map((room) => (
              <div key={room.id} className={hasAiRecs ? 'home-recommended-room' : undefined}>
                <RoomCard
                  room={room}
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
                {hasAiRecs && <p className="home-recommendation-reason"><Sparkles size={15} aria-hidden="true" />
                  <span>{recommendations.reasons[room.id] || 'Phòng đang còn trống trong danh mục hiện tại. Xem chi tiết để cân nhắc mức giá và tiện ích.'}</span>
                </p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="area-section">
        <div className="container">
          <div className="section-heading">
            <div>
              <span className="section-label">Khám phá</span>
              <h2>Tìm phòng theo khu vực</h2>
            </div>
          </div>

          <div className="area-grid">
            {["Bình Thạnh", "Quận 1", "Thủ Đức", "Gò Vấp"].map((area) => (
              <Link to={`/rooms?district=${encodeURIComponent(area)}`} className="area-card" key={area}>
                <h3>{area}</h3>
                <p>Khám phá phòng trọ</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
