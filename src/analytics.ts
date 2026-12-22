import type { Landmark } from '@/services/tracking/types';
import type {
  ArmGameId,
  ArmStretchRecord,
  ArmStretchTelemetry,
  HandCursor,
  ReachSensitivity,
  StoredArmData,
  StretchTarget,
} from './types';

export const TARGET_GOAL = 12;
export const CIRCLE_NODES_COUNT = 6;
export const LOCAL_STORAGE_KEY = 'happymoves_arm_stretch_results';

export interface ArmGameMeta {
  id: ArmGameId;
  title: string;
  tag: string;
  description: string;
  cardInstruction: string;
  bannerAsset: string;
  cardAsset: string;
}

export const ARM_GAMES: Record<ArmGameId, ArmGameMeta> = {
  front: {
    id: 'front',
    title: 'Sunbeam Front Reach',
    tag: 'FRONT STRETCH',
    description: 'Stretch your hands gently forward and upward to collect floating golden stars.',
    cardInstruction: 'Stretch hands up in front',
    bannerAsset: '/assets/card-front.jpg',
    cardAsset: '/assets/card-front.jpg',
  },
  sides: {
    id: 'sides',
    title: 'Breeze Wing Stretch',
    tag: 'SIDE STRETCH',
    description: 'Stretch your arms calmly out to your sides to reach warm golden orbs.',
    cardInstruction: 'Stretch arms to both sides',
    bannerAsset: '/assets/card-sides.jpg',
    cardAsset: '/assets/card-sides.jpg',
  },
  clockwise: {
    id: 'clockwise',
    title: 'Clockwise Sky Spin',
    tag: 'CLOCKWISE ROTATION',
    description: 'Rotate your stretched hands slowly in smooth clockwise circles.',
    cardInstruction: 'Circle hands clockwise',
    bannerAsset: '/assets/card-clockwise.jpg',
    cardAsset: '/assets/card-clockwise.jpg',
  },
  anticlockwise: {
    id: 'anticlockwise',
    title: 'Anticlockwise Breeze Spin',
    tag: 'ANTICLOCKWISE ROTATION',
    description: 'Rotate your stretched hands slowly in gentle anticlockwise circles.',
    cardInstruction: 'Circle hands anticlockwise',
    bannerAsset: '/assets/card-anticlockwise.jpg',
    cardAsset: '/assets/card-anticlockwise.jpg',
  },
};

