import type { Landmark } from '@/services/tracking/types';
import type {
  CollectibleKind,
  HandCursor,
  HarvestRecord,
  OrchardMode,
  OrchardTarget,
  OrchardTelemetry,
  ReachSensitivity,
  StoredOrchardData,
} from './types';

export const TARGET_HARVEST_GOAL = 12;
export const LOCAL_STORAGE_KEY = 'cloud_orchard_rehab_results';

export interface OrchardModeMeta {
  id: OrchardMode;
  label: string;
  clinicalName: string;
  shortDesc: string;
  movementHint: string;
  cardAsset: string;
}

export const ORCHARD_MODES: Record<OrchardMode, OrchardModeMeta> = {
  overhead: {
    id: 'overhead',
    label: 'Overhead Reach',
    clinicalName: 'Shoulder Flexion (90° → 170°)',
    shortDesc: 'Reach high into sunlit branches to pluck ripe peaches, apples, and shoo sneaky crows.',
    movementHint: 'Lift arm high overhead',
    cardAsset: '/assets/mode-overhead.jpg',
  },
  wingsweep: {
    id: 'wingsweep',
    label: 'Wing Sweep',
    clinicalName: 'Shoulder Abduction Arcs',
    shortDesc: 'Spread your arms out wide like soaring wings to gather drifting golden blossoms.',
    movementHint: 'Raise arms out wide to sides',
    cardAsset: '/assets/mode-wingsweep.jpg',
  },
  crossbody: {
    id: 'crossbody',
    label: 'Cross-Body',
    clinicalName: 'Horizontal Adduction',
    shortDesc: 'Pick glowing fruit on one side and reach across your chest to drop it in the opposite basket.',
    movementHint: 'Reach across body to basket',
    cardAsset: '/assets/mode-crossbody.jpg',
  },
};

export function calculateDistance(
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Computes shoulder elevation angle (0° arm down at side -> 90° horizontal -> 180° straight overhead).
 */
export function calculateShoulderElevation(
  shoulder: Landmark,
  elbow: Landmark
): number {
  const vx = elbow.x - shoulder.x;
  const vy = elbow.y - shoulder.y; // +y is downward
  const mag = Math.hypot(vx, vy);
  if (mag < 0.01) return 0;

  // Dot product with straight-down vector (0, 1): cos(theta) = vy / mag
  const cosTheta = Math.max(-1, Math.min(1, vy / mag));
  return Math.round((Math.acos(cosTheta) * 180) / Math.PI);
}

/**
 * Computes elbow extension angle (0° fully bent -> 180° fully straight).
 */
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

let nextTargetId = 1;
export function createOrchardTarget(
  mode: OrchardMode,
  stepIndex: number
): OrchardTarget {
  const isLeft = stepIndex % 2 === 0;
  const side: 'left' | 'right' = isLeft ? 'left' : 'right';

  if (mode === 'wingsweep') {
    const x = isLeft ? 0.16 : 0.84;
    const y = 0.36 + (stepIndex % 3) * 0.1;
    const kind: CollectibleKind = stepIndex % 3 === 0 ? 'starfruit' : 'blossom';
    return {
      id: `target-${nextTargetId++}`,
      kind,
      side,
      x,
      y,
      radius: 0.095,
      value: 50,
    };
  }

  if (mode === 'crossbody') {
    const basketSide: 'left' | 'right' = isLeft ? 'right' : 'left';
    return {
      id: `target-${nextTargetId++}`,
      kind: isLeft ? 'peach' : 'apple',
      side,
      x: isLeft ? 0.21 : 0.79,
      y: 0.44,
      radius: 0.09,
      value: 80,
      basketSide,
      basketX: basketSide === 'left' ? 0.20 : 0.80,
      basketY: 0.70,
      carriedBy: null,
    };
  }

  // 'overhead' mode: high branch fruits + occasional sneaky crow!
  const isCrow = stepIndex > 0 && stepIndex % 4 === 3;
  const x = stepIndex % 3 === 2 ? 0.5 : isLeft ? 0.27 : 0.73;
  const y = isCrow ? 0.24 : 0.19 + (stepIndex % 2) * 0.08;
  const kind: CollectibleKind = isCrow ? 'crow' : isLeft ? 'apple' : 'peach';

  return {
    id: `target-${nextTargetId++}`,
    kind,
    side: stepIndex % 3 === 2 ? 'center' : side,
    x,
    y,
    radius: 0.095,
    value: isCrow ? 75 : 50,
  };
}

/* ========================================================================== */
/* Web Audio Sound Synthesizer                                                */
/* ========================================================================== */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playCountdownBeep(isHigh = false): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHigh ? 880 : 440, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isHigh ? 0.34 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  } catch {
    // Ignore
  }
}

