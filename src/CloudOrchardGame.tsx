import { useRef, useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  Volume2,
  VolumeX,
  Play,
  Flame,
  Camera,
  CameraOff,
  Award,
  Crosshair,
  SlidersHorizontal,
  CheckCircle2,
} from 'lucide-react';
import { useCamera } from '@/hooks/useCamera';
import { useTracker } from '@/hooks/useTracker';
import { CameraErrorOverlay } from '@/components/camera/CameraOverlays';
import { describeCameraError } from '@/services/camera/errorMessages';
import { describeTrackerError } from '@/services/tracking/errorMessages';
import {
  CloudOrchardTracker,
  ORCHARD_MODES,
  playCountdownBeep,
  TARGET_HARVEST_GOAL,
} from './analytics';
import { OrchardScene3D } from './OrchardScene3D';
import type {
  FloatingScorePopup,
  GameState,
  OrchardMode,
  OrchardTelemetry,
  ReachSensitivity,
} from './types';
import './orchard.css';

const MODE_ORDER: OrchardMode[] = ['overhead', 'wingsweep', 'crossbody'];

export default function CloudOrchardGame() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackingCanvasRef = useRef<HTMLCanvasElement>(null);
  const threeContainerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OrchardScene3D | null>(null);

  const trackerInstanceRef = useRef<CloudOrchardTracker>(new CloudOrchardTracker());
  const lastUiUpdateRef = useRef<number>(0);
  const popupIdRef = useRef<number>(1);

  const [gameState, setGameState] = useState<GameState>('ready');
  const [selectedMode, setSelectedMode] = useState<OrchardMode>('overhead');
  const [sensitivity, setSensitivity] = useState<ReachSensitivity>('normal');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showWebcamPip, setShowWebcamPip] = useState<boolean>(false);
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [popups, setPopups] = useState<FloatingScorePopup[]>([]);
  const [calibratedToast, setCalibratedToast] = useState<boolean>(false);

  const gameStateRef = useRef<GameState>(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    trackerInstanceRef.current.sensitivity = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    trackerInstanceRef.current.soundEnabled = soundEnabled;
  }, [soundEnabled]);

  const [telemetry, setTelemetry] = useState<OrchardTelemetry>(() =>
    trackerInstanceRef.current.buildTelemetry(false, ORCHARD_MODES.overhead.shortDesc)
  );

  const camera = useCamera(videoRef);

  useEffect(() => {
    if (camera.status === 'idle') {
      void camera.start();
    }
  }, [camera]);

  // Mount Three.js 3D Orchard Scene
  useEffect(() => {
    const container = threeContainerRef.current;
    if (!container) return;

    const scene3D = new OrchardScene3D(container);
    sceneRef.current = scene3D;

    const onResize = () => scene3D.resize();
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const loop = () => {
      const inst = trackerInstanceRef.current;
      scene3D.renderFrame(
        inst.leftHand,
        inst.rightHand,
        inst.activeTarget,
        inst.mode,
        gameStateRef.current
      );
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      scene3D.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Countdown handler
  useEffect(() => {
    if (gameState !== 'countdown') return;

    if (soundEnabled) playCountdownBeep(countdownNum === 1);

    if (countdownNum > 1) {
      const t = setTimeout(() => setCountdownNum((n) => n - 1), 850);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      trackerInstanceRef.current.calibrateNeutral();
      setGameState('playing');
    }, 850);
    return () => clearTimeout(t);
  }, [gameState, countdownNum, soundEnabled]);

  const handleSelectMode = useCallback(
    (mode: OrchardMode) => {
      setSelectedMode(mode);
      trackerInstanceRef.current.setMode(mode);
      setTelemetry(
        trackerInstanceRef.current.buildTelemetry(
          telemetry.isTrackingValid,
          ORCHARD_MODES[mode].shortDesc
        )
      );
    },
    [telemetry.isTrackingValid]
  );

  const handleStartGame = useCallback(() => {
    if (camera.status !== 'active') {
      void camera.start();
    }
    trackerInstanceRef.current.setMode(selectedMode);
    trackerInstanceRef.current.calibrateNeutral();
    setPopups([]);
    setCountdownNum(3);
    setGameState('countdown');
  }, [camera, selectedMode]);

  const handleBackToModes = useCallback(() => {
    trackerInstanceRef.current.reset();
    setPopups([]);
    setGameState('ready');
  }, []);

  const handleRecenter = useCallback(() => {
    trackerInstanceRef.current.calibrateNeutral();
    setCalibratedToast(true);
    setTimeout(() => setCalibratedToast(false), 1800);
  }, []);

  // Prune floating score popups
  useEffect(() => {
    if (popups.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setPopups((prev) => prev.filter((p) => now - p.createdAt < 1050));
    }, 200);
    return () => clearInterval(timer);
  }, [popups.length]);

  // Background Pose Tracker
  const tracker = useTracker({
    kind: 'pose',
    videoRef,
    canvasRef: trackingCanvasRef,
    enabled: camera.status === 'active',
    onFrame: (frame) => {
      const now = performance.now();
      const updated = trackerInstanceRef.current.update(
        frame.pose,
        gameStateRef.current === 'playing',
        (x, y, streak, score, kind) => {
          sceneRef.current?.triggerBurst(x, y, kind);
          const id = popupIdRef.current++;
          setPopups((prev) => [
            ...prev.slice(-4),
            {
              id,
              text: streak > 1 ? `+${score} 🔥 ${streak}x` : `+${score}`,
              x,
              y,
              color: kind === 'crow' ? '#0284c7' : '#d97706',
              createdAt: Date.now(),
            },
          ]);
        }
      );

      if (gameStateRef.current === 'playing' && updated.fruitsCollected >= TARGET_HARVEST_GOAL) {
        setGameState('completed');
        sceneRef.current?.triggerVictoryConfetti();
      }

      if (
        now - lastUiUpdateRef.current >= 75 ||
        updated.fruitsCollected !== telemetry.fruitsCollected
      ) {
        lastUiUpdateRef.current = now;
        setTelemetry(updated);
      }
    },
  });

  // Pointer fallback for quick desktop testing when camera tracking isn't detecting landmarks
  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gameState !== 'playing' || telemetry.isTrackingValid) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      const hand = nx < 0.5 ? 'left' : 'right';
      trackerInstanceRef.current.setSimulatedHand(hand, nx, ny);
      const updated = trackerInstanceRef.current.update(
        undefined,
        true,
        (x, y, streak, score, kind) => {
          sceneRef.current?.triggerBurst(x, y, kind);
          const id = popupIdRef.current++;
          setPopups((prev) => [
            ...prev.slice(-4),
            {
              id,
              text: streak > 1 ? `+${score} 🔥 ${streak}x` : `+${score}`,
              x,
              y,
              color: '#d97706',
              createdAt: Date.now(),
            },
          ]);
        }
      );
      if (updated.fruitsCollected >= TARGET_HARVEST_GOAL) {
        setGameState('completed');
        sceneRef.current?.triggerVictoryConfetti();
      }
      setTelemetry(updated);
    },
    [gameState, telemetry.isTrackingValid]
  );

  const activeMeta = ORCHARD_MODES[selectedMode];

  const calculateStars = (): number => {
    if (telemetry.fruitsCollected < TARGET_HARVEST_GOAL) return 1;
    if (telemetry.symmetryBalance >= 80) return 3;
    if (telemetry.symmetryBalance >= 60) return 2;
    return 1;
  };

  return (
    <div className="orchard-stage" onPointerMove={handleStagePointerMove}>
      {/* 1. Panoramic Sunlit Orchard Backdrop */}
      <div
        className="orchard-backdrop"
        style={{ backgroundImage: `url('/assets/orchard-bg.jpg')` }}
      />
      <div className="orchard-sun-glow" />

      {/* 2. Three.js 3D Harvest Gloves, Fruits, Basket & Butterflies */}
      <div ref={threeContainerRef} className="orchard-3d-layer" />

      {/* 3. Hidden Background Webcam + Optional Mini PIP Corner */}
      <div className={`orchard-pip-dock ${showWebcamPip ? 'visible' : ''}`}>
        <video ref={videoRef} className="orchard-pip-video" playsInline muted autoPlay />
        <canvas ref={trackingCanvasRef} className="orchard-pip-skeleton" />
      </div>

      {/* 4. Floating Harvest Score Popups */}
      {popups.map((p) => (
        <div
          key={p.id}
          className="orchard-score-popup"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, color: p.color }}
        >
          {p.text}
        </div>
      ))}

      {/* Camera / Tracker Error Overlays */}
      {camera.status === 'error' && camera.error && (
        <div className="orchard-error-layer">
          <CameraErrorOverlay
            guidance={describeCameraError(camera.error)}
            onRetry={() => void camera.start()}
          />
        </div>
      )}
      {tracker.status === 'error' && tracker.error && (
        <div className="orchard-error-layer">
          <CameraErrorOverlay
            guidance={describeTrackerError(tracker.error)}
            onRetry={tracker.retry}
          />
        </div>
      )}

      {/* ==================================================================== */}
      {/* MINIMAL IN-GAME HUD                                                  */}
      {/* ==================================================================== */}
      {gameState === 'playing' && (
        <>
          <header className="orchard-hud-bar">
            <div className="orchard-hud-left">
              <div className="orchard-hud-badge">
                <img
                  src="/assets/harvest-crest.jpg"
                  alt="Harvest Crest"
                  className="orchard-hud-crest-img"
                />
                <div className="orchard-hud-stat">
                  <span className="orchard-hud-label">HARVEST</span>
                  <span className="orchard-hud-val">
                    {telemetry.fruitsCollected} <small>/ {telemetry.targetGoal}</small>
                  </span>
                </div>
              </div>

              <div className="orchard-hud-badge gold">
                <div className="orchard-hud-stat">
                  <span className="orchard-hud-label">SCORE</span>
                  <span className="orchard-hud-val">{telemetry.totalScore}</span>
                </div>
              </div>

              {telemetry.streak > 1 && (
                <div className="orchard-hud-streak">
                  <Flame size={16} />
                  <span>{telemetry.streak}x COMBO</span>
                </div>
              )}
            </div>

            <div className="orchard-hud-actions">
              <button
                type="button"
                className="orchard-tool-btn"
                onClick={handleRecenter}
                title="Recalibrate resting shoulder height"
              >
                <Crosshair size={17} />
                <span className="hide-sm">Recenter</span>
              </button>

              <button
                type="button"
                className={`orchard-tool-btn ${showWebcamPip ? 'active' : ''}`}
                onClick={() => setShowWebcamPip((v) => !v)}
                title={showWebcamPip ? 'Hide Camera Preview' : 'Show Camera Preview'}
              >
                {showWebcamPip ? <CameraOff size={17} /> : <Camera size={17} />}
              </button>

              <button
                type="button"
                className="orchard-tool-btn"
                onClick={() => setSoundEnabled((v) => !v)}
                title={soundEnabled ? 'Mute Audio' : 'Enable Audio'}
              >
                {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>

              <button
                type="button"
                className="orchard-tool-btn"
                onClick={handleBackToModes}
                title="Switch Arm Mode"
              >
                <SlidersHorizontal size={17} />
                <span className="hide-sm">{activeMeta.label}</span>
              </button>

              <button
                type="button"
                className="orchard-tool-btn"
                onClick={handleStartGame}
                title="Restart Harvest"
              >
                <RotateCcw size={17} />
              </button>
            </div>
          </header>

          {calibratedToast && (
            <div className="orchard-toast">
              <CheckCircle2 size={16} />
              <span>Shoulder Height Calibrated!</span>
            </div>
          )}

          <div className="orchard-guidance-pill">
            <span className="orchard-guidance-msg">{telemetry.feedbackMessage}</span>
            <span className="orchard-dir-chip">
              {selectedMode === 'crossbody'
                ? telemetry.activeTarget.carriedBy
                  ? `🧺 TO ${telemetry.activeTarget.basketSide?.toUpperCase()} BASKET`
                  : `🍎 GRAB ${telemetry.activeTarget.side.toUpperCase()}`
                : selectedMode === 'wingsweep'
                ? `✨ SWEEP ${telemetry.activeTarget.side.toUpperCase()}`
                : `🙌 REACH ${telemetry.activeTarget.side.toUpperCase()}`}
            </span>
          </div>
        </>
      )}

      {/* ==================================================================== */}
      {/* IMAGE-FIRST LAUNCH PORTAL                                            */}
      {/* ==================================================================== */}
      {gameState === 'ready' && (
        <div className="orchard-lobby">
          <div className="orchard-lobby-hero">
            <div className="orchard-hero-wrap">
              <img
                src="/assets/hero-orchard.jpg"
                alt="Cloud Orchard: Harvest Rush"
                className="orchard-hero-img"
              />
              <div className="orchard-hero-scrim">
                <span className="orchard-kicker">CLOUD ORCHARD · HARVEST RUSH</span>
                <h1>Arm & Shoulder Recovery Adventure</h1>
                <p>
                  Choose an exercise mode below and move your arms naturally to harvest{' '}
                  {TARGET_HARVEST_GOAL} golden orchard treasures!
                </p>
              </div>
            </div>
            <div className={`orchard-cam-badge ${telemetry.isTrackingValid ? 'ready' : ''}`}>
              {telemetry.isTrackingValid
                ? '🟢 Arms Detected · Ready'
                : camera.status === 'active'
                ? '🟡 Step into Camera View'
                : '🔵 Camera Starts on Play'}
            </div>
          </div>

          <div className="orchard-modes-row">
            {MODE_ORDER.map((modeKey) => {
              const meta = ORCHARD_MODES[modeKey];
              const isSelected = selectedMode === modeKey;
              return (
                <button
                  key={modeKey}
                  type="button"
                  className={`orchard-art-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => handleSelectMode(modeKey)}
                >
                  <img src={meta.cardAsset} alt={meta.label} className="orchard-art-img" />
                  <div className="orchard-art-overlay">
                    <span className="orchard-art-sub">{meta.clinicalName}</span>
                    <strong className="orchard-art-title">{meta.label}</strong>
                    <span className="orchard-art-hint">{meta.movementHint}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="orchard-launch-footer">
            <div className="orchard-sens-floating">
              <span className="orchard-sens-label">Reach Effort:</span>
              <div className="orchard-sens-pills">
                {(
                  [
                    { id: 'low', label: 'Full Reach' },
                    { id: 'normal', label: 'Balanced' },
                    { id: 'high', label: 'Assisted' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`orchard-sens-btn ${sensitivity === opt.id ? 'active' : ''}`}
                    onClick={() => setSensitivity(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button type="button" className="orchard-play-cta" onClick={handleStartGame}>
              <Play size={22} fill="currentColor" />
              <span>START HARVEST</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* COUNTDOWN                                                            */}
      {/* ==================================================================== */}
      {gameState === 'countdown' && (
        <div className="orchard-countdown-layer">
          <div className="orchard-countdown-num">{countdownNum}</div>
          <div className="orchard-countdown-sub">
            {activeMeta.label.toUpperCase()} · RELAX SHOULDERS
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VICTORY SUMMARY FOR PATIENT & DOCTOR                                 */}
      {/* ==================================================================== */}
      {gameState === 'completed' && (
        <div className="orchard-victory-backdrop">
          <div className="orchard-victory-card">
            <div className="orchard-victory-medallion">
              <img src="/assets/harvest-crest.jpg" alt="Harvest Medallion" />
            </div>

            <span className="orchard-victory-tag">HARVEST COMPLETE</span>
            <h2 className="orchard-victory-title">{activeMeta.label} Clear!</h2>

            <div className="orchard-stars-row">
              {[1, 2, 3].map((star) => (
                <Award
                  key={star}
                  size={40}
                  className={star <= calculateStars() ? 'star-earned' : 'star-dim'}
                />
              ))}
            </div>

            <div className="orchard-victory-score">
              <span>TOTAL SCORE</span>
              <strong>{telemetry.totalScore}</strong>
            </div>

            <div className="orchard-summary-pills">
              <div className="orchard-stat-pill">
                <span>Left Shoulder Peak</span>
                <strong>{telemetry.peakLeftShoulderDeg}°</strong>
              </div>
              <div className="orchard-stat-pill">
                <span>Right Shoulder Peak</span>
                <strong>{telemetry.peakRightShoulderDeg}°</strong>
              </div>
              <div className="orchard-stat-pill">
                <span>Arm Symmetry</span>
                <strong>{telemetry.symmetryBalance}%</strong>
              </div>
              <div className="orchard-stat-pill">
                <span>Fruits Harvested</span>
                <strong>{telemetry.fruitsCollected}</strong>
              </div>
            </div>

            <div className="orchard-victory-actions">
              <button type="button" className="orchard-play-cta" onClick={handleStartGame}>
                <RotateCcw size={18} />
                <span>PLAY AGAIN</span>
              </button>
              <button type="button" className="orchard-secondary-btn" onClick={handleBackToModes}>
                <SlidersHorizontal size={18} />
                <span>MODES</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
