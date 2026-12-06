export type Role = 'TENANT' | 'LANDLORD' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  avatarUrl?: string;
  role: Role;
  isIdentityVerified?: boolean;
}

export interface RoomSummary {
  id: string;
  title: string;
  price: number;
  area: number;
  address: string;
  district: string;
  city: string;
  primaryImageUrl?: string;
  status: string;
  viewCount: number;
  createdAt: string;
}

export interface RoomDetail extends RoomSummary {
  description?: string;
  ward?: string;
  latitude?: number;
  longitude?: number;
  images: { id: string; imageUrl: string; isPrimary: boolean }[];
  amenities: { id: number; name: string; icon?: string }[];
  landlord: User;
}

export interface PageResponse<T> {
  content: T[];
  pageNumber: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  isLast: boolean;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface NlpSearchResponse {
  parsedQuery?: { district?: string; maxPrice?: number; detectedAmenities?: string[]; [key: string]: unknown };
  results?: { content: RoomSummary[]; pageNumber: number; pageSize: number; totalElements: number; totalPages: number; isLast: boolean };
}

export interface ChatConversation {
  id: string;
  roomId: string;
  roomTitle: string;
  otherUserId: string;
  otherUserName: string;
  otherUserAvatarUrl?: string;
  otherUserRole?: string;
  otherUserIdentityVerified?: boolean;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  content: string;
  sentAt: string;
  hasImage?: boolean;
  hasVideo?: boolean;
  recalled?: boolean;
}

export interface Contract {
  id: string;
  contractCode?: string;
  roomId: string;
  roomTitle: string;
  roomAddress?: string;
  primaryImageUrl?: string;
  tenantName?: string;
  landlordName?: string;
  startDate: string;
  endDate: string;
  monthlyRent: number;
  depositAmount: number;
  status: string;
  terms?: string;
  createdAt: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}
