export type ArmGameId = 'front' | 'sides' | 'clockwise' | 'anticlockwise';

export type ReachSensitivity = 'low' | 'normal' | 'high';

export type GameState = 'ready' | 'countdown' | 'playing' | 'completed';

export interface HandCursor {
  x: number; // 0..1 normalized screen X
  y: number; // 0..1 normalized screen Y
  visible: boolean;
  shoulderAngleDeg: number; // 0..180 shoulder elevation
  elbowAngleDeg: number; // 0..180 elbow extension
}

export interface StretchTarget {
  id: string;
  x: number; // 0..1
  y: number; // 0..1
  radius: number;
  value: number;
  /** Which side or checkpoint step is highlighted */
  cueSide: 'left' | 'right' | 'center' | 'both' | 'circle';
  /** For circular modes: current checkpoint index 0..5 */
  circleStep?: number;
  circleTotal?: number;
}

export interface ArmStretchRecord {
  id: number;
  gameId: ArmGameId;
  hand: 'left' | 'right';
  shoulderAngleDeg: number;
  elbowAngleDeg: number;
  timestamp: number;
}

export interface ArmStretchTelemetry {
  gameId: ArmGameId;
  leftHand: HandCursor;
  rightHand: HandCursor;
  activeTarget: StretchTarget;
  /** All 6 orbital nodes when playing Clockwise or Anticlockwise */
  circleNodes: Array<{ x: number; y: number; completed: boolean; isCurrent: boolean }>;
  peakLeftShoulderDeg: number;
  peakRightShoulderDeg: number;
  symmetryBalance: number;
  targetsCollected: number;
  targetGoal: number;
  totalScore: number;
  feedbackMessage: string;
  actionTag: string;
  isTrackingValid: boolean;
  reps: ArmStretchRecord[];
}

export interface StoredArmData {
  lastSessionDate: string;
  gameId: ArmGameId;
  targetsCollected: number;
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
  createdAt: number;
}
