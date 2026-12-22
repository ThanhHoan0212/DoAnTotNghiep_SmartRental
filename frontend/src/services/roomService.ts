import { api } from './api';
import { getRoomViewerId } from '../utils/roomViews';
import type {
  Amenity, RoomSearchRequest,
  CreateRoomRequest,
  RoomDetail,
  RoomSummary,
  UpdateRoomRequest,
} from '../types/room';

export interface PageResponse<T> {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  isLast: boolean;
}

export const roomService = {
  /**
   * Lấy danh sách phòng trọ đã duyệt kèm lọc & phân trang
   */
  async getApprovedRooms(params: {
    page?: number;
    size?: number;
    district?: string;
    minPrice?: number;
    maxPrice?: number;
    amenityId?: number;
  } = {}): Promise<PageResponse<RoomSummary>> {
    const searchParams = new URLSearchParams();
    if (params.page !== undefined) searchParams.append('page', params.page.toString());
    if (params.size !== undefined) searchParams.append('size', params.size.toString());
    if (params.district) searchParams.append('district', params.district);
    if (params.minPrice) searchParams.append('minPrice', params.minPrice.toString());
    if (params.maxPrice) searchParams.append('maxPrice', params.maxPrice.toString());
    if (params.amenityId) searchParams.append('amenityId', params.amenityId.toString());

    const queryString = searchParams.toString();
    const endpoint = queryString ? `/rooms?${queryString}` : '/rooms';
    const res = await api.get<PageResponse<RoomSummary>>(endpoint);
    return res.data;
  },

  /**
   * Chỉ đọc chi tiết; tải form sửa hoặc xem trước không làm tăng lượt xem.
   */
  async getRoomDetail(id: string): Promise<RoomDetail> {
    const res = await api.get<RoomDetail>(`/rooms/${id}`);
    return res.data;
  },

  async recordView(id: string): Promise<{ roomId: string; viewCount: number; counted: boolean; reason: string }> {
    const res = await api.post<{ roomId: string; viewCount: number; counted: boolean; reason: string }>(
      `/rooms/${id}/views`, { visitorId: getRoomViewerId() },
    );
    return res.data;
  },

  /**
   * Đăng tin phòng trọ mới (chỉ dành cho chủ nhà đã xác thực danh tính)
   */
  async createRoom(data: CreateRoomRequest): Promise<RoomDetail> {
    const res = await api.post<RoomDetail>('/rooms', data);
    return res.data;
  },

  /**
   * Cập nhật thông tin tin đăng
   */
  async updateRoom(id: string, data: UpdateRoomRequest): Promise<RoomDetail> {
    const res = await api.put<RoomDetail>(`/rooms/${id}`, data);
    return res.data;
  },

  /**
   * Xóa tin đăng
   */
  async deleteRoom(id: string): Promise<void> {
    await api.delete<void>(`/rooms/${id}`);
  },

  /**
   * Lấy danh sách tin đăng của chủ nhà đang đăng nhập
   */
  async getMyRooms(params: {
    page?: number;
    size?: number;
    status?: string;
  } = {}): Promise<PageResponse<RoomSummary>> {
    const searchParams = new URLSearchParams();
    if (params.page !== undefined) searchParams.append('page', params.page.toString());
    if (params.size !== undefined) searchParams.append('size', params.size.toString());
    if (params.status) searchParams.append('status', params.status);

    const queryString = searchParams.toString();
    const endpoint = queryString ? `/rooms/my-rooms?${queryString}` : '/rooms/my-rooms';
    const res = await api.get<PageResponse<RoomSummary>>(endpoint);
    return res.data;
  },

  /**
   * Lấy danh mục tất cả các tiện ích
   */
  async getAllAmenities(): Promise<Amenity[]> {
    const res = await api.get<Amenity[]>('/amenities');
    return res.data;
  },

  /**
   * Tìm kiếm phòng trọ đa tiêu chí nâng cao (POST /rooms/search)
   */
  async searchRooms(params: import('../types/room').RoomSearchRequest): Promise<PageResponse<RoomSummary>> {
    const res = await api.post<PageResponse<RoomSummary>>('/rooms/search', params);
    return res.data;
  },

  /**
   * Tìm kiếm thông minh bằng ngôn ngữ tự nhiên (POST /rooms/search/nlp)
   */
  async searchByNlp(queryText: string, page = 0, size = 10, sort?: Pick<RoomSearchRequest, 'sortBy' | 'sortDirection'>): Promise<import('../types/room').NlpSearchResponse> {
    const res = await api.post<import('../types/room').NlpSearchResponse>('/rooms/search/nlp', {
      queryText,
      ...sort,
      page,
      size,
    });
    return res.data;
  },

  /**
   * Thống kê số lượng phòng theo quận/huyện (GET /rooms/districts-summary)
   */
  async getDistrictRoomCounts(): Promise<import('../types/room').DistrictCountResponse[]> {
    const res = await api.get<import('../types/room').DistrictCountResponse[]>('/rooms/districts-summary');
    return res.data;
  },

  /**
   * Phân tích câu tìm kiếm tự nhiên (GET /rooms/search/parse)
   */
  async parseQuery(query: string): Promise<import('../types/room').ParsedQueryResponse> {
    const res = await api.get<import('../types/room').ParsedQueryResponse>(
      `/rooms/search/parse?query=${encodeURIComponent(query)}`
    );
    return res.data;
  },
};
