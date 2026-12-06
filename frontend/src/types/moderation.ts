import type { FraudCheckResponse } from './ai';
import type { RoomStatus } from './room';

export interface RoomModeration {
  roomId: string;
  version: number;
  status: RoomStatus;
  aiStatus: 'NOT_CHECKED' | 'CHECKED' | 'UNAVAILABLE';
  assessment: FraudCheckResponse | null;
  aiCheckedAt: string | null;
  publisherResult?: {
    title: string; message: string; reason: string | null; updatedAt: string | null;
    nextStep: string; canEdit: boolean; canResubmit: boolean;
  };
  history: {
    id: string; actorName: string; action: string; fromStatus: RoomStatus | null;
    toStatus: RoomStatus; reason: string; version: number; createdAt: string;
    aiStatus: string; assessment: FraudCheckResponse | null;
  }[];
}