export function calculateDistance(
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function calculateShoulderElevation(
  shoulder: Landmark,
  elbow: Landmark
): number {
  const vx = elbow.x - shoulder.x;
  const vy = elbow.y - shoulder.y;
  const mag = Math.hypot(vx, vy);
  if (mag < 0.01) return 0;
  const cosTheta = Math.max(-1, Math.min(1, vy / mag));
  return Math.round((Math.acos(cosTheta) * 180) / Math.PI);
}

export function calculateElbowAngle(
  shoulder: Landmark,
  elbow: Landmark,
  wrist: Landmark
): number {
  const ux = shoulder.x - elbow.x;
  const uy = shoulder.y - elbow.y;
  const wx = wrist.x - elbow.x;
  const wy = wrist.y - elbow.y;
  const magU = Math.hypot(ux, uy);
  const magW = Math.hypot(wx, wy);
  if (magU < 0.01 || magW < 0.01) return 180;
  const dot = ux * wx + uy * wy;
  const cosA = Math.max(-1, Math.min(1, dot / (magU * magW)));
  return Math.round((Math.acos(cosA) * 180) / Math.PI);
}

export function calculateSymmetry(leftPeak: number, rightPeak: number): number {
  const denom = Math.max(leftPeak, rightPeak, 1);
  const diff = Math.abs(leftPeak - rightPeak);
  return Math.max(0, Math.min(100, Math.round((1 - diff / denom) * 100)));
}

/** Generates the 6 orbital points for clockwise or anticlockwise rotation */
export function getCircleNodePosition(
  gameId: 'clockwise' | 'anticlockwise',
  stepIndex: number
): { x: number; y: number } {
  const step = ((stepIndex % CIRCLE_NODES_COUNT) + CIRCLE_NODES_COUNT) % CIRCLE_NODES_COUNT;
  const dir = gameId === 'clockwise' ? 1 : -1;
  // Screen space (+x right, +y down): -PI/2 is 12 o'clock; +angle moves clockwise
  const angle = -Math.PI / 2 + dir * ((Math.PI * 2 * step) / CIRCLE_NODES_COUNT);
  return {
    x: 0.5 + Math.cos(angle) * 0.20,
    y: 0.48 + Math.sin(angle) * 0.22,
  };
}

let nextTargetSeq = 1;
export function createStretchTarget(gameId: ArmGameId, stepIndex: number): StretchTarget {
  if (gameId === 'clockwise' || gameId === 'anticlockwise') {
    const pos = getCircleNodePosition(gameId, stepIndex);
    return {
      id: `target-${nextTargetSeq++}`,
      x: pos.x,
      y: pos.y,
      radius: 0.095,
      value: 50,
      cueSide: 'circle',
      circleStep: stepIndex % CIRCLE_NODES_COUNT,
      circleTotal: CIRCLE_NODES_COUNT,
    };
  }

  if (gameId === 'sides') {
    const isLeft = stepIndex % 2 === 0;
    const heights = [0.44, 0.34, 0.52];
    const y = heights[Math.floor(stepIndex / 2) % heights.length];
    return {
      id: `target-${nextTargetSeq++}`,
      x: isLeft ? 0.17 : 0.83,
      y,
      radius: 0.098,
      value: 50,
      cueSide: isLeft ? 'left' : 'right',
    };
  }

  // 'front': stretching upward to the front sky
  const positions: Array<{ x: number; y: number; cue: 'left' | 'right' | 'center' }> = [
    { x: 0.36, y: 0.28, cue: 'left' },
    { x: 0.64, y: 0.28, cue: 'right' },
    { x: 0.50, y: 0.20, cue: 'center' },
    { x: 0.34, y: 0.36, cue: 'left' },
    { x: 0.66, y: 0.36, cue: 'right' },
    { x: 0.50, y: 0.26, cue: 'center' },
  ];
  const slot = positions[stepIndex % positions.length];
  return {
    id: `target-${nextTargetSeq++}`,
    x: slot.x,
    y: slot.y,
    radius: 0.098,
    value: 50,
    cueSide: slot.cue,
  };
}

/* ========================================================================== */
/* Soft Background Music + Gentle Chimes (Web Audio API)                      */
/* ========================================================================== */

let sharedCtx: AudioContext | null = null;
let bgMusicTimer: number | null = null;
let bgNoteStep = 0;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) sharedCtx = new AudioCtx();
  }
  if (sharedCtx && sharedCtx.state === 'suspended') {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

const CALM_PAD_NOTES = [261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 392.0]; // Soft C-major pentatonic

export function startAmbientMusic(): void {
  if (bgMusicTimer !== null) return;
  const playNote = () => {
    try {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const freq = CALM_PAD_NOTES[bgNoteStep % CALM_PAD_NOTES.length];
      bgNoteStep += 1;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      // Ultra-soft gentle fade in & out
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.025, now + 0.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.85);
    } catch {
      // Ignore
    }
  };
  playNote();
  bgMusicTimer = window.setInterval(playNote, 1300);
}

export function stopAmbientMusic(): void {
  if (bgMusicTimer !== null) {
    clearInterval(bgMusicTimer);
    bgMusicTimer = null;
  }
}

export function playSoftTick(isFinal = false): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFinal ? 659.25 : 440, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  } catch {
    // Ignore
  }
}

export function playGentleChime(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.001, now + idx * 0.07);
      gain.gain.linearRampToValueAtTime(0.08, now + idx * 0.07 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.45);
    });
  } catch {
    // Ignore
  }
}

export function playGentleVictory(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.linearRampToValueAtTime(0.08, now + idx * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.6);
    });
  } catch {
    // Ignore
  }
}

export function saveArmResults(data: StoredArmData): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore
  }
}

/* ========================================================================== */
/* Smooth 4-Game Arm Stretch & Rotation Tracker                               */
/* ========================================================================== */

export class ArmStretchTracker {
  gameId: ArmGameId = 'front';
  sensitivity: ReachSensitivity = 'normal';
  soundEnabled = true;

  leftHand: HandCursor = {
    x: 0.35,
    y: 0.58,
    visible: false,
    shoulderAngleDeg: 0,
    elbowAngleDeg: 180,
  };

  rightHand: HandCursor = {
    x: 0.65,
    y: 0.58,
    visible: false,
    shoulderAngleDeg: 0,
    elbowAngleDeg: 180,
  };

  activeTarget: StretchTarget = createStretchTarget('front', 0);

  peakLeftShoulderDeg = 0;
  peakRightShoulderDeg = 0;
  targetsCollected = 0;
  totalScore = 0;
  reps: ArmStretchRecord[] = [];

  private stepIndex = 0;
  private neutralShoulderY = 0.62;
  private neutralTorsoSpan = 0.22;
  private calibrated = false;
  private lastMidShoulderY = 0.62;
  private lastTorsoSpan = 0.22;

  setGame(gameId: ArmGameId): void {
    this.gameId = gameId;
    this.reset();
  }

  calibrateNeutral(): void {
    this.neutralShoulderY = this.lastMidShoulderY;
    this.neutralTorsoSpan = this.lastTorsoSpan;
    this.calibrated = true;
  }