export function playPluckSound(isBonus = false): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isBonus ? 660 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(isBonus ? 1320 : 1040, now + 0.12);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  } catch {
    // Ignore
  }
}

export function playBasketDropSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.15, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.3);
    });
  } catch {
    // Ignore
  }
}

export function playVictoryFanfare(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0, now + idx * 0.09);
      gain.gain.linearRampToValueAtTime(0.16, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.46);
    });
  } catch {
    // Ignore
  }
}

/* ========================================================================== */
/* Persistence                                                                */
/* ========================================================================== */

export function saveOrchardResults(data: StoredOrchardData): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

/* ========================================================================== */
/* Cloud Orchard Tracker State Machine                                        */
/* ========================================================================== */

export class CloudOrchardTracker {
  mode: OrchardMode = 'overhead';
  sensitivity: ReachSensitivity = 'normal';
  soundEnabled = true;

  leftHand: HandCursor = {
    x: 0.32,
    y: 0.65,
    visible: false,
    shoulderAngleDeg: 0,
    elbowAngleDeg: 180,
  };

  rightHand: HandCursor = {
    x: 0.68,
    y: 0.65,
    visible: false,
    shoulderAngleDeg: 0,
    elbowAngleDeg: 180,
  };

  activeTarget: OrchardTarget = createOrchardTarget('overhead', 0);

  peakLeftShoulderDeg = 0;
  peakRightShoulderDeg = 0;
  fruitsCollected = 0;
  totalScore = 0;
  streak = 0;
  reps: HarvestRecord[] = [];

  private stepIndex = 0;
  private neutralShoulderY = 0.62;
  private neutralTorsoSpan = 0.22;
  private calibrated = false;
  private lastMidShoulderY = 0.62;
  private lastTorsoSpan = 0.22;

  setMode(mode: OrchardMode): void {
    this.mode = mode;
    this.reset();
  }

  calibrateNeutral(): void {
    this.neutralShoulderY = this.lastMidShoulderY;
    this.neutralTorsoSpan = this.lastTorsoSpan;
    this.calibrated = true;
  }

  reset(): void {
    this.stepIndex = 0;
    this.activeTarget = createOrchardTarget(this.mode, 0);
    this.peakLeftShoulderDeg = 0;
    this.peakRightShoulderDeg = 0;
    this.fruitsCollected = 0;
    this.totalScore = 0;
    this.streak = 0;
    this.reps = [];
    this.calibrated = false;
  }

  /** Keyboard/Mouse fallback helper so anyone can test without a camera */
  setSimulatedHand(hand: 'left' | 'right', nx: number, ny: number): void {
    const target = hand === 'left' ? this.leftHand : this.rightHand;
    target.x = Math.max(0.08, Math.min(0.92, nx));
    target.y = Math.max(0.1, Math.min(0.88, ny));
    target.visible = true;
    target.shoulderAngleDeg = Math.round(Math.max(15, Math.min(170, (1 - ny) * 180)));
  }

