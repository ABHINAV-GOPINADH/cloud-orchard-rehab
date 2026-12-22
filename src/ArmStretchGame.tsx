import { useRef, useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  Volume2,
  VolumeX,
  Play,
  Camera,
  CameraOff,
  Award,
  Crosshair,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import { useCamera } from '@/hooks/useCamera';
import { useTracker } from '@/hooks/useTracker';
import { describeCameraError } from '@/services/camera/errorMessages';
import { describeTrackerError } from '@/services/tracking/errorMessages';
import {
  ARM_GAMES,
  ArmStretchTracker,
  playSoftTick,
  startAmbientMusic,
  stopAmbientMusic,
  TARGET_GOAL,
} from './analytics';
import { ArmStretchScene3D } from './ArmStretchScene3D';
import type {
  ArmGameId,
  ArmStretchTelemetry,
  FloatingScorePopup,
  GameState,
  ReachSensitivity,
} from './types';
import './familyGame.css';

const GAME_ORDER: ArmGameId[] = ['front', 'sides', 'clockwise', 'anticlockwise'];

function getInitialGameFromUrl(): ArmGameId {
  if (typeof window === 'undefined') return 'front';
  const param = new URLSearchParams(window.location.search).get('game');
  if (param && GAME_ORDER.includes(param as ArmGameId)) {
    return param as ArmGameId;
  }
  return 'front';
}

export default function ArmStretchGame() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackingCanvasRef = useRef<HTMLCanvasElement>(null);
  const threeContainerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ArmStretchScene3D | null>(null);

  const [activeGame, setActiveGame] = useState<ArmGameId>(getInitialGameFromUrl);
  const trackerInstanceRef = useRef<ArmStretchTracker>(new ArmStretchTracker());
  const lastUiUpdateRef = useRef<number>(0);
  const popupIdRef = useRef<number>(1);

  const [gameState, setGameState] = useState<GameState>('ready');
  const [sensitivity, setSensitivity] = useState<ReachSensitivity>('normal');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showWebcamPip, setShowWebcamPip] = useState<boolean>(false);
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [popups, setPopups] = useState<FloatingScorePopup[]>([]);
  const [recenteredNote, setRecenteredNote] = useState<boolean>(false);

  const gameStateRef = useRef<GameState>(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    trackerInstanceRef.current.setGame(activeGame);
  }, [activeGame]);

  useEffect(() => {
    trackerInstanceRef.current.sensitivity = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    trackerInstanceRef.current.soundEnabled = soundEnabled;
    if (!soundEnabled || gameState !== 'playing') {
      stopAmbientMusic();
    } else {
      startAmbientMusic();
    }
  }, [soundEnabled, gameState]);

  useEffect(() => () => stopAmbientMusic(), []);

  const [telemetry, setTelemetry] = useState<ArmStretchTelemetry>(() =>
    trackerInstanceRef.current.buildTelemetry(
      false,
      ARM_GAMES[activeGame].description,
      ARM_GAMES[activeGame].tag
    )
  );

  const camera = useCamera(videoRef);

  useEffect(() => {
    if (camera.status === 'idle') {
      void camera.start();
    }
  }, [camera]);

  // Three.js low-poly 3D scene loop
  useEffect(() => {
    const container = threeContainerRef.current;
    if (!container) return;

    const scene3D = new ArmStretchScene3D(container);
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
        inst.gameId,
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

  // Gentle countdown sequence
  useEffect(() => {
    if (gameState !== 'countdown') return;
    if (soundEnabled) playSoftTick(countdownNum === 1);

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

  const handleSelectGame = useCallback(
    (id: ArmGameId) => {
      setActiveGame(id);
      trackerInstanceRef.current.setGame(id);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('game', id);
        window.history.replaceState({}, '', url.toString());
      }
      setTelemetry(
        trackerInstanceRef.current.buildTelemetry(
          telemetry.isTrackingValid,
          ARM_GAMES[id].description,
          ARM_GAMES[id].tag
        )
      );
    },
    [telemetry.isTrackingValid]
  );

  const handleStart = useCallback(() => {
    if (camera.status !== 'active') {
      void camera.start();
    }
    trackerInstanceRef.current.setGame(activeGame);
    trackerInstanceRef.current.calibrateNeutral();
    setPopups([]);
    setCountdownNum(3);
    setGameState('countdown');
  }, [camera, activeGame]);

  const handleOpenModeScreen = useCallback(() => {
    stopAmbientMusic();
    trackerInstanceRef.current.reset();
    setPopups([]);
    setGameState('ready');
  }, []);

  const handleRecenter = useCallback(() => {
    trackerInstanceRef.current.calibrateNeutral();
    setRecenteredNote(true);
    setTimeout(() => setRecenteredNote(false), 1600);
  }, []);

  // Prune floating gentle score popups
  useEffect(() => {
    if (popups.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setPopups((prev) => prev.filter((p) => now - p.createdAt < 1000));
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
        (x, y, score) => {
          sceneRef.current?.triggerSoftSparkle(x, y);
          const id = popupIdRef.current++;
          setPopups((prev) => [
            ...prev.slice(-4),
            { id, text: `+${score}`, x, y, createdAt: Date.now() },
          ]);
        }
      );

      if (gameStateRef.current === 'playing' && updated.targetsCollected >= TARGET_GOAL) {
        stopAmbientMusic();
        setGameState('completed');
        sceneRef.current?.triggerGentleCelebration();
      }

      if (
        now - lastUiUpdateRef.current >= 75 ||
        updated.targetsCollected !== telemetry.targetsCollected
      ) {
        lastUiUpdateRef.current = now;
        setTelemetry(updated);
      }
    },
  });

  // Gentle pointer fallback when camera tracking isn't active in room
  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (gameState !== 'playing' || telemetry.isTrackingValid) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      const hand = nx < 0.5 ? 'left' : 'right';
      trackerInstanceRef.current.setSimulatedHand(hand, nx, ny);
      const updated = trackerInstanceRef.current.update(undefined, true, (x, y, score) => {
        sceneRef.current?.triggerSoftSparkle(x, y);
        const id = popupIdRef.current++;
        setPopups((prev) => [
          ...prev.slice(-4),
          { id, text: `+${score}`, x, y, createdAt: Date.now() },
        ]);
      });
      if (updated.targetsCollected >= TARGET_GOAL) {
        stopAmbientMusic();
        setGameState('completed');
        sceneRef.current?.triggerGentleCelebration();
      }
      setTelemetry(updated);
    },
    [gameState, telemetry.isTrackingValid]
  );

  const gameMeta = ARM_GAMES[activeGame];

  const calculateStars = (): number => {
    if (telemetry.targetsCollected < TARGET_GOAL) return 1;
    if (telemetry.symmetryBalance >= 80) return 3;
    if (telemetry.symmetryBalance >= 60) return 2;
    return 1;
  };

  return (
    <div className="hm-stage" onPointerMove={handlePointerMove}>
      {/* Soft Painted Sky Background with edge clouds & clear center */}
      <div
        className="hm-sky-bg"
        style={{ backgroundImage: `url('/assets/family-sky-bg.jpg')` }}
      />

      {/* Low-Poly 3D Game Canvas */}
      <div ref={threeContainerRef} className="hm-3d-layer" />

      {/* Hidden Background Camera / Optional Corner PIP */}
      <div className={`hm-pip-dock ${showWebcamPip ? 'visible' : ''}`}>
        <video ref={videoRef} className="hm-pip-video" playsInline muted autoPlay />
        <canvas ref={trackingCanvasRef} className="hm-pip-skeleton" />
      </div>

      {/* Gentle Floating Score Pop-ups */}
      {popups.map((p) => (
        <div
          key={p.id}
          className="hm-score-popup"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
        >
          {p.text}
        </div>
      ))}

      {/* Soft Friendly Camera Guidance if Camera Unavailable */}
      {camera.status === 'error' && camera.error && (
        <div className="hm-soft-notice-overlay">
          <div className="hm-soft-notice-card">
            <h3>{describeCameraError(camera.error).title}</h3>
            <p>{describeCameraError(camera.error).message}</p>
            <button type="button" className="hm-start-btn" onClick={() => void camera.start()}>
              Try Again Gently
            </button>
          </div>
        </div>
      )}
      {tracker.status === 'error' && tracker.error && (
        <div className="hm-soft-notice-overlay">
          <div className="hm-soft-notice-card">
            <h3>{describeTrackerError(tracker.error).title}</h3>
            <p>{describeTrackerError(tracker.error).message}</p>
            <button type="button" className="hm-start-btn" onClick={tracker.retry}>
              Try Again Gently
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* IN-GAME SCREEN (Rule 5 exact layout)                                 */}
      {/* ==================================================================== */}
      {gameState === 'playing' && (
        <>
          <header className="hm-hud-top">
            {/* Top left: white box for progress, cream box for score with bold orange number */}
            <div className="hm-hud-left">
              <div className="hm-progress-box">
                <span className="hm-box-label">PROGRESS</span>
                <span className="hm-progress-val">
                  {telemetry.targetsCollected} / {telemetry.targetGoal}
                </span>
              </div>

              <div className="hm-score-box">
                <span className="hm-box-label">SCORE</span>
                <span className="hm-score-val">{telemetry.totalScore}</span>
              </div>
            </div>

            {/* Top right: round white buttons in exact order: Recenter, Camera, Sound, Mode, Restart */}
            <div className="hm-hud-right">
              <button
                type="button"
                className="hm-circle-btn"
                onClick={handleRecenter}
                title="Recenter"
                aria-label="Recenter"
              >
                <Crosshair size={18} />
              </button>

              <button
                type="button"
                className={`hm-circle-btn ${showWebcamPip ? 'active' : ''}`}
                onClick={() => setShowWebcamPip((v) => !v)}
                title="Camera"
                aria-label="Camera"
              >
                {showWebcamPip ? <CameraOff size={18} /> : <Camera size={18} />}
              </button>

              <button
                type="button"
                className="hm-circle-btn"
                onClick={() => setSoundEnabled((v) => !v)}
                title="Sound"
                aria-label="Sound"
              >
                {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>

              <button
                type="button"
                className="hm-circle-btn"
                onClick={handleOpenModeScreen}
                title="Mode"
                aria-label="Mode"
              >
                <Layers size={18} />
              </button>

              <button
                type="button"
                className="hm-circle-btn"
                onClick={handleStart}
                title="Restart"
                aria-label="Restart"
              >
                <RotateCcw size={18} />
              </button>
            </div>
          </header>

          {recenteredNote && (
            <div className="hm-toast">
              <CheckCircle2 size={16} />
              <span>Centered comfortably!</span>
            </div>
          )}

          {/* Bottom centre: one white pill with a short instruction and a blue action tag */}
          <div className="hm-bottom-pill">
            <span className="hm-bottom-text">{telemetry.feedbackMessage}</span>
            <span className="hm-action-tag">{telemetry.actionTag}</span>
          </div>
        </>
      )}

      {/* ==================================================================== */}
      {/* START SCREEN (Rule 4 exact order, blurred game scene behind)         */}
      {/* ==================================================================== */}
      {gameState === 'ready' && (
        <div className="hm-start-backdrop">
          <div className="hm-start-container">
            {/* 1. Big rounded banner */}
            <div className="hm-banner">
              <img
                src={gameMeta.bannerAsset}
                alt={gameMeta.title}
                className="hm-banner-img"
              />
              <div className="hm-banner-scrim">
                <div className="hm-status-chip">
                  <span className="hm-status-dot" />
                  <span>
                    {telemetry.isTrackingValid
                      ? 'Arms Ready'
                      : camera.status === 'active'
                      ? 'Position Arms'
                      : 'Camera Ready'}
                  </span>
                </div>

                <div className="hm-banner-copy">
                  <span className="hm-yellow-tag">{gameMeta.tag}</span>
                  <h1>{gameMeta.title}</h1>
                  <p>{gameMeta.description}</p>
                </div>
              </div>
            </div>

            {/* 2. Row of rounded mode/game cards */}
            <div className="hm-cards-row">
              {GAME_ORDER.map((id) => {
                const meta = ARM_GAMES[id];
                const isSelected = activeGame === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`hm-mode-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelectGame(id)}
                  >
                    <img src={meta.cardAsset} alt={meta.title} className="hm-mode-card-img" />
                    <div className="hm-mode-card-scrim">
                      <span className="hm-card-yellow-label">{meta.tag}</span>
                      <strong>{meta.title}</strong>
                      <span className="hm-card-instruction">{meta.cardInstruction}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 3. Bottom left sensitivity pill + Bottom right orange start button */}
            <div className="hm-start-bottom">
              <div className="hm-sens-pill">
                {(
                  [
                    { id: 'low', label: 'Ultra Gentle' },
                    { id: 'normal', label: 'Calm' },
                    { id: 'high', label: 'Responsive' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`hm-sens-option ${sensitivity === opt.id ? 'active' : ''}`}
                    onClick={() => setSensitivity(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button type="button" className="hm-start-btn" onClick={handleStart}>
                <Play size={20} fill="currentColor" />
                <span>Start Game</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* CALM COUNTDOWN                                                       */}
      {/* ==================================================================== */}
      {gameState === 'countdown' && (
        <div className="hm-countdown-overlay">
          <div className="hm-countdown-num">{countdownNum}</div>
          <div className="hm-countdown-label">{gameMeta.title}</div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* GENTLE CELEBRATION SCREEN                                            */}
      {/* ==================================================================== */}
      {gameState === 'completed' && (
        <div className="hm-start-backdrop">
          <div className="hm-victory-box">
            <span className="hm-yellow-tag">WELL DONE</span>
            <h2 className="hm-victory-title">You Did It!</h2>

            <div className="hm-stars-row">
              {[1, 2, 3].map((star) => (
                <Award
                  key={star}
                  size={38}
                  className={star <= calculateStars() ? 'hm-star-gold' : 'hm-star-soft'}
                />
              ))}
            </div>

            <div className="hm-score-box hm-victory-score">
              <span className="hm-box-label">FINAL SCORE</span>
              <span className="hm-score-val">{telemetry.totalScore}</span>
            </div>

            <div className="hm-victory-metrics">
              <div className="hm-metric-pill">
                <span>Left Arm Reach</span>
                <strong>{telemetry.peakLeftShoulderDeg}°</strong>
              </div>
              <div className="hm-metric-pill">
                <span>Right Arm Reach</span>
                <strong>{telemetry.peakRightShoulderDeg}°</strong>
              </div>
              <div className="hm-metric-pill">
                <span>Arm Balance</span>
                <strong>{telemetry.symmetryBalance}%</strong>
              </div>
              <div className="hm-metric-pill">
                <span>Targets Reached</span>
                <strong>{telemetry.targetsCollected}</strong>
              </div>
            </div>

            <div className="hm-victory-actions">
              <button type="button" className="hm-start-btn" onClick={handleStart}>
                <RotateCcw size={18} />
                <span>Play Again</span>
              </button>
              <button type="button" className="hm-white-btn" onClick={handleOpenModeScreen}>
                <Layers size={18} />
                <span>Other Games</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
