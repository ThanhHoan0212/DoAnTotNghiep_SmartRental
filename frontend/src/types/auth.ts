export type Role = 'TENANT' | 'LANDLORD' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'BANNED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  avatarUrl?: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
  isIdentityVerified?: boolean;
  idCardNumber?: string;
  idCardName?: string;
  ekycConfidenceScore?: number;
  ekycVerifiedAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: User;
}

export interface TokenRefreshResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
}

export interface SendLoginOtpRequest {
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  otpCode: string;
}

export interface SendRegisterOtpRequest {
  email: string;
  phone?: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  role?: Role;
  otpCode: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface UpdateUserRequest {
  fullName?: string;
  phone?: string;
  avatarUrl?: string;
}

export interface SendChangePasswordOtpRequest {
  oldPassword: string;
}

export interface ChangePasswordRequest {
  oldPassword: string;
  newPassword: string;
  otpCode: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  token: string;
  newPassword: string;
}