  update(
    landmarks: Landmark[] | undefined,
    isPlaying: boolean,
    onHarvest?: (x: number, y: number, streak: number, score: number, kind: CollectibleKind) => void
  ): OrchardTelemetry {
    const hasUpperBody = landmarks && landmarks.length >= 17;

    if (hasUpperBody) {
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

        const reachGain =
          this.sensitivity === 'low' ? 0.85 : this.sensitivity === 'high' ? 1.38 : 1.1;

        const mapHand = (wrist: Landmark, shoulder: Landmark, elbow: Landmark, cursor: HandCursor) => {
          const vis = wrist.visibility === undefined || wrist.visibility >= 0.35;
          cursor.visible = vis;
          if (!vis) return;

          // Mirrored X centered gently on torso
          const mirroredX = 1 - wrist.x;
          const dx = (mirroredX - midShoulderX) / Math.max(0.14, this.neutralTorsoSpan);
          const rawScreenX = 0.5 + dx * 0.24 * reachGain;

          // Y mapped relative to shoulder line so overhead reach hits top comfortably
          const dy = (wrist.y - this.neutralShoulderY) / Math.max(0.14, this.neutralTorsoSpan);
          const rawScreenY = 0.60 + dy * 0.28 * reachGain;

          const targetX = Math.max(0.08, Math.min(0.92, rawScreenX));
          const targetY = Math.max(0.11, Math.min(0.88, rawScreenY));

          // Smooth EMA cursor glide
          const smoothAlpha = 0.24;
          cursor.x += (targetX - cursor.x) * smoothAlpha;
          cursor.y += (targetY - cursor.y) * smoothAlpha;
          cursor.shoulderAngleDeg = calculateShoulderElevation(shoulder, elbow);
          cursor.elbowAngleDeg = calculateElbowAngle(shoulder, elbow, wrist);
        };

        mapHand(lw, ls, le, this.leftHand);
        mapHand(rw, rs, re, this.rightHand);
      }
    }

    const validTracking = this.leftHand.visible || this.rightHand.visible;

    if (!validTracking) {
      return this.buildTelemetry(false, 'Sit or stand in view so both shoulders and hands are visible!');
    }

    if (!isPlaying) {
      return this.buildTelemetry(true, ORCHARD_MODES[this.mode].shortDesc);
    }

    // Track peak angles silently
    if (this.leftHand.visible && this.leftHand.shoulderAngleDeg > this.peakLeftShoulderDeg) {
      this.peakLeftShoulderDeg = this.leftHand.shoulderAngleDeg;
    }
    if (this.rightHand.visible && this.rightHand.shoulderAngleDeg > this.peakRightShoulderDeg) {
      this.peakRightShoulderDeg = this.rightHand.shoulderAngleDeg;
    }

