import type { PlayerErrorCode, PlayerProfile } from './contract.js';

export type PlayerComputeRequest =
  | { type: 'compute'; id: number; uid: string; format: string | null; payload: ArrayBuffer }
  | { type: 'cancel'; id: number };

export type PlayerComputeReply =
  | { type: 'profile'; id: number; profile: PlayerProfile }
  | { type: 'error'; id: number; code: PlayerErrorCode };
