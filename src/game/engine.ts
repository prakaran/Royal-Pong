import * as THREE from 'three';
import { AiController } from './ai';
import { SoundEngine } from './audio';
import {
  AI_DEFAULT_Z,
  BALL_RADIUS,
  CALLOUTS,
  PLAYER_DEFAULT_Z,
  PLAYER_Z_MAX,
  PLAYER_Z_MIN,
  TABLE_HALF_L,
  TABLE_HALF_W,
  TABLE_TOP_Y,
  pickCallout,
  type ActualServeType,
  type Difficulty,
  type GamePhase,
  type HudSnapshot,
  type ServeStyle,
} from './constants';
import {
  buildBall,
  buildPaddle,
  buildRooftopEnvironment,
  buildTable,
  type PrayerFlagHandle,
} from './models';
import {
  createBallState,
  createPaddleState,
  stepBallPhysics,
  tryBatServeContact,
  type BallState,
  type PaddleState,
  type PhysicsEvent,
} from './physics';

interface ImpactRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

const TRAIL_LEN = 14;

/**
 * Self-contained 3D Nepali Table Tennis engine.
 * Owns WebGLRenderer, golden-hour Kirtipur rooftop scene, custom spin physics,
 * AI opponent, unified mouse/touch controls, Web Audio foley, and match rules.
 */