  reset(): void {
    this.stepIndex = 0;
    this.activeTarget = createStretchTarget(this.gameId, 0);
    this.peakLeftShoulderDeg = 0;
    this.peakRightShoulderDeg = 0;
    this.targetsCollected = 0;
    this.totalScore = 0;
    this.reps = [];
    this.calibrated = false;
  }

  setSimulatedHand(hand: 'left' | 'right', nx: number, ny: number): void {
    const cursor = hand === 'left' ? this.leftHand : this.rightHand;
    cursor.x = Math.max(0.08, Math.min(0.92, nx));
    cursor.y = Math.max(0.10, Math.min(0.88, ny));
    cursor.visible = true;
    cursor.shoulderAngleDeg = Math.round(Math.max(15, Math.min(170, (1 - ny) * 180)));
  }

  update(
    landmarks: Landmark[] | undefined,
    isPlaying: boolean,
    onCollect?: (x: number, y: number, score: number) => void
  ): ArmStretchTelemetry {
    if (landmarks && landmarks.length >= 17) {
      const ls = landmarks[11];
      const rs = landmarks[12];
      const le = landmarks[13];
      const re = landmarks[14];
      const lw = landmarks[15];
      const rw = landmarks[16];

      if (ls && rs && le && re && lw && rw) {
        const midShoulderX = (1 - ls.x + (1 - rs.x)) * 0.5;
        const midShoulderY = (ls.y + rs.y) * 0.5;
        const torsoSpan = Math.max(0.12, Math.hypot(ls.x - rs.x, ls.y - rs.y));

        this.lastMidShoulderY = midShoulderY;
        this.lastTorsoSpan = torsoSpan;

        if (!this.calibrated) {
          this.neutralShoulderY = midShoulderY;
          this.neutralTorsoSpan = torsoSpan;
          this.calibrated = true;
        }

        // Calm, smooth sensitivity gain
        const gain =
          this.sensitivity === 'low' ? 0.78 : this.sensitivity === 'high' ? 1.28 : 1.0;

        const mapCursor = (
          wrist: Landmark,
          shoulder: Landmark,
          elbow: Landmark,
          cursor: HandCursor
        ) => {
          const vis = wrist.visibility === undefined || wrist.visibility >= 0.35;
          cursor.visible = vis;
          if (!vis) return;

          const mirroredX = 1 - wrist.x;
          const dx = (mirroredX - midShoulderX) / Math.max(0.14, this.neutralTorsoSpan);
          const dy = (wrist.y - this.neutralShoulderY) / Math.max(0.14, this.neutralTorsoSpan);

          // Centered comfortable screen span with smooth clamping
          const rawX = 0.5 + dx * 0.24 * gain;
          const rawY = 0.56 + dy * 0.28 * gain;

          const targetX = Math.max(0.08, Math.min(0.92, rawX));
          const targetY = Math.max(0.10, Math.min(0.88, rawY));

          // Slow, calm EMA smoothing (0.14) — nothing sudden
          const smoothAlpha = 0.14;
          cursor.x += (targetX - cursor.x) * smoothAlpha;
          cursor.y += (targetY - cursor.y) * smoothAlpha;
          cursor.shoulderAngleDeg = calculateShoulderElevation(shoulder, elbow);
          cursor.elbowAngleDeg = calculateElbowAngle(shoulder, elbow, wrist);
        };

        mapCursor(lw, ls, le, this.leftHand);
        mapCursor(rw, rs, re, this.rightHand);
      }
    }

    const valid = this.leftHand.visible || this.rightHand.visible;
    if (!valid) {
      return this.buildTelemetry(
        false,
        'Position your arms gently in view to start.',
        'POSITION ARMS'
      );
    }

    if (!isPlaying) {
      return this.buildTelemetry(
        true,
        ARM_GAMES[this.gameId].description,
        ARM_GAMES[this.gameId].tag
      );
    }

    if (this.leftHand.visible && this.leftHand.shoulderAngleDeg > this.peakLeftShoulderDeg) {
      this.peakLeftShoulderDeg = this.leftHand.shoulderAngleDeg;
    }
    if (this.rightHand.visible && this.rightHand.shoulderAngleDeg > this.peakRightShoulderDeg) {
      this.peakRightShoulderDeg = this.rightHand.shoulderAngleDeg;
    }

    const { msg, tag } = this.checkTargets(onCollect);
    return this.buildTelemetry(true, msg, tag);
  }

