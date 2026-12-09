import * as THREE from 'three';
import type {
  CollectibleKind,
  GameState,
  HandCursor,
  OrchardMode,
  OrchardTarget,
} from './types';

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface Butterfly {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  phase: number;
  speed: number;
  baseX: number;
  baseY: number;
}

/**
 * Three.js 3D Interactive Orchard Engine:
 * - Two magical 3D Harvest Gloves tracking left & right hands
 * - 3D Glossy Apples, Ripe Peaches, Orchard Blossoms, Starfruits, & Animated Crows
 * - 3D Woven Harvest Basket (target drop zone in Cross-Body mode)
 * - Fluttering 3D Butterflies & Juicy Harvest Particle Bursts
 */
export class OrchardScene3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  private leftGlove: THREE.Group;
  private rightGlove: THREE.Group;

  private targetRoot: THREE.Group;
  private targetModels: Record<CollectibleKind, THREE.Group>;
  private targetHalo!: THREE.Mesh;
  private crowLeftWing!: THREE.Mesh;
  private crowRightWing!: THREE.Mesh;

  private basketGroup: THREE.Group;
  private basketGlowRing!: THREE.Mesh;
  private arcGuideGroup: THREE.Group;
  private arcDots: THREE.Mesh[] = [];

  private butterflies: Butterfly[] = [];
  private particles: BurstParticle[] = [];
  private shockwave: { mesh: THREE.Mesh; life: number; maxLife: number } | null = null;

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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.renderer.domElement.style.position = 'absolute';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.pointerEvents = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.updateBounds(aspect);
    this.setupLights();

    this.leftGlove = this.buildGloveModel(0x10b981, true);
    this.rightGlove = this.buildGloveModel(0x0ea5e9, false);
    this.scene.add(this.leftGlove, this.rightGlove);

    this.targetRoot = new THREE.Group();
    this.targetModels = {
      apple: this.buildAppleModel(),
      peach: this.buildPeachModel(),
      blossom: this.buildBlossomModel(),
      starfruit: this.buildStarfruitModel(),
      crow: this.buildCrowModel(),
    };
    Object.values(this.targetModels).forEach((m) => this.targetRoot.add(m));

    this.targetHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.045, 12, 42),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.75 })
    );
    this.targetRoot.add(this.targetHalo);
    this.scene.add(this.targetRoot);

    this.basketGroup = this.buildBasketModel();
    this.scene.add(this.basketGroup);

    this.arcGuideGroup = new THREE.Group();
    this.buildArcGuide();
    this.scene.add(this.arcGuideGroup);

    this.buildButterflies();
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
    const hemi = new THREE.HemisphereLight(0xfef9c3, 0x86efac, 1.5);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 2.2);
    sun.position.set(5, 9, 8);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x38bdf8, 0.9);
    fill.position.set(-6, -2, 6);
    this.scene.add(fill);
  }

  private buildGloveModel(accentHex: number, isLeft: boolean): THREE.Group {
    const g = new THREE.Group();

    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.08,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.25,
      metalness: 0.3,
      emissive: accentHex,
      emissiveIntensity: 0.25,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.2,
      metalness: 0.85,
    });

    // Palm
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), gloveMat);
    palm.scale.set(1.05, 1.15, 0.55);
    g.add(palm);

    // 4 fingers
    for (let i = 0; i < 4; i++) {
      const fx = (i - 1.5) * 0.14;
      const fh = i === 1 || i === 2 ? 0.36 : 0.28;
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, fh, 8, 10), gloveMat);
      finger.position.set(fx, 0.36 + fh * 0.3, 0);
      g.add(finger);
    }

    // Thumb
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 8, 10), gloveMat);
    thumb.position.set(isLeft ? 0.34 : -0.34, 0.08, 0.05);
    thumb.rotation.z = isLeft ? -0.65 : 0.65;
    g.add(thumb);

    // Cuff + Gold Ring
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.24, 18), cuffMat);
    cuff.position.set(0, -0.4, 0);
    g.add(cuff);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.04, 10, 24), goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, -0.3, 0);
    g.add(ring);

    // Soft glowing cursor halo behind glove
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.64, 32),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    aura.position.z = -0.25;
    g.add(aura);

    g.scale.setScalar(0.85);
    return g;
  }

  private buildAppleModel(): THREE.Group {
    const g = new THREE.Group();
    const appleMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.18,
      metalness: 0.15,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.15,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 20), appleMat);
    body.scale.set(1.06, 0.94, 1.06);
    g.add(body);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.05, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 })
    );
    stem.position.y = 0.52;
    g.add(stem);

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 })
    );
    leaf.scale.set(1.4, 0.35, 0.7);
    leaf.position.set(0.18, 0.56, 0);
    leaf.rotation.z = 0.35;
    g.add(leaf);

    return g;
  }

  private buildPeachModel(): THREE.Group {
    const g = new THREE.Group();
    const peachMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      roughness: 0.32,
      metalness: 0.1,
      emissive: 0xc2410c,
      emissiveIntensity: 0.18,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 20), peachMat);
    body.scale.set(1.04, 0.98, 1.0);
    g.add(body);

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.5 })
    );
    leaf.scale.set(1.5, 0.3, 0.6);
    leaf.position.set(0.15, 0.52, 0);
    leaf.rotation.z = 0.4;
    g.add(leaf);

    return g;
  }

  private buildBlossomModel(): THREE.Group {
    const g = new THREE.Group();
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xbe185d,
      emissiveIntensity: 0.2,
      roughness: 0.3,
    });

    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 * i) / 5;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), petalMat);
      petal.scale.set(1.1, 1.3, 0.45);
      petal.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
      petal.rotation.z = a - Math.PI / 2;
      g.add(petal);
    }

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 14, 14),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.5,
      })
    );
    g.add(core);
    return g;
  }

  private buildStarfruitModel(): THREE.Group {
    const g = new THREE.Group();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.78,
    });
    const oct1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), starMat);
    const oct2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), starMat);
    oct2.rotation.y = Math.PI / 4;
    oct2.rotation.z = Math.PI / 4;
    g.add(oct1, oct2);
    return g;
  }

  private buildCrowModel(): THREE.Group {
    const g = new THREE.Group();
    const crowMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.2,
    });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), crowMat);
    body.scale.set(1.0, 0.85, 1.3);
    g.add(body);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 10), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.04, 0.48);
    g.add(beak);

    const wingGeo = new THREE.BoxGeometry(0.65, 0.06, 0.32);
    this.crowLeftWing = new THREE.Mesh(wingGeo, crowMat);
    this.crowLeftWing.position.set(-0.42, 0.08, 0);
    g.add(this.crowLeftWing);

    this.crowRightWing = new THREE.Mesh(wingGeo, crowMat);
    this.crowRightWing.position.set(0.42, 0.08, 0);
    g.add(this.crowRightWing);

    return g;
  }

  private buildBasketModel(): THREE.Group {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.62, 0.72, 20), woodMat);
    g.add(body);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.11, 12, 32), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.36;
    g.add(rim);

    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.06, 10, 28, Math.PI),
      rimMat
    );
    handle.position.y = 0.35;
    g.add(handle);

    this.basketGlowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.06, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
    );
    this.basketGlowRing.rotation.x = Math.PI / 2;
    this.basketGlowRing.position.y = 0.36;
    g.add(this.basketGlowRing);

    g.rotation.x = 0.25;
    return g;
  }

  private buildArcGuide(): void {
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.82,
    });
    for (let i = 0; i < 9; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), dotMat);
      this.arcDots.push(dot);
      this.arcGuideGroup.add(dot);
    }
  }

  private buildButterflies(): void {
    const colors = [0x38bdf8, 0xf472b6, 0xfbbf24, 0xa78bfa, 0x34d399];
    for (let i = 0; i < 5; i++) {
      const group = new THREE.Group();
      const wingMat = new THREE.MeshStandardMaterial({
        color: colors[i],
        emissive: colors[i],
        emissiveIntensity: 0.25,
        side: THREE.DoubleSide,
        roughness: 0.4,
      });

      const wingGeo = new THREE.CircleGeometry(0.18, 10);
      const leftWing = new THREE.Mesh(wingGeo, wingMat);
      leftWing.position.x = -0.14;
      const rightWing = new THREE.Mesh(wingGeo, wingMat);
      rightWing.position.x = 0.14;

      group.add(leftWing, rightWing);
      const baseX = (Math.random() - 0.5) * 11;
      const baseY = -1.5 + Math.random() * 4.5;
      group.position.set(baseX, baseY, -2.5 - Math.random() * 3);
      this.scene.add(group);

      this.butterflies.push({
        group,
        leftWing,
        rightWing,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.6,
        baseX,
        baseY,
      });
    }
  }

  triggerBurst(nx: number, ny: number, kind: CollectibleKind): void {
    const { x, y } = this.normToWorld(nx, ny);
    const palette =
      kind === 'crow'
        ? [0x38bdf8, 0x818cf8, 0xffffff]
        : kind === 'blossom'
        ? [0xf472b6, 0xfde047, 0xffffff]
        : [0xfbbf24, 0xfb923c, 0x22c55e, 0xffffff];

    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
      mesh.position.set(x, y, 0.3);

      const angle = (Math.PI * 2 * i) / 26 + (Math.random() - 0.5) * 0.35;
      const speed = 3.0 + Math.random() * 4.2;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: (Math.random() - 0.5) * 3.0,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.25,
      });
    }

    if (this.shockwave) this.scene.remove(this.shockwave.mesh);
    const wave = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.05, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 })
    );
    wave.position.set(x, y, 0.2);
    this.scene.add(wave);
    this.shockwave = { mesh: wave, life: 0, maxLife: 0.5 };
  }

  triggerVictoryConfetti(): void {
    const colors = [0xfbbf24, 0xef4444, 0x22c55e, 0x38bdf8, 0xf472b6, 0xffffff];
    for (let i = 0; i < 65; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.03), mat);
      mesh.position.set(
        (Math.random() - 0.5) * this.halfW * 1.4,
        this.halfH * 0.9 + Math.random() * 2,
        (Math.random() - 0.5) * 3
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 3.5,
        vy: -(2.5 + Math.random() * 3.2),
        vz: (Math.random() - 0.5) * 2,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.0,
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
    target: OrchardTarget,
    mode: OrchardMode,
    gameState: GameState
  ): void {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const t = now * 0.001;

    // 1. Update 3D Harvest Gloves
    const updateGlove = (cursor: HandCursor, group: THREE.Group) => {
      group.visible = gameState === 'playing' && cursor.visible;
      if (!group.visible) return;
      const p = this.normToWorld(cursor.x, cursor.y);
      group.position.set(p.x, p.y, 1.1);
      group.rotation.z = (0.5 - cursor.x) * 0.35;
      group.rotation.x = (cursor.y - 0.5) * 0.25;
    };
    updateGlove(leftHand, this.leftGlove);
    updateGlove(rightHand, this.rightGlove);

    // 2. Update Active 3D Collectible Target
    this.targetRoot.visible = gameState === 'playing' || gameState === 'countdown';
    const tp = this.normToWorld(target.x, target.y);
    const bob = target.carriedBy ? 0 : Math.sin(t * 3.2) * 0.1;
    this.targetRoot.position.set(tp.x, tp.y + bob, 0.5);

    (Object.keys(this.targetModels) as CollectibleKind[]).forEach((k) => {
      const m = this.targetModels[k];
      m.visible = k === target.kind;
      if (m.visible) {
        if (k === 'crow') {
          this.crowLeftWing.rotation.z = Math.sin(t * 14) * 0.45;
          this.crowRightWing.rotation.z = -Math.sin(t * 14) * 0.45;
          m.rotation.y = Math.sin(t * 2) * 0.35;
        } else {
          m.rotation.y = t * 1.8;
        }
      }
    });

    this.targetHalo.scale.setScalar(1 + Math.sin(t * 4.5) * 0.08);
    this.targetHalo.visible = !target.carriedBy;

    // 3. Basket & Cross-Body Arc Guide
    const showBasket = gameState === 'playing' && mode === 'crossbody' && target.basketX !== undefined;
    this.basketGroup.visible = showBasket;
    this.arcGuideGroup.visible = showBasket && !!target.carriedBy;

    if (showBasket && target.basketX !== undefined && target.basketY !== undefined) {
      const bp = this.normToWorld(target.basketX, target.basketY);
      this.basketGroup.position.set(bp.x, bp.y, 0.4);
      this.basketGlowRing.visible = !!target.carriedBy;
      this.basketGlowRing.scale.setScalar(1 + Math.sin(t * 5) * 0.1);

      if (target.carriedBy) {
        for (let i = 0; i < this.arcDots.length; i++) {
          const frac = (i + 1) / (this.arcDots.length + 1);
          const ax = THREE.MathUtils.lerp(tp.x, bp.x, frac);
          const ay = THREE.MathUtils.lerp(tp.y, bp.y, frac) + Math.sin(frac * Math.PI) * 1.1;
          this.arcDots[i].position.set(ax, ay, 0.4);
          this.arcDots[i].scale.setScalar(0.8 + Math.sin(t * 6 - i) * 0.3);
        }
      }
    }

    // 4. Animate 3D Butterflies
    for (const b of this.butterflies) {
      b.group.position.x = b.baseX + Math.sin(t * b.speed + b.phase) * 1.4;
      b.group.position.y = b.baseY + Math.cos(t * b.speed * 1.3 + b.phase) * 0.55;
      b.leftWing.rotation.y = Math.sin(t * 14 + b.phase) * 0.75;
      b.rightWing.rotation.y = -Math.sin(t * 14 + b.phase) * 0.75;
    }

    // 5. Update Harvest Bursts & Shockwave
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 5 * dt;
      p.mesh.rotation.y += 4 * dt;

      const ratio = 1 - p.life / p.maxLife;
      if (ratio <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      } else {
        p.mesh.scale.setScalar(Math.max(0.1, ratio));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      }
    }

    if (this.shockwave) {
      this.shockwave.life += dt;
      const prog = this.shockwave.life / this.shockwave.maxLife;
      if (prog >= 1) {
        this.scene.remove(this.shockwave.mesh);
        this.shockwave.mesh.geometry.dispose();
        (this.shockwave.mesh.material as THREE.Material).dispose();
        this.shockwave = null;
      } else {
        this.shockwave.mesh.scale.setScalar(1 + prog * 2.5);
        (this.shockwave.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.85;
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
