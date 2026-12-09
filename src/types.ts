export type OrchardMode = 'overhead' | 'wingsweep' | 'crossbody';

export type ReachSensitivity = 'low' | 'normal' | 'high';

export type GameState = 'ready' | 'countdown' | 'playing' | 'completed';

export type CollectibleKind = 'apple' | 'peach' | 'blossom' | 'starfruit' | 'crow';

export interface HandCursor {
  x: number; // 0..1 normalized screen X
  y: number; // 0..1 normalized screen Y
  visible: boolean;
  shoulderAngleDeg: number; // 0..180 shoulder elevation
  elbowAngleDeg: number; // 0..180 elbow extension
}

export interface OrchardTarget {
  id: string;
  kind: CollectibleKind;
  side: 'left' | 'right' | 'center';
  x: number; // 0..1
  y: number; // 0..1
  radius: number;
  value: number;
  /** Used in crossbody mode: destination basket side */
  basketSide?: 'left' | 'right';
  basketX?: number;
  basketY?: number;
  /** Which hand is currently carrying this fruit (crossbody mode) */
  carriedBy?: 'left' | 'right' | null;
}

export interface HarvestRecord {
  id: number;
  mode: OrchardMode;
  hand: 'left' | 'right';
  shoulderAngleDeg: number;
  elbowAngleDeg: number;
  timestamp: number;
}

export interface OrchardTelemetry {
  mode: OrchardMode;
  leftHand: HandCursor;
  rightHand: HandCursor;
  activeTarget: OrchardTarget;
  peakLeftShoulderDeg: number;
  peakRightShoulderDeg: number;
  symmetryBalance: number;
  fruitsCollected: number;
  targetGoal: number;
  totalScore: number;
  streak: number;
  feedbackMessage: string;
  isTrackingValid: boolean;
  reps: HarvestRecord[];
}

export interface StoredOrchardData {
  lastSessionDate: string;
  mode: OrchardMode;
  fruitsCollected: number;
  peakLeftShoulderDeg: number;
  peakRightShoulderDeg: number;
  symmetryBalance: number;
  totalScore: number;
}

export interface FloatingScorePopup {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  createdAt: number;
}
