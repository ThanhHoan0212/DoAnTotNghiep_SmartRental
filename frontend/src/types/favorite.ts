export interface ToggleFavoriteResponse {
  roomId: string;
  isFavorited?: boolean;
  favorited?: boolean;
  message: string;
  totalFavorites: number;
}

export interface FavoriteStatusResponse {
  roomId: string;
  isFavorited?: boolean;
  favorited?: boolean;
  totalFavorites: number;
}

export interface SearchHistoryItem extends SaveSearchHistoryRequest {
  id: string;
  searchedAt: string;
}

export interface SaveSearchHistoryRequest {
  mode?: 'AI' | 'MANUAL';
  minArea?: number;
  maxArea?: number;
  amenityIds?: number[];
  excludedAmenityIds?: number[];
  sortBy?: 'createdAt' | 'price' | 'area' | 'viewCount';
  sortDirection?: 'asc' | 'desc';
  queryText?: string;
  district?: string;
  minPrice?: number;
  maxPrice?: number;
}
