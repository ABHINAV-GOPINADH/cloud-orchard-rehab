import * as THREE from 'three';
import { CIRCLE_NODES_COUNT, getCircleNodePosition } from './analytics';
import { FAMILY_THEME } from './theme';
import type { ArmGameId, GameState, HandCursor, StretchTarget } from './types';

interface SoftSparkle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface PastelCloud {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  speed: number;
  phase: number;
}

/**
 * Low-poly flat-shaded Three.js scene following the HappyMoves One-Family aesthetic:
 * - Blue (#1E88E5) and White (#FFFFFF) low-poly player hand gliders
 * - Gold (#FFC107) and Orange (#F57C00) low-poly targets with thin glowing rings
 * - Soft pastel low-poly side clouds and gentle sparkles (no dark/neon colors)
 */
export class ArmStretchScene3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  private leftHandGroup: THREE.Group;
  private rightHandGroup: THREE.Group;

  private targetGroup: THREE.Group;
  private targetGem!: THREE.Group;
  private targetRing!: THREE.Mesh;

  private orbitGroup: THREE.Group;
  private orbitNodeMeshes: THREE.Mesh[] = [];
  private orbitGuideArrow!: THREE.Mesh;

  private sideClouds: PastelCloud[] = [];
  private sparkles: SoftSparkle[] = [];
  private expandHalo: { mesh: THREE.Mesh; life: number; maxLife: number } | null = null;

  private halfW = 8;
  private halfH = 4.5;
  private readonly camZ = 11.5;
  private readonly fov = 44;

  private disposed = false;
  private lastTime = performance.now();

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const aspect = w / h;

    this.camera = new THREE.PerspectiveCamera(this.fov, aspect, 0.1, 100);
    this.camera.position.set(0, 0, this.camZ);

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.pointerEvents = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.updateBounds(aspect);
    this.setupLights();

    this.leftHandGroup = this.buildLowPolyPlayerGlider();
    this.rightHandGroup = this.buildLowPolyPlayerGlider();
    this.scene.add(this.leftHandGroup, this.rightHandGroup);

    this.targetGroup = this.buildLowPolyTarget();
    this.scene.add(this.targetGroup);

    this.orbitGroup = this.buildOrbitTrack();
    this.scene.add(this.orbitGroup);

    this.buildSoftSideClouds();
  }

  private updateBounds(aspect: number): void {
    this.halfH = Math.tan(THREE.MathUtils.degToRad(this.fov / 2)) * this.camZ;
    this.halfW = this.halfH * aspect;
  }

  private normToWorld(nx: number, ny: number): { x: number; y: number } {
    return {
      x: (nx - 0.5) * (this.halfW * 2),
      y: (0.5 - ny) * (this.halfH * 2),
    };
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xfde2c8, 1.55);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.4);
    sun.position.set(5, 9, 9);
    this.scene.add(sun);
  }

  /** Bright blue (#1E88E5) and white (#FFFFFF) low-poly player hand glider */
  private buildLowPolyPlayerGlider(): THREE.Group {
    const g = new THREE.Group();

    const blueMat = new THREE.MeshStandardMaterial({
      color: FAMILY_THEME.colors.blue,
      flatShading: true,
      roughness: 0.45,
      metalness: 0.05,
    });

    const whiteMat = new THREE.MeshStandardMaterial({
      color: FAMILY_THEME.colors.white,
      flatShading: true,
      roughness: 0.4,
      metalness: 0.05,
    });

    // Low-poly diamond wing body
    const wingGeo = new THREE.OctahedronGeometry(0.46, 0);
    const wing = new THREE.Mesh(wingGeo, blueMat);
    wing.scale.set(1.35, 0.95, 0.48);
    g.add(wing);

    // Pure white low-poly inner core
    const coreGeo = new THREE.OctahedronGeometry(0.26, 0);
    const core = new THREE.Mesh(coreGeo, whiteMat);
    core.position.z = 0.14;
    core.scale.set(1.0, 1.0, 0.65);
    g.add(core);

    // Clean thin white outer ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.032, 8, 28),
      new THREE.MeshBasicMaterial({
        color: FAMILY_THEME.colors.white,
        transparent: true,
        opacity: 0.85,
      })
    );
    g.add(ring);

    g.scale.setScalar(0.88);
    return g;
  }

  /** Low-poly Gold (#FFC107) & Orange (#F57C00) target star with soft thin outer ring */
  private buildLowPolyTarget(): THREE.Group {
    const group = new THREE.Group();

    const goldMat = new THREE.MeshStandardMaterial({
      color: FAMILY_THEME.colors.gold,
      emissive: FAMILY_THEME.colors.orange,
      emissiveIntensity: 0.3,
      flatShading: true,
      roughness: 0.3,
      metalness: 0.15,
    });

    const orangeMat = new THREE.MeshStandardMaterial({
      color: FAMILY_THEME.colors.orange,
      emissive: FAMILY_THEME.colors.gold,
      emissiveIntensity: 0.25,
      flatShading: true,
      roughness: 0.35,
      metalness: 0.1,
    });

    this.targetGem = new THREE.Group();
    const oct1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), goldMat);
    const oct2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.40, 0), orangeMat);
    oct2.rotation.y = Math.PI / 4;
    oct2.rotation.z = Math.PI / 4;
    this.targetGem.add(oct1, oct2);
    group.add(this.targetGem);

    // Thin outer golden halo ring
    this.targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.042, 8, 36),
      new THREE.MeshBasicMaterial({
        color: FAMILY_THEME.colors.gold,
        transparent: true,
        opacity: 0.82,
      })
    );
    group.add(this.targetRing);

    return group;
  }

  /** Gentle low-poly circular path + 6 nodes for Clockwise / Anticlockwise rotation games */
  private buildOrbitTrack(): THREE.Group {
    const g = new THREE.Group();

    // Soft dashed/thin translucent golden ring centered at (0.5, 0.48)
    const center = this.normToWorld(0.5, 0.48);
    const edgeRight = this.normToWorld(0.70, 0.48);
    const edgeTop = this.normToWorld(0.5, 0.26);
    const rx = Math.abs(edgeRight.x - center.x);
    const ry = Math.abs(edgeTop.y - center.y);

    const track = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.02, 8, 48),
      new THREE.MeshBasicMaterial({
        color: FAMILY_THEME.colors.gold,
        transparent: true,
        opacity: 0.42,
      })
    );
    track.position.set(center.x, center.y, -0.2);
    track.scale.set(rx, ry, 1);
    g.add(track);

    for (let i = 0; i < CIRCLE_NODES_COUNT; i++) {
      const node = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.24, 0),
        new THREE.MeshStandardMaterial({
          color: FAMILY_THEME.colors.cream,
          flatShading: true,
          roughness: 0.4,
        })
      );
      this.orbitNodeMeshes.push(node);
      g.add(node);
    }

    // Soft low-poly directional chevron gliding around the circle
    const arrowGeo = new THREE.ConeGeometry(0.2, 0.42, 4);
    this.orbitGuideArrow = new THREE.Mesh(
      arrowGeo,
      new THREE.MeshStandardMaterial({
        color: FAMILY_THEME.colors.orange,
        flatShading: true,
        roughness: 0.35,
      })
    );
    g.add(this.orbitGuideArrow);

    return g;
  }

  /** Friendly low-poly cream/white clouds along left and right edges only (center clear) */
  private buildSoftSideClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: FAMILY_THEME.colors.white,
      flatShading: true,
      roughness: 0.9,
      transparent: true,
      opacity: 0.78,
    });

    for (let i = 0; i < 6; i++) {
      const cluster = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.55 + p * 0.12, 1),
          cloudMat
        );
        puff.position.set((p - 1) * 0.65, (p % 2) * 0.2, 0);
        puff.scale.y = 0.68;
        cluster.add(puff);
      }
      const isLeft = i % 2 === 0;
      const baseX = (isLeft ? -1 : 1) * (6.0 + (i % 3) * 0.9);
      const baseY = -2.2 + (i % 3) * 2.1;
      cluster.position.set(baseX, baseY, -4 - (i % 2) * 2);
      this.scene.add(cluster);
      this.sideClouds.push({
        group: cluster,
        baseX,
        baseY,
        speed: 0.45 + (i % 3) * 0.15,
        phase: i * 1.1,
      });
    }
  }

  triggerSoftSparkle(nx: number, ny: number): void {
    const { x, y } = this.normToWorld(nx, ny);
    const palette = [FAMILY_THEME.colors.gold, FAMILY_THEME.colors.orange, FAMILY_THEME.colors.white];

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
      mesh.position.set(x, y, 0.3);

      const angle = (Math.PI * 2 * i) / 16;
      const speed = 2.0 + Math.random() * 2.2;
      this.scene.add(mesh);
      this.sparkles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: (Math.random() - 0.5) * 1.5,
        life: 0,
        maxLife: 0.68,
      });
    }

    if (this.expandHalo) this.scene.remove(this.expandHalo.mesh);
    const wave = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.04, 8, 32),
      new THREE.MeshBasicMaterial({
        color: FAMILY_THEME.colors.gold,
        transparent: true,
        opacity: 0.75,
      })
    );
    wave.position.set(x, y, 0.25);
    this.scene.add(wave);
    this.expandHalo = { mesh: wave, life: 0, maxLife: 0.55 };
  }

  triggerGentleCelebration(): void {
    const colors = [
      FAMILY_THEME.colors.gold,
      FAMILY_THEME.colors.orange,
      FAMILY_THEME.colors.blueSoft,
      FAMILY_THEME.colors.white,
    ];
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.92,
      });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), mat);
      mesh.position.set(
        (Math.random() - 0.5) * this.halfW * 1.3,
        this.halfH * 0.8 + Math.random() * 1.5,
        (Math.random() - 0.5) * 2
      );
      this.scene.add(mesh);
      this.sparkles.push({
        mesh,
        vx: (Math.random() - 0.5) * 1.8,
        vy: -(1.6 + Math.random() * 1.8),
        vz: (Math.random() - 0.5) * 1.2,
        life: 0,
        maxLife: 2.4,
      });
    }
  }

  resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.updateBounds(aspect);
  }

  renderFrame(
    leftHand: HandCursor,
    rightHand: HandCursor,
    target: StretchTarget,
    gameId: ArmGameId,
    gameState: GameState
  ): void {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const t = now * 0.001;

    // 1. Update Blue & White Player Gliders (soft float when ready, smooth track when playing)
    const updateHand = (cursor: HandCursor, group: THREE.Group, isLeft: boolean) => {
      if (gameState === 'ready') {
        group.visible = true;
        const p = this.normToWorld(isLeft ? 0.34 : 0.66, 0.52);
        group.position.set(p.x, p.y + Math.sin(t * 1.6 + (isLeft ? 0 : 1)) * 0.14, 0.9);
        group.rotation.set(0.1, t * 0.4, isLeft ? 0.15 : -0.15);
        return;
      }

      group.visible = (gameState === 'playing' || gameState === 'countdown') && cursor.visible;
      if (!group.visible) return;
      const p = this.normToWorld(cursor.x, cursor.y);
      group.position.set(p.x, p.y, 1.0);
      group.rotation.z = (0.5 - cursor.x) * 0.45;
      group.rotation.y = Math.sin(t * 1.8) * 0.18;
    };
    updateHand(leftHand, this.leftHandGroup, true);
    updateHand(rightHand, this.rightHandGroup, false);

    // 2. Update Gold Target Star
    this.targetGroup.visible = gameState === 'playing' || gameState === 'countdown';
    const tp = this.normToWorld(target.x, target.y);
    this.targetGroup.position.set(tp.x, tp.y + Math.sin(t * 2.4) * 0.08, 0.45);
    this.targetGem.rotation.y = t * 1.3;
    this.targetGem.rotation.x = Math.sin(t * 1.1) * 0.25;
    this.targetRing.scale.setScalar(1 + Math.sin(t * 3.0) * 0.07);

    // 3. Orbit Path & Nodes for Clockwise / Anticlockwise games
    const isCircle = gameId === 'clockwise' || gameId === 'anticlockwise';
    this.orbitGroup.visible = isCircle && (gameState === 'playing' || gameState === 'countdown');
    if (this.orbitGroup.visible && (gameId === 'clockwise' || gameId === 'anticlockwise')) {
      const currentIdx = target.circleStep ?? 0;
      for (let i = 0; i < CIRCLE_NODES_COUNT; i++) {
        const node = this.orbitNodeMeshes[i];
        const pos = getCircleNodePosition(gameId, i);
        const wp = this.normToWorld(pos.x, pos.y);
        node.position.set(wp.x, wp.y, 0.15);
        node.rotation.y = t * 0.9 + i;

        const mat = node.material as THREE.MeshStandardMaterial;
        if (i === currentIdx) {
          node.visible = false; // Main target star occupies this slot
        } else if (i < currentIdx) {
          node.visible = true;
          mat.color.set(FAMILY_THEME.colors.gold);
          node.scale.setScalar(0.85);
        } else {
          node.visible = true;
          mat.color.set(FAMILY_THEME.colors.cream);
          node.scale.setScalar(0.68);
        }
      }

      // Gently animate guide arrow along the circle direction
      const dir = gameId === 'clockwise' ? 1 : -1;
      const guideAngle = -Math.PI / 2 + dir * (t * 1.15);
      const gx = 0.5 + Math.cos(guideAngle) * 0.20;
      const gy = 0.48 + Math.sin(guideAngle) * 0.22;
      const gp = this.normToWorld(gx, gy);
      this.orbitGuideArrow.position.set(gp.x, gp.y, 0.25);
      // Tangent angle in world space (+y is up)
      const tx = -dir * Math.sin(guideAngle);
      const ty = -dir * Math.cos(guideAngle);
      this.orbitGuideArrow.rotation.z = Math.atan2(ty, tx) - Math.PI / 2;
    }

    // 4. Gently bob side clouds
    for (const c of this.sideClouds) {
      c.group.position.y = c.baseY + Math.sin(t * c.speed + c.phase) * 0.22;
    }

    // 5. Update soft sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const p = this.sparkles[i];
      p.life += dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.y += 2.5 * dt;

      const ratio = 1 - p.life / p.maxLife;
      if (ratio <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.sparkles.splice(i, 1);
      } else {
        p.mesh.scale.setScalar(Math.max(0.15, ratio));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.85;
      }
    }

    if (this.expandHalo) {
      this.expandHalo.life += dt;
      const prog = this.expandHalo.life / this.expandHalo.maxLife;
      if (prog >= 1) {
        this.scene.remove(this.expandHalo.mesh);
        this.expandHalo.mesh.geometry.dispose();
        (this.expandHalo.mesh.material as THREE.Material).dispose();
        this.expandHalo = null;
      } else {
        this.expandHalo.mesh.scale.setScalar(1 + prog * 1.9);
        (this.expandHalo.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.7;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