  private checkTargets(
    onCollect?: (x: number, y: number, score: number) => void
  ): { msg: string; tag: string } {
    const t = this.activeTarget;
    const hitRadius = t.radius + 0.06;

    const leftDist = this.leftHand.visible ? calculateDistance(this.leftHand, t) : 99;
    const rightDist = this.rightHand.visible ? calculateDistance(this.rightHand, t) : 99;

    if (leftDist < hitRadius || rightDist < hitRadius) {
      const usedHand: 'left' | 'right' = leftDist <= rightDist ? 'left' : 'right';
      this.targetsCollected += 1;
      const earned = t.value;
      this.totalScore += earned;

      if (this.soundEnabled) {
        if (this.targetsCollected >= TARGET_GOAL) playGentleVictory();
        else playGentleChime();
      }

      onCollect?.(t.x, t.y, earned);

      const cursor = usedHand === 'left' ? this.leftHand : this.rightHand;
      this.reps = [
        {
          id: this.targetsCollected,
          gameId: this.gameId,
          hand: usedHand,
          shoulderAngleDeg: cursor.shoulderAngleDeg,
          elbowAngleDeg: cursor.elbowAngleDeg,
          timestamp: Date.now(),
        },
        ...this.reps,
      ].slice(0, 15);

      this.persist();

      this.stepIndex += 1;
      this.activeTarget = createStretchTarget(this.gameId, this.stepIndex);

      if (this.gameId === 'clockwise') {
        return { msg: 'Lovely circle! Keep rotating clockwise gently.', tag: 'CLOCKWISE' };
      }
      if (this.gameId === 'anticlockwise') {
        return { msg: 'Smooth turn! Keep circling anticlockwise.', tag: 'ANTICLOCKWISE' };
      }
      return { msg: 'Almost there! Stretch gently to the next gold star.', tag: 'NICE REACH' };
    }

    // Gentle, kind coaching prompts (no harsh words ever)
    if (this.gameId === 'clockwise') {
      return {
        msg: 'Rotate your stretched hands slowly clockwise toward the glowing orb.',
        tag: 'TURN CLOCKWISE',
      };
    }
    if (this.gameId === 'anticlockwise') {
      return {
        msg: 'Rotate your stretched hands slowly anticlockwise toward the gold orb.',
        tag: 'TURN ANTICLOCKWISE',
      };
    }
    if (this.gameId === 'sides') {
      const side = t.cueSide === 'left' ? 'LEFT' : 'RIGHT';
      return {
        msg: `Stretch your ${side.toLowerCase()} arm gently out to the ${side.toLowerCase()} side.`,
        tag: `STRETCH ${side}`,
      };
    }

    // 'front'
    if (t.cueSide === 'center') {
      return {
        msg: 'Stretch your hands smoothly up toward the front sky.',
        tag: 'STRETCH UP FRONT',
      };
    }
    const side = t.cueSide === 'left' ? 'LEFT' : 'RIGHT';
    return {
      msg: `Stretch your ${side.toLowerCase()} hand gently forward and upward.`,
      tag: `REACH ${side} FRONT`,
    };
  }

  buildTelemetry(
    isTrackingValid: boolean,
    feedbackMessage: string,
    actionTag: string
  ): ArmStretchTelemetry {
    const circleNodes: ArmStretchTelemetry['circleNodes'] = [];
    if (this.gameId === 'clockwise' || this.gameId === 'anticlockwise') {
      const currentLoopStep = this.stepIndex % CIRCLE_NODES_COUNT;
      for (let i = 0; i < CIRCLE_NODES_COUNT; i++) {
        const pos = getCircleNodePosition(this.gameId, i);
        circleNodes.push({
          x: pos.x,
          y: pos.y,
          completed: i < currentLoopStep,
          isCurrent: i === currentLoopStep,
        });
      }
    }

    return {
      gameId: this.gameId,
      leftHand: { ...this.leftHand },
      rightHand: { ...this.rightHand },
      activeTarget: { ...this.activeTarget },
      circleNodes,
      peakLeftShoulderDeg: this.peakLeftShoulderDeg,
      peakRightShoulderDeg: this.peakRightShoulderDeg,
      symmetryBalance: calculateSymmetry(this.peakLeftShoulderDeg, this.peakRightShoulderDeg),
      targetsCollected: this.targetsCollected,
      targetGoal: TARGET_GOAL,
      totalScore: this.totalScore,
      feedbackMessage,
      actionTag,
      isTrackingValid,
      reps: this.reps,
    };
  }

  private persist(): void {
    saveArmResults({
      lastSessionDate: new Date().toISOString(),
      gameId: this.gameId,
      targetsCollected: this.targetsCollected,
      peakLeftShoulderDeg: this.peakLeftShoulderDeg,
      peakRightShoulderDeg: this.peakRightShoulderDeg,
      symmetryBalance: calculateSymmetry(this.peakLeftShoulderDeg, this.peakRightShoulderDeg),
      totalScore: this.totalScore,
    });
  }
}
