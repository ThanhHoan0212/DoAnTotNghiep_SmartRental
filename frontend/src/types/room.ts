import type { User } from './auth';

export type RoomStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN' | 'RESERVED' | 'RENTED';

export interface RoomRentalPeriod {
  startDate: string;
  endDate: string;
  agreedEndDate?: string | null;
  activatedAt?: string | null;
}

export interface Amenity {
  active?: boolean;
  aliases?: string[];
  id: number;
  name: string;
  icon?: string;
}

export interface RoomImage {
  id: string;
  imageUrl: string;
  isPrimary: boolean;
}

export interface RoomImageRequest {
  imageUrl: string;
  isPrimary?: boolean;
}

export interface RoomSummary {
  rentalPeriod?: RoomRentalPeriod;
  id: string;
  title: string;
  price: number;
  area: number;
  address: string;
  ward?: string;
  district: string;
  city: string;
  latitude?: number;
  longitude?: number;
  primaryImageUrl?: string;
  status: RoomStatus;
  viewCount: number;
  createdAt: string;
}

export interface RentalRequestState {
  id: string;
  status: import('./contract').ContractStatus;
  createdAt: string;
  retryAt?: string | null;
}

export interface RoomDetail {
  rentalPeriod?: RoomRentalPeriod;
  myRentalRequest?: RentalRequestState | null;
  id: string;
  landlord: User;
  title: string;
  description?: string;
  price: number;
  area: number;
  address: string;
  ward?: string;
  district: string;
  city: string;
  latitude?: number;
  longitude?: number;
  status: RoomStatus;
  viewCount: number;
  images: RoomImage[];
  amenities: Amenity[];
  createdAt: string;
  updatedAt: string;
}

export type Room = RoomDetail;

export interface CreateRoomRequest {
  title: string;
  description?: string;
  price: number;
  area: number;
  address: string;
  ward?: string;
  district: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  amenityIds?: number[];
  images?: RoomImageRequest[];
}

export interface UpdateRoomRequest extends Partial<CreateRoomRequest> {
  status?: RoomStatus;
}

export interface RoomSearchRequest {
  roomIds?: string[];
  districts?: string[];
  amenityIdGroups?: number[][];
  keyword?: string;
  district?: string;
  ward?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  amenityIds?: number[];
  excludedAmenityIds?: number[];
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
  sortBy?: 'createdAt' | 'price' | 'area' | 'viewCount';
  sortDirection?: 'asc' | 'desc';
  page?: number;
  size?: number;
}

export interface ParsedQueryResponse {
  originalQuery?: string;
  keyword?: string;
  district?: string;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  districts?: string[];
  amenityGroups?: string[][];
  detectedAmenities?: string[];
  amenityIds?: number[];
  excludedAmenities?: string[];
  excludedAmenityIds?: number[];
  source?: 'AI_SERVICE' | 'RULE_BASED_FALLBACK' | string;
}

export interface NlpSearchResponse {
  appliedFilters?: RoomSearchRequest;
  parsedQuery: ParsedQueryResponse;
  results: {
    content: RoomSummary[];
    pageNumber: number;
    pageSize: number;
    totalElements: number;
    totalPages: number;
    isLast: boolean;
  };
}

export interface DistrictCountResponse {
  district: string;
  count: number;
}
