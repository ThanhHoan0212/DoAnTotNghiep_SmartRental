export interface FraudCheckRequest {
  title: string;
  description: string;
  price: number;
  area: number;
  district: string;
  address: string;
  image_urls?: string[];
  landlord_id?: number;
  room_type?: string;
}

export interface FraudCheckResponse {
  fraud_score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | string;
  is_fraud: boolean;
  recommendation?: string;
  reasons: string[];
  details?: Record<string, unknown>;
}

export interface RecommendationItem {
  room_id: string | number;
  score: number;
  reason?: string;
  match_factors?: Record<string, unknown>;
}

export interface RecommendationResponse {
  user_id: string | number;
  recommended_room_ids?: Array<string | number>;
  items?: RecommendationItem[];
  recommendations?: RecommendationItem[];
  strategy: string;
}

export interface PersonalizedRecommendRequest {
  user_id?: string | number;
  viewed_room_ids?: Array<string | number>;
  favorite_room_ids?: Array<string | number>;
  preferred_district?: string;
  preferred_max_price?: number;
  preferred_districts?: string[];
  target_room_id?: string | number;
  limit?: number;
}

export interface ChatbotContext {
  room_id?: string | number;
  district?: string;
  current_page?: string;
}

export interface ChatbotRequest {
  session_id: string;
  message: string;
  user_id?: string | number;
  context?: ChatbotContext;
}

export interface SuggestedRoom {
  room_id: string | number;
  title: string;
  price: number;
  district: string;
}

export interface ChatbotResponse {
  reply: string;
  intent: string;
  confidence: number;
  suggested_rooms?: Array<number | SuggestedRoom>;
  sources?: ChatbotSource[];
  follow_up_questions?: string[];
}

export interface ChatbotSource {
  title: string;
  url: string;
  verified_at: string;
  effective_from?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  intent?: string;
  suggestedRooms?: Array<number | SuggestedRoom>;
  sources?: ChatbotSource[];
  followUps?: string[];
}

export interface PricePredictionResponse {
  price_history?: { month: string; avg_price: number }[];
  reference_area?: number | null;
  data_source?: string;
  observed_month?: string;
  comparison_month?: string;
  comparison_price?: number;
  forecast_horizon_months?: number;
  forecast_month?: string;
  district: string;
  room_type: string;
  current_avg_price: number;
  predicted_next_month: number;
  trend: 'increasing' | 'decreasing' | 'stable';
  confidence_interval: [number, number] | [];
  change_percentage: number;
  factors: string[];
}

export type RentalFurnishing = 'UNKNOWN' | 'NONE' | 'BASIC' | 'FULL';

export interface RentalPriceEstimateRequest {
  city: string;
  district: string;
  ward?: string;
  area: number;
  furnishing: RentalFurnishing;
  amenityIds: number[];
  excludedRoomId?: string;
}

export interface RentalPriceEstimate {
  estimatedPrice: number | null;
  lowPrice: number | null;
  highPrice: number | null;
  sampleCount: number;
  sameWardCount: number;
  knownFurnishingCount: number;
  amenityMatchCount: number;
  examples?: RentalPriceExample[];
}

export interface RentalPriceExample {
  id: string;
  title: string;
  ward?: string | null;
  area: number;
  price: number;
  adjustedPrice: number;
  matchedAmenities: number;
}

export interface DistrictOverview {
  district: string;
  forecast_month?: string;
  predicted_next_month?: number;
  avg_price: number;
  min_price: number;
  max_price: number;
  avg_price_per_m2: number;
  trend: string;
  sample_count: number;
}

export interface MarketOverviewResponse {
  data_source?: string;
  overall_market_trend?: string;
  districts: DistrictOverview[];
  generated_at: string;
}