export class TableTennisEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sound: SoundEngine;
  private ownsSound: boolean;
  private ai = new AiController();

  private flags: PrayerFlagHandle[] = [];
  private netMesh!: THREE.Mesh;
  private playerPaddleMesh!: THREE.Group;
  private aiPaddleMesh!: THREE.Group;
  private ballMesh!: THREE.Mesh;
  private tableShadowMesh!: THREE.Mesh;
  private floorShadowMesh!: THREE.Mesh;

  // Dynamic visual juice pools
  private ripples: ImpactRipple[] = [];
  private sparks: SparkParticle[] = [];
  private trailMeshes: THREE.Mesh[] = [];
  private trailHistory: THREE.Vector3[] = [];
  private disposables: { dispose: () => void }[] = [];

  // Simulation state
  private ball: BallState = createBallState();
  private playerPaddle: PaddleState = createPaddleState(PLAYER_DEFAULT_Z);
  private aiPaddle: PaddleState = createPaddleState(AI_DEFAULT_Z);
  private physicsEvents: PhysicsEvent[] = [];

  private phase: GamePhase = 'title';
  private playerScore = 0;
  private aiScore = 0;
  private server: 'player' | 'ai' = 'player';
  private winner: 'player' | 'ai' | null = null;
  private rallyCount = 0;
  private longestRally = 0;
  private playerSmashes = 0;

  // Rally bounce bookkeeping (standard ITTF TT rules)
  private serveStyle: ServeStyle = 'auto';
  private lastHitter: 'player' | 'ai' | null = null;
  private bouncedOnOpponentSinceHit = false;
  private bouncedOnOwnSideSinceHit = false;
  private isServeStroke = false;
  private serveGrazedNet = false;
  private serveArmed = false;
  private serveArmTimer = 0;
  private hasServeAnchor = false;
  private serveStartNormX = 0;
  private serveStartNormY = 0;
  private netRebounded = false;
  private netReboundTimer = 0;
  private ballStallTimer = 0;
  private serveTimer = 0;
  private pointPauseTimer = 0;
  private netFlexTimer = 0;

  // Callout notification state
  private calloutId = 0;
  private currentCallout: HudSnapshot['callout'] = null;
  private calloutTimeout: number | null = null;

  // Camera framing, smooth 180° side-switch orbit, & subtle micro-shake
  private baseCamPos = new THREE.Vector3(0, 1.50, 2.98);
  private baseCamLook = new THREE.Vector3(0, 0.76, -0.20);
  private cameraZoom = 0; // 0 = full wide board, 1 = close-up easy-to-play view
  private zoomInitialized = false;
  private camOrbitAngle = 0;
  private camOrbitStart = 0;
  private camOrbitTarget = 0;
  private camOrbitProgress = 1;
  private readonly camOrbitDuration = 1.75; // slow, graceful 180° world rotation
  private shakeIntensity = 0;
  private reducedMotion = false;

  // Unified pointer input state (mouse + mobile touch)
  private pointerActive = false;
  private isTouchInput = false;
  private normX = 0; // -1..1 across screen
  private normY = 0; // -1..1 across screen
  private playerSide: 1 | -1 = 1; // +1 = near/south end, -1 = far/north end
  private smoothTargetX = 0;
  private smoothTargetY = TABLE_TOP_Y + 0.24;
  private smoothTargetZ = PLAYER_DEFAULT_Z;
  private prevPointerY = 0;
  private flickImpulseZ = 0;
  private lastPointerTime = 0;
  private lastPointerClientY = 0;
  private activeTouches = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsedTime = 0;
  private lastHudEmit = 0;
  private pendingHudDirty = true;

  // Pre-allocated math helpers (zero GC inside render loop)
  private readonly _tmpVec = new THREE.Vector3();
  private readonly _spinQuat = new THREE.Quaternion();
  private readonly _spinAxis = new THREE.Vector3();

  // Bound event listeners
  private handleResizeBound: () => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: (e: PointerEvent) => void;
  private handleWheelBound: (e: WheelEvent) => void;
  private handleContextLostBound: (e: Event) => void;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    externalSound?: SoundEngine,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.sound = externalSound ?? new SoundEngine();
    this.ownsSound = !externalSound;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    // Detect software WebGL (SwiftShader/llvmpipe) purely from GPU renderer string
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // Renderer configured for crisp golden-hour PBR rendering
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Scene + soft golden-hour Kathmandu Valley aerial haze
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e0a672');
    this.scene.fog = new THREE.FogExp2('#dca472', 0.0068);

    // Outdoor golden-hour environment map (replaces indoor white-box studio reflections!)
    // Reflections on crimson rubber, table coating, and steel clamps now match the real sky & sun.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const envSkyGeo = new THREE.SphereGeometry(20, 24, 16);
    const envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color('#346094') },
        uHorizon: { value: new THREE.Color('#f0b67e') },
        uGround: { value: new THREE.Color('#7a5338') },
        uSunDir: { value: new THREE.Vector3(0.62, 0.21, -0.75).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = d.y >= 0.0
            ? mix(uHorizon, uZenith, pow(d.y, 0.55))
            : mix(uHorizon, uGround, pow(-d.y, 0.45));
          float sun = max(dot(d, uSunDir), 0.0);
          col += vec3(1.0, 0.88, 0.65) * pow(sun, 18.0) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));
    const envTex = pmrem.fromScene(envScene, 0.03).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.72;
    this.disposables.push(envTex);
    envSkyGeo.dispose();
    envSkyMat.dispose();
    pmrem.dispose();

    // Dynamic behind-the-paddle camera
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 320);

    // Golden-hour 3-point lighting rig (warm sun key + cool sky/warm brick bounce + gentle rim)
    this.setupLighting();

    // Build Kirtipur rooftop environment, table, paddles, and orange ball
    const env = buildRooftopEnvironment(maxAniso);
    this.scene.add(env.root);
    this.flags = env.flags;
    this.disposables.push(...env.disposables);

    const table = buildTable(maxAniso, this.disposables);
    this.scene.add(table.group);
    this.netMesh = table.netMesh;

    this.playerPaddleMesh = buildPaddle(false, maxAniso, this.disposables);
    this.aiPaddleMesh = buildPaddle(true, maxAniso, this.disposables);
    this.playerPaddleMesh.rotation.order = 'YXZ';
    this.aiPaddleMesh.rotation.order = 'YXZ';
    this.scene.add(this.playerPaddleMesh, this.aiPaddleMesh);

    const ballBundle = buildBall(maxAniso, this.disposables);
    this.ballMesh = ballBundle.ballMesh;
    this.tableShadowMesh = ballBundle.tableShadowMesh;
    this.floorShadowMesh = ballBundle.floorShadowMesh;
    this.scene.add(this.ballMesh, this.tableShadowMesh, this.floorShadowMesh);

    // Subtle visual pools (bounce ripples, smash sparks, faint ball trail)
    this.initJuicePools();

    // Position camera for current viewport aspect (desktop landscape vs mobile portrait)
    this.updateCameraFraming();

    // Pre-position actors in crisp showcase stance on title screen
    this.resetBallForServe('player');

    // Pre-compile shaders once on real GPUs to prevent first-hit stutter
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.handleResizeBound = () => this.updateCameraFraming();
    this.handlePointerMoveBound = (e) => this.onPointerMove(e);
    this.handlePointerDownBound = (e) => this.onPointerDown(e);
    this.handlePointerUpBound = (e) => this.onPointerUp(e);
    this.handleWheelBound = (e) => this.onWheel(e);
    this.handleContextLostBound = (e) => {
      e.preventDefault();
    };

    window.addEventListener('resize', this.handleResizeBound);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMoveBound, { passive: true });
    dom.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    dom.addEventListener('pointercancel', this.handlePointerUpBound);
    dom.addEventListener('wheel', this.handleWheelBound, { passive: false });
    dom.addEventListener('webglcontextlost', this.handleContextLostBound);

    this.emitHud(true);

    // Start animation loop
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private setupLighting(): void {
    // Cool Himalayan zenith sky fill vs warm terracotta rooftop bounce (preserves shadow contrast!)
    const hemi = new THREE.HemisphereLight(0x88b0dc, 0x995e3a, 0.56);
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    // Low-angle golden-hour sunlight synced strictly with the sky dome sun disc
    const sun = new THREE.DirectionalLight(0xffcf91, 2.85);
    sun.position.set(8.6, 4.4, -7.8);
    sun.castShadow = true;
    const shadowRes = this.isSoftwareGl ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 1.5;
    sun.shadow.camera.far = 28;
    const d = 5.8;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.018;
    sun.shadow.radius = 2.4;
    this.scene.add(sun);

    // Delicate cool-amber sky bounce from behind-left so the crimson rubber & wood edge read clearly
    const fill = new THREE.DirectionalLight(0xbcd0e8, 0.36);
    fill.position.set(-4.5, 3.2, 5.2);
    this.scene.add(fill);
  }

  private initJuicePools(): void {
    // Subtle expanding white bounce ripple rings on the dark-blue tabletop
    const ringGeo = new THREE.RingGeometry(0.018, 0.032, 20);
    ringGeo.rotateX(-Math.PI / 2);
    this.disposables.push(ringGeo);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe4b8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.ripples.push({ mesh, age: 1, maxAge: 0.36 });
    }

    // Warm micro-sparks on crisp paddle smashes
    const sparkGeo = new THREE.SphereGeometry(0.009, 6, 6);
    this.disposables.push(sparkGeo);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffcb66 : 0xff7b29,
        transparent: true,
        opacity: 0,
      });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ mesh, vx: 0, vy: 0, vz: 0, age: 1, maxAge: 0.28 });
    }

    // Delicate orange motion trail behind fast drives
    const trailGeo = new THREE.SphereGeometry(BALL_RADIUS * 0.72, 8, 8);
    this.disposables.push(trailGeo);
    for (let i = 0; i < TRAIL_LEN; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff9a3d,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(trailGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.trailMeshes.push(mesh);
      this.trailHistory.push(new THREE.Vector3(0, TABLE_TOP_Y + 0.3, 1.0));
    }
  }

  /**
   * Dynamically scales FOV and camera pullback so the full table width,
   * red wooden bat, and far valley horizon frame comfortably on BOTH
   * desktop landscape and narrow mobile portrait screens.
   */
  private updateCameraFraming(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);

    if (!this.zoomInitialized) {
      // Give mobile portrait players a closer, larger default board view right away
      this.cameraZoom = aspect < 0.85 ? 0.35 : 0;
      this.zoomInitialized = true;
    }

    const z = THREE.MathUtils.clamp(this.cameraZoom, 0, 1);

    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;

    if (aspect < 0.85) {
      // Mobile portrait: smoothly brings the board up to 1.4m closer on zoom-in
      const portraitT = Math.min(1, (0.85 - aspect) / 0.40);
      const fovWide = THREE.MathUtils.lerp(60, 68, portraitT);
      const fovClose = THREE.MathUtils.lerp(52, 58, portraitT);
      const yWide = THREE.MathUtils.lerp(1.58, 1.66, portraitT);
      const yClose = THREE.MathUtils.lerp(1.40, 1.46, portraitT);
      const zWide = THREE.MathUtils.lerp(3.48, 4.10, portraitT);
      const zClose = THREE.MathUtils.lerp(2.38, 2.70, portraitT);
      this.camera.fov = THREE.MathUtils.lerp(fovWide, fovClose, z);
      this.baseCamPos.set(
        0,
        THREE.MathUtils.lerp(yWide, yClose, z),
        THREE.MathUtils.lerp(zWide, zClose, z),
      );
      this.baseCamLook.set(0, THREE.MathUtils.lerp(0.76, 0.78, z), THREE.MathUtils.lerp(-0.14, -0.02, z));
    } else if (aspect < 1.35) {
      // Tablet / compact square window
      this.camera.fov = THREE.MathUtils.lerp(52, 46, z);
      this.baseCamPos.set(0, THREE.MathUtils.lerp(1.56, 1.42, z), THREE.MathUtils.lerp(3.24, 2.42, z));
      this.baseCamLook.set(0, THREE.MathUtils.lerp(0.76, 0.78, z), THREE.MathUtils.lerp(-0.16, -0.04, z));
    } else {
      // Desktop landscape: full table board framed with Himalayan horizon, zoomable closer
      this.camera.fov = THREE.MathUtils.lerp(46, 42, z);
      this.baseCamPos.set(0, THREE.MathUtils.lerp(1.50, 1.38, z), THREE.MathUtils.lerp(2.98, 2.26, z));
      this.baseCamLook.set(0, THREE.MathUtils.lerp(0.76, 0.78, z), THREE.MathUtils.lerp(-0.20, -0.06, z));
    }

    this.camera.updateProjectionMatrix();
  }

  public setZoom(value: number): void {
    const next = THREE.MathUtils.clamp(value, 0, 1);
    if (Math.abs(next - this.cameraZoom) < 0.002) return;
    this.cameraZoom = next;
    this.updateCameraFraming();
    this.emitHud(true);
  }

  public zoomIn(): void {
    this.setZoom(this.cameraZoom + 0.22);
  }

  public zoomOut(): void {
    this.setZoom(this.cameraZoom - 0.22);
  }

  // ── Public UI API ──────────────────────────────────────────────────────────

  public startMatch(): void {
    this.sound.unlock();
    this.playerScore = 0;
    this.aiScore = 0;
    this.server = 'player';
    this.winner = null;
    this.rallyCount = 0;
    this.longestRally = 0;
    this.playerSmashes = 0;
    this.ai.reset(this.playerSide);
    this.parkPlayerPaddleForServe();
    this.resetBallForServe('player');
    this.phase = 'serve_wait';
    this.showCallout('Choose serve & swing to start', 'gold', 1500);
    this.emitHud(true);
  }

  /** Places the player's red bat comfortably off to the side so it NEVER touches the serve ball automatically */
  private parkPlayerPaddleForServe(): void {
    const safeX = 0.50 * this.playerSide;
    const safeY = TABLE_TOP_Y + 0.22;
    const safeZ = 1.62 * this.playerSide;
    this.playerPaddle.x = safeX;
    this.playerPaddle.y = safeY;
    this.playerPaddle.z = safeZ;
    this.playerPaddle.vx = 0;
    this.playerPaddle.vy = 0;
    this.playerPaddle.vz = 0;
    this.playerPaddle.hitCooldown = 0.35;
    this.smoothTargetX = safeX;
    this.smoothTargetY = safeY;
    this.smoothTargetZ = safeZ;
    this.flickImpulseZ = 0;
  }

  public setDifficulty(diff: Difficulty): void {
    this.ai.setDifficulty(diff);
    this.emitHud(true);
  }

  public setServeStyle(style: ServeStyle): void {
    this.sound.unlock();
    this.serveStyle = style;
    this.emitHud(true);
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const m = this.sound.toggleMute();
    this.emitHud(true);
    return m;
  }

  /**
   * Switches the player smoothly to the opposite end of the table by orbiting
   * the camera 180° around the real Kathmandu rooftop world.
   * Keeps score and current server intact.
   */
  public switchSides(): void {
    this.sound.unlock();
    this.playerSide = this.playerSide === 1 ? -1 : 1;

    // Trigger a slow, graceful 180° polar orbit around the table center
    this.camOrbitStart = this.camOrbitAngle;
    this.camOrbitTarget += Math.PI;
    this.camOrbitProgress = this.reducedMotion ? 1 : 0;
    if (this.reducedMotion) {
      this.camOrbitAngle = this.camOrbitTarget;
    }

    // Move paddles cleanly to their new physical table ends
    this.playerPaddle.x = 0;
    this.playerPaddle.y = TABLE_TOP_Y + 0.24;
    this.playerPaddle.z = PLAYER_DEFAULT_Z * this.playerSide;
    this.playerPaddle.vx = 0;
    this.playerPaddle.vy = 0;
    this.playerPaddle.vz = 0;
    this.smoothTargetX = 0;
    this.smoothTargetY = TABLE_TOP_Y + 0.24;
    this.smoothTargetZ = PLAYER_DEFAULT_Z * this.playerSide;

    this.aiPaddle.x = 0;
    this.aiPaddle.y = TABLE_TOP_Y + 0.24;
    this.aiPaddle.z = Math.abs(AI_DEFAULT_Z) * -this.playerSide;
    this.aiPaddle.vx = 0;
    this.aiPaddle.vy = 0;
    this.aiPaddle.vz = 0;
    this.ai.reset(this.playerSide);

    // If switching mid-rally or during serve_wait, place the ball cleanly for the current server
    // so the player isn't blindsided while the world smoothly rotates 180°
    if (this.phase === 'playing' || this.phase === 'point_pause' || this.phase === 'serve_wait') {
      this.resetBallForServe(this.server);
      this.phase = 'serve_wait';
    } else if (this.phase === 'title') {
      this.ball.z = 0.85 * this.playerSide;
      for (const p of this.trailHistory) {
        p.set(this.ball.x, this.ball.y, this.ball.z);
      }
    }

    this.showCallout(this.playerSide === 1 ? 'South End' : 'North End', 'neutral', 1100);
    this.emitHud(true);
  }

  // ── Unified Pointer Controls (Desktop Mouse + Mobile Touch) ────────────────

  private updateNormalizedPointer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.normY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
  }

  private onPointerDown(e: PointerEvent): void {
    this.sound.unlock();
    this.isTouchInput = e.pointerType === 'touch';

    if (this.isTouchInput) {
      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size >= 2) {
        // Two-finger pinch gesture starts -> pause paddle snapping while zooming
        this.lastPinchDist = this.getTouchPinchDistance();
        return;
      }
    }

    this.pointerActive = true;
    this.lastPointerTime = performance.now();
    this.lastPointerClientY = e.clientY;
    this.updateNormalizedPointer(e);
    if (this.phase === 'serve_wait' && this.server === 'player') {
      this.hasServeAnchor = true;
      this.serveStartNormX = this.normX;
      this.serveStartNormY = this.normY;
      // Do NOT snap bat directly onto the ball on initial tap — wait for intentional movement/swing
      return;
    }
    this.mapPointerToPaddleTarget();
  }

  private onPointerMove(e: PointerEvent): void {
    this.isTouchInput = e.pointerType === 'touch';

    if (this.isTouchInput && this.activeTouches.has(e.pointerId)) {
      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size >= 2) {
        const dist = this.getTouchPinchDistance();
        if (this.lastPinchDist !== null && dist !== null) {
          const delta = (dist - this.lastPinchDist) / Math.max(140, window.innerWidth * 0.55);
          if (Math.abs(delta) > 0.002) {
            this.setZoom(this.cameraZoom + delta * 1.15);
          }
        }
        this.lastPinchDist = dist;
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(0.008, (now - this.lastPointerTime) / 1000);
    const prevY = this.lastPointerClientY;
    this.lastPointerTime = now;
    this.lastPointerClientY = e.clientY;
    this.updateNormalizedPointer(e);

    // During player serve_wait, require deliberate bat motion before arming & moving toward the ball
    // so a resting mouse cursor from clicking Play or Serve Style never auto-serves!
    if (this.phase === 'serve_wait' && this.server === 'player' && !this.serveArmed) {
      if (!this.hasServeAnchor) {
        this.hasServeAnchor = true;
        this.serveStartNormX = this.normX;
        this.serveStartNormY = this.normY;
        return;
      }
      const moved = Math.hypot(this.normX - this.serveStartNormX, this.normY - this.serveStartNormY);
      if (moved < 0.06 || this.serveArmTimer > 0) {
        return;
      }
      this.serveArmed = true;
    }

    // Measure upward screen flick velocity -> forward paddle drive / smash impulse!
    const dyPx = prevY - e.clientY; // positive when flicking upward toward the net
    if (dyPx > 0) {
      this.flickImpulseZ = Math.min(4.8, this.flickImpulseZ + (dyPx / Math.max(40, window.innerHeight * 0.14)) / dt * 0.08);
    }

    this.prevPointerY = this.normY;
    this.mapPointerToPaddleTarget();
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.activeTouches.has(e.pointerId)) {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) {
        this.lastPinchDist = null;
      }
    }
    this.pointerActive = this.activeTouches.size > 0;
  }

  private getTouchPinchDistance(): number | null {
    if (this.activeTouches.size < 2) return null;
    const pts = Array.from(this.activeTouches.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.09 : -0.09;
    this.setZoom(this.cameraZoom + step);
  }

  /**
   * Maps normalized mouse/touch coordinates to the 3D hitting plane behind the player's baseline.
   * On mobile touch screens, applies a deliberate vertical offset (+0.28 normalized Y) so the
   * player's thumb NEVER blocks the red wooden paddle or the incoming orange ball.
   * Automatically mirrors X and Z based on playerSide so controls are never inverted!
   */
  private mapPointerToPaddleTarget(): void {
    const touchVerticalOffset = this.isTouchInput ? 0.28 : 0.0;
    const adjustedY = Math.max(-1, Math.min(1, this.normY + touchVerticalOffset));

    // Screen right (+normX) maps to world +X on South side (+1) and world -X on North side (-1)
    this.smoothTargetX = THREE.MathUtils.clamp(
      this.normX * this.playerSide * (TABLE_HALF_W + 0.44),
      -TABLE_HALF_W - 0.52,
      TABLE_HALF_W + 0.52,
    );

    // Vertical blade height spanning low chop zone up to high smash height
    this.smoothTargetY = THREE.MathUtils.lerp(TABLE_TOP_Y + 0.09, TABLE_TOP_Y + 0.66, (adjustedY + 1) * 0.5);

    // Subtle forward/back depth breathing with flick energy & height (toward net = -playerSide)
    const forwardReach = THREE.MathUtils.clamp((adjustedY + 0.4) * 0.34, -0.18, 0.58);
    const localZ = THREE.MathUtils.clamp(PLAYER_DEFAULT_Z - forwardReach, PLAYER_Z_MIN, PLAYER_Z_MAX);
    this.smoothTargetZ = localZ * this.playerSide;
  }

  // ── Serving & Match Flow ───────────────────────────────────────────────────

  private resetBallForServe(server: 'player' | 'ai'): void {
    this.server = server;
    this.lastHitter = null;
    this.bouncedOnOpponentSinceHit = false;
    this.bouncedOnOwnSideSinceHit = false;
    this.isServeStroke = false;
    this.serveGrazedNet = false;
    this.netRebounded = false;
    this.netReboundTimer = 0;
    this.ballStallTimer = 0;
    this.rallyCount = 0;

    if (server === 'player') {
      // Positioned cleanly at the player baseline so legal bounce-first serves have full runway,
      // while the bat waits safely off to the side until the player actively moves & swings!
      this.ball.x = 0;
      this.ball.y = TABLE_TOP_Y + 0.30;
      this.ball.z = (TABLE_HALF_L - 0.02) * this.playerSide;
      this.serveArmed = false;
      this.serveArmTimer = 0.45;
      this.hasServeAnchor = false;
      this.parkPlayerPaddleForServe();
    } else {
      this.ball.x = 0;
      this.ball.y = TABLE_TOP_Y + 0.30;
      this.ball.z = (TABLE_HALF_L - 0.02) * -this.playerSide;
      this.serveArmed = false;
      this.serveArmTimer = 0;
    }
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.wx = 0;
    this.ball.wy = 0;
    this.ball.wz = 0;

    for (const p of this.trailHistory) {
      p.set(this.ball.x, this.ball.y, this.ball.z);
    }
    for (const m of this.trailMeshes) m.visible = false;

    this.serveTimer = server === 'ai' ? 0.95 : 0;
    this.pendingHudDirty = true;
  }

  private formatServeLabel(serveType: ActualServeType): string {
    switch (serveType) {
      case 'topspin':
        return 'Topspin Serve';
      case 'backspin':
        return 'Backspin Serve';
      case 'sidespin':
        return 'Sidespin Serve';
      case 'pendulum':
        return 'Pendulum Serve';
      case 'flat':
      default:
        return 'Fast Flat Serve';
    }
  }

  private completeManualPlayerServe(hitEv: PhysicsEvent): void {
    this.phase = 'playing';
    this.lastHitter = 'player';
    this.isServeStroke = true;
    this.serveGrazedNet = false;
    this.bouncedOnOwnSideSinceHit = false;
    this.bouncedOnOpponentSinceHit = false;
    this.netRebounded = false;
    this.netReboundTimer = 0;
    this.ballStallTimer = 0;
    this.rallyCount = 1;

    if (hitEv.type === 'paddle_hit') {
      this.sound.playPaddleHit(hitEv.speed, true);
      this.spawnSparks(hitEv.x, hitEv.y, hitEv.z, 6);
      if (hitEv.serveType) {
        this.showCallout(this.formatServeLabel(hitEv.serveType), 'gold', 900);
      }
    }
    this.ai.onPlayerHit();
    this.emitHud(true);
  }

  private executeAiServe(): void {
    this.phase = 'playing';
    this.lastHitter = 'ai';
    this.isServeStroke = true;
    this.serveGrazedNet = false;
    this.bouncedOnOwnSideSinceHit = false;
    this.bouncedOnOpponentSinceHit = false;
    this.netRebounded = false;
    this.netReboundTimer = 0;
    this.ballStallTimer = 0;
    this.rallyCount = 1;

    const p = this.ai.getServeParams(this.playerSide);
    this.ball.x = p.x;
    this.ball.y = p.y;
    this.ball.z = p.z;
    this.ball.vx = p.vx;
    this.ball.vy = p.vy;
    this.ball.vz = p.vz;
    this.ball.wx = p.wx;
    this.ball.wy = p.wy;
    this.ball.wz = p.wz;

    this.aiPaddle.x = p.x;
    this.aiPaddle.y = p.y;
    this.aiPaddle.z = p.z - 0.06 * -this.playerSide;
    this.aiPaddle.hitCooldown = 0.28;
    this.sound.playPaddleHit(5.0, false);
    this.showCallout(this.formatServeLabel(p.serveType), 'neutral', 850);
    this.emitHud(true);
  }

  private triggerLetReserve(): void {
    this.showCallout(pickCallout(CALLOUTS.letServe), 'gold', 1100);
    this.sound.playChime('point');
    this.phase = 'point_pause';
    this.pointPauseTimer = 0.9;
    this.emitHud(true);
  }

  private awardPoint(pointWinner: 'player' | 'ai', customCallout?: string): void {
    if (this.phase !== 'playing') return;

    if (pointWinner === 'player') {
      this.playerScore += 1;
    } else {
      this.aiScore += 1;
    }

    if (this.rallyCount > this.longestRally) {
      this.longestRally = this.rallyCount;
    }

    const totalPoints = this.playerScore + this.aiScore;
    const isDeuce = this.playerScore >= 10 && this.aiScore >= 10 && this.playerScore === this.aiScore;
    const maxScore = Math.max(this.playerScore, this.aiScore);
    const diff = Math.abs(this.playerScore - this.aiScore);

    // Check match victory (first to 11, win by 2)
    if (maxScore >= 11 && diff >= 2) {
      this.winner = this.playerScore > this.aiScore ? 'player' : 'ai';
      this.phase = 'match_over';
      this.sound.playChime('win');
      this.showCallout(
        this.winner === 'player' ? pickCallout(CALLOUTS.win) : pickCallout(CALLOUTS.lose),
        this.winner === 'player' ? 'gold' : 'neutral',
        2200,
      );
      this.emitHud(true);
      return;
    }

    // Standard alternating serves: every 2 points, or every 1 point during deuce (10–10+)
    if (this.playerScore >= 10 && this.aiScore >= 10) {
      this.server = this.server === 'player' ? 'ai' : 'player';
    } else if (totalPoints % 2 === 0) {
      this.server = this.server === 'player' ? 'ai' : 'player';
    }

    // Select celebratory or empathetic Nepali callout
    if (isDeuce) {
      this.sound.playChime('game_point');
      this.showCallout(pickCallout(CALLOUTS.deuce), 'gold', 1200);
    } else if (maxScore >= 10 && diff >= 1) {
      this.sound.playChime('game_point');
      this.showCallout(pickCallout(CALLOUTS.gamePoint), 'crimson', 1200);
    } else {
      this.sound.playChime('point');
      if (customCallout) {
        this.showCallout(customCallout, pointWinner === 'player' ? 'gold' : 'neutral', 1000);
      } else if (pointWinner === 'player') {
        this.showCallout(pickCallout(CALLOUTS.playerPoint), 'gold', 950);
      } else {
        this.showCallout(pickCallout(CALLOUTS.aiPoint), 'neutral', 900);
      }
    }

    this.phase = 'point_pause';
    this.pointPauseTimer = 1.05;
    this.emitHud(true);
  }

  private showCallout(text: string, tone: 'gold' | 'crimson' | 'neutral', durationMs = 1100): void {
    this.calloutId += 1;
    this.currentCallout = { text, id: this.calloutId, tone };
    if (this.calloutTimeout !== null) {
      window.clearTimeout(this.calloutTimeout);
    }
    this.calloutTimeout = window.setTimeout(() => {
      this.currentCallout = null;
      this.emitHud(true);
    }, durationMs);
    this.pendingHudDirty = true;
  }

  // ── Visual Juice Spawners ──────────────────────────────────────────────────

  private spawnRipple(x: number, z: number): void {
    const r = this.ripples.find((item) => item.age >= item.maxAge);
    if (!r) return;
    r.age = 0;
    r.mesh.position.set(x, TABLE_TOP_Y + 0.004, z);
    r.mesh.scale.setScalar(0.6);
    r.mesh.visible = true;
  }

  private spawnSparks(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.age < s.maxAge) continue;
      s.age = 0;
      s.maxAge = 0.22 + Math.random() * 0.14;
      s.mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.6;
      s.vx = Math.cos(ang) * spd;
      s.vy = 0.6 + Math.random() * 1.2;
      s.vz = Math.sin(ang) * spd;
      s.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  // ── Main Frame Tick ────────────────────────────────────────────────────────

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;
    this.elapsedTime += dt;

    this.updatePlayerPaddle(dt);
    this.updateSimulation(dt);
    this.updatePrayerFlags();
    this.updateJuice(dt);
    this.syncMeshes(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    if (this.pendingHudDirty && now - this.lastHudEmit > 60) {
      this.emitHud(false);
    }

    this.scheduleNextFrame();
  }

  private updatePlayerPaddle(dt: number): void {
    const prevX = this.playerPaddle.x;
    const prevY = this.playerPaddle.y;
    const prevZ = this.playerPaddle.z;

    // Responsive exponential damping so bat feels snappy yet weighty
    const lambda = this.pointerActive || !this.isTouchInput ? 24 : 18;
    this.playerPaddle.x = THREE.MathUtils.damp(this.playerPaddle.x, this.smoothTargetX, lambda, dt);
    this.playerPaddle.y = THREE.MathUtils.damp(this.playerPaddle.y, this.smoothTargetY, lambda, dt);
    this.playerPaddle.z = THREE.MathUtils.damp(this.playerPaddle.z, this.smoothTargetZ, 20, dt);

    const rawVx = (this.playerPaddle.x - prevX) / dt;
    const rawVy = (this.playerPaddle.y - prevY) / dt;
    const rawVz = (this.playerPaddle.z - prevZ) / dt;

    this.playerPaddle.vx = THREE.MathUtils.lerp(this.playerPaddle.vx, rawVx, Math.min(1, dt * 18));
    this.playerPaddle.vy = THREE.MathUtils.lerp(this.playerPaddle.vy, rawVy, Math.min(1, dt * 18));
    // Forward flick impulse pushes toward the net (-playerSide)
    this.playerPaddle.vz = THREE.MathUtils.lerp(
      this.playerPaddle.vz,
      rawVz - this.flickImpulseZ * this.playerSide,
      Math.min(1, dt * 22),
    );

    if (this.playerPaddle.hitCooldown > 0 && this.phase === 'serve_wait') {
      this.playerPaddle.hitCooldown = Math.max(0, this.playerPaddle.hitCooldown - dt);
    }

    this.flickImpulseZ *= Math.exp(-10 * dt);

    // Expressive shakehand blade tilt reacts naturally to lateral position & flick speed
    const localX = this.playerPaddle.x * this.playerSide;
    const localVx = this.playerPaddle.vx * this.playerSide;
    const desiredTiltY = THREE.MathUtils.clamp(-localX * 0.22 + localVx * 0.06, -0.45, 0.45);
    const desiredTiltX = THREE.MathUtils.clamp(-0.18 - this.flickImpulseZ * 0.075 - this.playerPaddle.vy * 0.04, -0.62, 0.22);
    this.playerPaddle.tiltY = THREE.MathUtils.damp(this.playerPaddle.tiltY, desiredTiltY, 16, dt);
    this.playerPaddle.tiltX = THREE.MathUtils.damp(this.playerPaddle.tiltX, desiredTiltX, 16, dt);
  }

  private updateSimulation(dt: number): void {
    if (this.phase === 'title') {
      // Gentle idle ball bob near player's red bat so title frame looks vibrant and ready
      this.ball.x = Math.sin(this.elapsedTime * 1.1) * 0.14;
      this.ball.y = TABLE_TOP_Y + 0.28 + Math.sin(this.elapsedTime * 2.8) * 0.055;
      this.ball.z = 0.85 * this.playerSide;
      this.ball.wx = 2.0;
      this.ball.wy = 1.4;
      this.aiPaddle.x = Math.sin(this.elapsedTime * 0.7) * 0.32;
      this.aiPaddle.y = TABLE_TOP_Y + 0.26;
      this.aiPaddle.z = Math.abs(AI_DEFAULT_Z) * -this.playerSide;
      return;
    }

    if (this.phase === 'serve_wait') {
      if (this.server === 'player') {
        if (this.serveArmTimer > 0) {
          this.serveArmTimer = Math.max(0, this.serveArmTimer - dt);
        }
        // Keep the serve ball patiently hovering at the baseline until the player
        // deliberately moves their red wooden bat into physical contact!
        this.ball.y = TABLE_TOP_Y + 0.30 + Math.sin(this.elapsedTime * 4.2) * 0.018;
        this.ball.z = (TABLE_HALF_L - 0.02) * this.playerSide;
        if (this.serveArmed && this.serveArmTimer <= 0 && this.camOrbitProgress >= 0.85) {
          const strikeEv = tryBatServeContact(
            this.ball,
            this.playerPaddle,
            this.playerSide,
            this.serveStyle,
          );
          if (strikeEv) {
            this.completeManualPlayerServe(strikeEv);
          }
        }
      } else {
        // Wait for any side-switch orbit to finish before AI serves
        if (this.camOrbitProgress >= 0.9) {
          this.serveTimer -= dt;
        }
        this.aiPaddle.x = THREE.MathUtils.damp(this.aiPaddle.x, 0, 6, dt);
        this.aiPaddle.y = TABLE_TOP_Y + 0.26;
        this.aiPaddle.z = Math.abs(AI_DEFAULT_Z) * -this.playerSide;
        if (this.serveTimer <= 0) {
          this.executeAiServe();
        }
      }
      return;
    }

    if (this.phase === 'point_pause') {
      this.pointPauseTimer -= dt;
      // Keep ball rolling naturally during celebration pause
      this.physicsEvents.length = 0;
      stepBallPhysics(
        this.ball,
        this.playerPaddle,
        this.aiPaddle,
        dt,
        this.physicsEvents,
        false,
        false,
        this.playerSide,
      );
      for (const ev of this.physicsEvents) {
        if (ev.type === 'table_bounce') this.sound.playTableBounce(ev.speed);
        if (ev.type === 'floor_bounce') this.sound.playFloorBounce(ev.speed);
      }
      if (this.pointPauseTimer <= 0) {
        this.resetBallForServe(this.server);
        this.phase = 'serve_wait';
        this.emitHud(true);
      }
      return;
    }

    if (this.phase === 'match_over') {
      return;
    }

    // Active rally ('playing')
    const ballHeadingToAI = this.lastHitter === 'player';
    this.ai.update(this.aiPaddle, this.ball, dt, ballHeadingToAI, this.playerSide);

    this.physicsEvents.length = 0;
    const allowPlayerHit = this.lastHitter !== 'player';
    const allowAiHit = this.lastHitter !== 'ai';
    stepBallPhysics(
      this.ball,
      this.playerPaddle,
      this.aiPaddle,
      dt,
      this.physicsEvents,
      allowPlayerHit,
      allowAiHit,
      this.playerSide,
    );

    for (const ev of this.physicsEvents) {
      if (ev.type === 'table_bounce') {
        this.sound.playTableBounce(ev.speed);
        this.spawnRipple(ev.x, ev.z);

        if (this.lastHitter === 'player') {
          if (ev.side === 'ai') {
            if (this.isServeStroke && !this.bouncedOnOwnSideSinceHit) {
              // Illegal direct serve that never bounced on server's own side
              this.awardPoint('ai', pickCallout(CALLOUTS.serveFault));
              return;
            }
            if (this.isServeStroke && this.serveGrazedNet) {
              // Official ITTF Let: legal serve grazed net tape and landed on opponent's half
              this.triggerLetReserve();
              return;
            }
            if (this.bouncedOnOpponentSinceHit) {
              this.awardPoint('player');
              return;
            }
            this.bouncedOnOpponentSinceHit = true;
          } else {
            // Own-side bounce after solid net hit, regular stroke, or double-bounce serve -> AI point
            if (this.netRebounded || !this.isServeStroke || this.bouncedOnOwnSideSinceHit) {
              this.awardPoint('ai');
              return;
            }
            this.bouncedOnOwnSideSinceHit = true;
          }
        } else if (this.lastHitter === 'ai') {
          if (ev.side === 'player') {
            if (this.isServeStroke && !this.bouncedOnOwnSideSinceHit) {
              this.awardPoint('player', pickCallout(CALLOUTS.serveFault));
              return;
            }
            if (this.isServeStroke && this.serveGrazedNet) {
              this.triggerLetReserve();
              return;
            }
            if (this.bouncedOnOpponentSinceHit) {
              // Double bounce on player's side -> AI point!
              this.awardPoint('ai');
              return;
            }
            this.bouncedOnOpponentSinceHit = true;
          } else {
            // Own-side bounce after solid net hit, regular stroke, or double-bounce serve -> player point
            if (this.netRebounded || !this.isServeStroke || this.bouncedOnOwnSideSinceHit) {
              this.awardPoint('player');
              return;
            }
            this.bouncedOnOwnSideSinceHit = true;
          }
        }
      } else if (ev.type === 'net_clip') {
        this.sound.playNetClip(ev.speed);
        this.netFlexTimer = 0.28;
        if (ev.solidMesh) {
          this.netRebounded = true;
          this.netReboundTimer = 0;
          this.showCallout(pickCallout(CALLOUTS.net), 'neutral', 850);
        } else if (this.isServeStroke) {
          this.serveGrazedNet = true;
        } else if (this.rallyCount > 1) {
          this.showCallout(pickCallout(CALLOUTS.net), 'neutral', 800);
        }
      } else if (ev.type === 'floor_bounce') {
        this.sound.playFloorBounce(ev.speed);
        if (this.lastHitter === 'player') {
          this.awardPoint(this.bouncedOnOpponentSinceHit ? 'player' : 'ai');
        } else if (this.lastHitter === 'ai') {
          this.awardPoint(this.bouncedOnOpponentSinceHit ? 'ai' : 'player');
        }
        return;
      } else if (ev.type === 'paddle_hit') {
        const isPlayer = ev.hitter === 'player';
        this.sound.playPaddleHit(ev.speed, isPlayer);
        this.spawnSparks(ev.x, ev.y, ev.z, ev.isSmash ? 10 : 4);

        this.lastHitter = ev.hitter;
        this.bouncedOnOpponentSinceHit = false;
        this.bouncedOnOwnSideSinceHit = false;
        this.isServeStroke = false;
        this.serveGrazedNet = false;
        this.netRebounded = false;
        this.netReboundTimer = 0;
        this.ballStallTimer = 0;
        this.rallyCount += 1;
        this.pendingHudDirty = true;

        if (isPlayer) {
          this.ai.onPlayerHit();
          if (ev.isSmash) {
            this.playerSmashes += 1;
            this.shakeIntensity = this.reducedMotion ? 0 : Math.max(this.shakeIntensity, 0.036);
            this.showCallout(pickCallout(CALLOUTS.smash), 'gold', 900);
          } else if (ev.spinLabel) {
            this.showCallout(ev.spinLabel, 'gold', 700);
          } else if (this.rallyCount >= 6 && this.rallyCount % 4 === 0) {
            this.showCallout(pickCallout(CALLOUTS.rally), 'gold', 800);
          }
        } else if (ev.isSmash) {
          this.shakeIntensity = this.reducedMotion ? 0 : Math.max(this.shakeIntensity, 0.022);
        }
      }
    }

    // Net-rebound timeout safeguard: never leave the game stuck after hitting the net
    if (this.netRebounded) {
      this.netReboundTimer += dt;
      if (this.netReboundTimer >= 0.65) {
        this.awardPoint(this.lastHitter === 'player' ? 'ai' : 'player');
        return;
      }
    }

    // Dead-ball / tabletop stall watchdog safeguard
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy, this.ball.vz);
    if (this.ball.y < TABLE_TOP_Y + BALL_RADIUS + 0.09 && ballSpeed < 0.8) {
      this.ballStallTimer += dt;
      if (this.ballStallTimer >= 0.45) {
        if (this.lastHitter === 'player') {
          this.awardPoint(this.bouncedOnOpponentSinceHit ? 'player' : 'ai');
        } else if (this.lastHitter === 'ai') {
          this.awardPoint(this.bouncedOnOpponentSinceHit ? 'ai' : 'player');
        } else {
          this.resetBallForServe(this.server);
          this.phase = 'serve_wait';
          this.emitHud(true);
        }
        return;
      }
    } else {
      this.ballStallTimer = 0;
    }

    // Out-of-bounds safety check (wide/long ball flying past the rooftop area)
    if (Math.abs(this.ball.x) > 4.2 || Math.abs(this.ball.z) > 4.6 || this.ball.y < -1.0) {
      if (this.lastHitter === 'player') {
        this.awardPoint(this.bouncedOnOpponentSinceHit ? 'player' : 'ai');
      } else {
        this.awardPoint(this.bouncedOnOpponentSinceHit ? 'ai' : 'player');
      }
    }
  }

  private updatePrayerFlags(): void {
    const t = this.elapsedTime;
    for (const fh of this.flags) {
      const posAttr = fh.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const base = fh.basePositions;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1]; // 0 at top rope, negative toward hanging bottom edge
        const hangFactor = Math.min(1, Math.abs(by) / 0.34);
        const wave = Math.sin(t * 4.4 + fh.phaseOffset + bx * 5.0 + by * 6.0) * 0.055 * hangFactor;
        const flutter = Math.cos(t * 8.6 + fh.phaseOffset * 1.4 + bx * 9.0) * 0.016 * hangFactor;
        arr[i + 2] = base[i + 2] + wave + flutter;
        arr[i + 1] = by + wave * 0.14;
      }
      posAttr.needsUpdate = true;
    }

    // Subtle net cord vibration after a net clip
    if (this.netFlexTimer > 0) {
      this.netFlexTimer = Math.max(0, this.netFlexTimer - 0.016);
      this.netMesh.position.z = Math.sin(this.elapsedTime * 72) * 0.012 * (this.netFlexTimer / 0.28);
    } else if (this.netMesh.position.z !== 0) {
      this.netMesh.position.z = 0;
    }
  }

  private updateJuice(dt: number): void {
    for (const r of this.ripples) {
      if (r.age >= r.maxAge) continue;
      r.age += dt;
      const p = r.age / r.maxAge;
      if (p >= 1) {
        r.mesh.visible = false;
      } else {
        r.mesh.scale.setScalar(0.6 + p * 3.1);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.65;
      }
    }

    for (const s of this.sparks) {
      if (s.age >= s.maxAge) continue;
      s.age += dt;
      const p = s.age / s.maxAge;
      if (p >= 1) {
        s.mesh.visible = false;
      } else {
        s.vy -= 9.5 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.mesh.scale.setScalar(1 - p * 0.7);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      }
    }

    // Subtle ball speed trail (only visible during active high-speed rally)
    const speed = Math.hypot(this.ball.vx, this.ball.vy, this.ball.vz);
    for (let i = TRAIL_LEN - 1; i > 0; i--) {
      this.trailHistory[i].copy(this.trailHistory[i - 1]);
    }
    this.trailHistory[0].set(this.ball.x, this.ball.y, this.ball.z);

    const showTrail = this.phase === 'playing' && speed > 3.6;
    for (let i = 0; i < TRAIL_LEN; i++) {
      const m = this.trailMeshes[i];
      if (!showTrail) {
        m.visible = false;
        continue;
      }
      const frac = 1 - i / TRAIL_LEN;
      m.visible = true;
      m.position.copy(this.trailHistory[i]);
      m.scale.setScalar(frac * 0.85);
      (m.material as THREE.MeshBasicMaterial).opacity = frac * Math.min(0.28, (speed - 3.6) * 0.06);
    }
  }

  private syncMeshes(dt: number): void {
    // Ball position & visible spin rotation
    this.ballMesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    const spinMag = Math.hypot(this.ball.wx, this.ball.wy, this.ball.wz);
    if (spinMag > 0.05) {
      this._spinAxis.set(this.ball.wx, this.ball.wy, this.ball.wz).normalize();
      this._spinQuat.setFromAxisAngle(this._spinAxis, Math.min(0.6, spinMag * dt));
      this.ballMesh.quaternion.premultiply(this._spinQuat);
    }

    // Projected drop-shadow directly beneath the ball onto tabletop (essential depth cue!)
    const overTable =
      Math.abs(this.ball.x) <= TABLE_HALF_W + 0.03 &&
      Math.abs(this.ball.z) <= TABLE_HALF_L + 0.03;

    if (overTable && this.ball.y >= TABLE_TOP_Y - 0.05) {
      const hAbove = Math.max(0, this.ball.y - TABLE_TOP_Y - BALL_RADIUS);
      this.tableShadowMesh.visible = true;
      this.tableShadowMesh.position.set(this.ball.x, TABLE_TOP_Y + 0.0025, this.ball.z);
      const s = 0.82 + Math.min(1.6, hAbove * 1.4);
      this.tableShadowMesh.scale.setScalar(s);
      (this.tableShadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.16, 0.68 - hAbove * 0.68);
      this.floorShadowMesh.visible = false;
    } else {
      this.tableShadowMesh.visible = false;
      this.floorShadowMesh.visible = true;
      this.floorShadowMesh.position.set(this.ball.x, 0.006, this.ball.z);
      const hFloor = Math.max(0, this.ball.y - BALL_RADIUS);
      this.floorShadowMesh.scale.setScalar(0.9 + Math.min(1.8, hFloor * 0.9));
      (this.floorShadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.40 - hFloor * 0.25);
    }

    // Player flared raw-wood crimson paddle (crimson hitting rubber tracks smooth orbit angle!)
    this.playerPaddleMesh.position.set(this.playerPaddle.x, this.playerPaddle.y, this.playerPaddle.z);
    const localX = this.playerPaddle.x * this.playerSide;
    const handRoll = THREE.MathUtils.clamp(-0.40 - localX * 0.42, -0.82, 0.56);
    const yawShowRim = this.phase === 'title' ? this.camOrbitAngle - 0.34 : this.camOrbitAngle + this.playerPaddle.tiltY;
    this.playerPaddleMesh.rotation.set(this.playerPaddle.tiltX, yawShowRim, handRoll);

    // Opponent AI paddle
    this.aiPaddleMesh.position.set(this.aiPaddle.x, this.aiPaddle.y, this.aiPaddle.z);
    const aiLocalX = this.aiPaddle.x * -this.playerSide;
    const aiRoll = THREE.MathUtils.clamp(0.32 - aiLocalX * 0.35, -0.62, 0.62);
    this.aiPaddleMesh.rotation.set(this.aiPaddle.tiltX, this.camOrbitAngle + this.aiPaddle.tiltY, aiRoll);
  }

  private updateCamera(dt: number): void {
    // Advance smooth cubic ease-in-out 180° orbit transition when switching sides
    let arcLift = 0;
    if (this.camOrbitProgress < 1) {
      this.camOrbitProgress = Math.min(1, this.camOrbitProgress + dt / this.camOrbitDuration);
      const p = this.camOrbitProgress;
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.camOrbitAngle = THREE.MathUtils.lerp(this.camOrbitStart, this.camOrbitTarget, ease);
      arcLift = Math.sin(ease * Math.PI);
    } else {
      this.camOrbitAngle = this.camOrbitTarget;
    }

    const angle = this.camOrbitAngle;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const baseRadius = this.baseCamPos.z + arcLift * 0.55;
    const lookR = this.baseCamLook.z; // negative -> looks across table center toward opposite side

    // Gentle panoramic drift on title screen showcasing Kathmandu rooftop
    if (this.phase === 'title') {
      const driftAngle = angle + Math.sin(this.elapsedTime * 0.28) * 0.14;
      const driftY = Math.cos(this.elapsedTime * 0.22) * 0.05;
      const r = baseRadius + 0.12;
      this._tmpVec.set(
        Math.sin(driftAngle) * r,
        this.baseCamPos.y + driftY + arcLift * 0.42,
        Math.cos(driftAngle) * r,
      );
      this.camera.position.lerp(this._tmpVec, Math.min(1, dt * 6));
      this.camera.lookAt(
        Math.sin(angle) * lookR,
        this.baseCamLook.y + 0.04,
        Math.cos(angle) * lookR,
      );
      return;
    }

    // Subtle behind-the-paddle camera parallax (fades gently out during the 180° swing)
    const parallaxScale = 1 - arcLift;
    const localPaddleX = this.playerPaddle.x * this.playerSide;
    const rightShift = THREE.MathUtils.clamp(localPaddleX * 0.18, -0.24, 0.24) * parallaxScale;
    const heightShift =
      THREE.MathUtils.clamp((this.playerPaddle.y - TABLE_TOP_Y - 0.25) * 0.09, -0.04, 0.07) * parallaxScale;

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0.001) {
      sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-16 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    // Local right unit vector around table center at orbit angle is (cosA, 0, -sinA)
    const targetX = sinA * baseRadius + rightShift * cosA;
    const targetY = this.baseCamPos.y + arcLift * 0.42 + heightShift;
    const targetZ = cosA * baseRadius - rightShift * sinA;

    // During the 180° orbit, track polar coordinates directly so the camera NEVER cuts through the table
    if (this.camOrbitProgress < 1) {
      this.camera.position.set(targetX + sx, targetY + sy, targetZ);
    } else {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 8, dt) + sx;
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 8, dt) + sy;
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 8, dt);
    }

    const localBallX = this.ball.x * this.playerSide;
    const lookSideShift = THREE.MathUtils.clamp(localBallX * 0.14, -0.2, 0.2) * parallaxScale;
    const lookX = sinA * lookR + lookSideShift * cosA;
    const lookZ = cosA * lookR - lookSideShift * sinA;
    this.camera.lookAt(lookX, this.baseCamLook.y, lookZ);
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 60) return;
    this.lastHudEmit = now;
    this.pendingHudDirty = false;

    let serveHint = '';
    if (this.phase === 'serve_wait') {
      serveHint =
        this.server === 'player'
          ? 'Your Serve — swing forward, slice down, or swipe sideways'
          : 'Opponent Serving';
    }

    this.onHudUpdate({
      phase: this.phase,
      playerScore: this.playerScore,
      aiScore: this.aiScore,
      server: this.server,
      playerSide: this.playerSide,
      difficulty: this.ai.getDifficulty(),
      serveStyle: this.serveStyle,
      cameraZoom: this.cameraZoom,
      muted: this.sound.isMuted(),
      winner: this.winner,
      rallyCount: this.rallyCount,
      longestRally: this.longestRally,
      playerSmashes: this.playerSmashes,
      callout: this.currentCallout,
      serveHint,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    if (this.calloutTimeout !== null) {
      window.clearTimeout(this.calloutTimeout);
    }

    window.removeEventListener('resize', this.handleResizeBound);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMoveBound);
    dom.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    dom.removeEventListener('pointercancel', this.handlePointerUpBound);
    dom.removeEventListener('wheel', this.handleWheelBound);
    dom.removeEventListener('webglcontextlost', this.handleContextLostBound);

    if (this.ownsSound) {
      this.sound.dispose();
    }

    for (const d of this.disposables) {
      d.dispose();
    }
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