    const feedbackMessage = this.processCollisions(onHarvest);
    return this.buildTelemetry(true, feedbackMessage);
  }

  private processCollisions(
    onHarvest?: (x: number, y: number, streak: number, score: number, kind: CollectibleKind) => void
  ): string {
    const t = this.activeTarget;
    const hitRadius = t.radius + 0.055;

    const leftDist = this.leftHand.visible ? calculateDistance(this.leftHand, t) : 99;
    const rightDist = this.rightHand.visible ? calculateDistance(this.rightHand, t) : 99;

    // Cross-body mode uses Pick -> Carry Across -> Drop in Basket
    if (this.mode === 'crossbody' && t.basketX !== undefined && t.basketY !== undefined) {
      if (!t.carriedBy) {
        if (leftDist < hitRadius || rightDist < hitRadius) {
          t.carriedBy = leftDist <= rightDist ? 'left' : 'right';
          if (this.soundEnabled) playPluckSound(false);
          return `Fruit grabbed! Carry it across into the ${t.basketSide?.toUpperCase()} basket!`;
        }
        return `Reach across to pluck the ${t.kind} on the ${t.side.toUpperCase()} side!`;
      } else {
        const carrier = t.carriedBy === 'left' ? this.leftHand : this.rightHand;
        t.x = carrier.x;
        t.y = carrier.y;
        const distBasket = calculateDistance(carrier, { x: t.basketX, y: t.basketY });

        if (distBasket < 0.13) {
          return this.completeHarvest(t.carriedBy, t.basketX, t.basketY, onHarvest, true);
        }
        return `Keep reaching across — drop it into the glowing ${t.basketSide?.toUpperCase()} basket!`;
      }
    }

    // Overhead & Wing Sweep direct touch capture
    const leftHit = leftDist < hitRadius;
    const rightHit = rightDist < hitRadius;

    if (leftHit || rightHit) {
      const usedHand: 'left' | 'right' = leftDist <= rightDist ? 'left' : 'right';
      return this.completeHarvest(usedHand, t.x, t.y, onHarvest, false);
    }

    if (this.mode === 'overhead') {
      if (t.kind === 'crow') {
        return 'Reach high up to shoo the cheeky crow away!';
      }
      return t.side === 'center'
        ? 'Lift either arm high overhead to pluck the golden fruit!'
        : `Lift your ${t.side.toUpperCase()} arm high to pluck the ${t.kind}!`;
    }

    return `Spread your ${t.side.toUpperCase()} arm out wide to catch the glowing ${t.kind}!`;
  }

  private completeHarvest(
    hand: 'left' | 'right',
    fx: number,
    fy: number,
    onHarvest?: (x: number, y: number, streak: number, score: number, kind: CollectibleKind) => void,
    isBasket = false
  ): string {
    const kind = this.activeTarget.kind;
    const baseVal = this.activeTarget.value;
    this.fruitsCollected += 1;
    this.streak += 1;
    const earned = baseVal + Math.min(75, (this.streak - 1) * 15);
    this.totalScore += earned;

    if (this.soundEnabled) {
      if (this.fruitsCollected >= TARGET_HARVEST_GOAL) {
        playVictoryFanfare();
      } else if (isBasket) {
        playBasketDropSound();
      } else {
        playPluckSound(kind === 'crow' || kind === 'starfruit');
      }
    }

    onHarvest?.(fx, fy, this.streak, earned, kind);

    const cursor = hand === 'left' ? this.leftHand : this.rightHand;
    this.reps = [
      {
        id: this.fruitsCollected,
        mode: this.mode,
        hand,
        shoulderAngleDeg: cursor.shoulderAngleDeg,
        elbowAngleDeg: cursor.elbowAngleDeg,
        timestamp: Date.now(),
      },
      ...this.reps,
    ].slice(0, 15);

    this.persist();

    this.stepIndex += 1;
    this.activeTarget = createOrchardTarget(this.mode, this.stepIndex);

    return kind === 'crow'
      ? `SHOOED CROW! +${earned} PTS!`
      : `HARVESTED! +${earned} PTS! Reach for the next ${this.activeTarget.side.toUpperCase()} target!`;
  }

  buildTelemetry(isTrackingValid: boolean, feedbackMessage: string): OrchardTelemetry {
    return {
      mode: this.mode,
      leftHand: { ...this.leftHand },
      rightHand: { ...this.rightHand },
      activeTarget: { ...this.activeTarget },
      peakLeftShoulderDeg: this.peakLeftShoulderDeg,
      peakRightShoulderDeg: this.peakRightShoulderDeg,
      symmetryBalance: calculateSymmetry(this.peakLeftShoulderDeg, this.peakRightShoulderDeg),
      fruitsCollected: this.fruitsCollected,
      targetGoal: TARGET_HARVEST_GOAL,
      totalScore: this.totalScore,
      streak: this.streak,
      feedbackMessage,
      isTrackingValid,
      reps: this.reps,
    };
  }

  private persist(): void {
    saveOrchardResults({
      lastSessionDate: new Date().toISOString(),
      mode: this.mode,
      fruitsCollected: this.fruitsCollected,
      peakLeftShoulderDeg: this.peakLeftShoulderDeg,
      peakRightShoulderDeg: this.peakRightShoulderDeg,
      symmetryBalance: calculateSymmetry(this.peakLeftShoulderDeg, this.peakRightShoulderDeg),
      totalScore: this.totalScore,
    });
  }
}
