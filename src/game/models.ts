import * as THREE from 'three';
import {
  BALL_RADIUS,
  NET_HALF_W,
  NET_HEIGHT,
  PADDLE_BLADE_H,
  PADDLE_BLADE_W,
  PADDLE_THICKNESS,
  ROOF_HALF_D,
  ROOF_HALF_W,
  TABLE_HALF_L,
  TABLE_HALF_W,
  TABLE_HEIGHT,
  TABLE_LENGTH,
  TABLE_THICKNESS,
  TABLE_TOP_Y,
  TABLE_WIDTH,
} from './constants';
import {
  createBallTexture,
  createCarvedWindowTexture,
  createDropShadowTexture,
  createKathmanduFacadeTexture,
  createNetTexture,
  createNewariBrickTextures,
  createPlywoodEdgeTexture,
  createPrayerFlagTexture,
  createRawWoodTexture,
  createRooftopAoTexture,
  createRooftopConcreteTextures,
  createRubberTextures,
  createTableTopTextures,
} from './textures';

export interface PrayerFlagHandle {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  phaseOffset: number;
  width: number;
}

export interface RooftopAssets {
  root: THREE.Group;
  flags: PrayerFlagHandle[];
  disposables: { dispose: () => void }[];
}

/**
 * Builds the composite ITTF-proportioned matte dark-blue table tennis table,
 * steel H-frame legs grounded at y = 0, taut net, and brushed steel screw clamps.
 */
export function buildTable(anisotropy: number, disposables: { dispose: () => void }[]): {
  group: THREE.Group;
  netMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.name = 'TableTennisTable';

  const topTex = createTableTopTextures(anisotropy);
  const netTex = createNetTexture(anisotropy);
  disposables.push(topTex.map, topTex.roughnessMap, netTex);

  // Tabletop core (side apron edge painted deep slate navy)
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0x102238,
    roughness: 0.58,
    metalness: 0.12,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex.map,
    roughnessMap: topTex.roughnessMap,
    roughness: 1.0, // roughnessMap supplies ~0.64-0.72 matte finish
    metalness: 0.04,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    roughness: 0.85,
    metalness: 0.05,
  });
  disposables.push(sideMat, topMat, bottomMat);

  // BoxGeometry material order: +x, -x, +y (top), -y (bottom), +z, -z
  const topGeo = new THREE.BoxGeometry(TABLE_WIDTH, TABLE_THICKNESS, TABLE_LENGTH);
  disposables.push(topGeo);
  const topMesh = new THREE.Mesh(topGeo, [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat]);
  topMesh.position.y = TABLE_TOP_Y - TABLE_THICKNESS / 2;
  topMesh.receiveShadow = true;
  topMesh.castShadow = true;
  group.add(topMesh);

  // Aluminum trim apron rails beneath tabletop edge
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x2b323a,
    roughness: 0.38,
    metalness: 0.72,
  });
  disposables.push(apronMat);

  const apronH = 0.042;
  const apronSideGeo = new THREE.BoxGeometry(0.025, apronH, TABLE_LENGTH - 0.12);
  const apronEndGeo = new THREE.BoxGeometry(TABLE_WIDTH - 0.12, apronH, 0.025);
  disposables.push(apronSideGeo, apronEndGeo);

  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(apronSideGeo, apronMat);
    rail.position.set(sx * (TABLE_HALF_W - 0.055), TABLE_TOP_Y - TABLE_THICKNESS - apronH / 2, 0);
    rail.castShadow = true;
    group.add(rail);
  }
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(apronEndGeo, apronMat);
    rail.position.set(0, TABLE_TOP_Y - TABLE_THICKNESS - apronH / 2, sz * (TABLE_HALF_L - 0.055));
    rail.castShadow = true;
    group.add(rail);
  }

  // Twin H-frame tubular steel legs with cross-braces & rubber feet grounded at y = 0
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x363b42,
    roughness: 0.34,
    metalness: 0.82,
  });
  const footMat = new THREE.MeshStandardMaterial({
    color: 0x1a1a1a,
    roughness: 0.9,
    metalness: 0.05,
  });
  disposables.push(steelMat, footMat);

  const legH = TABLE_TOP_Y - TABLE_THICKNESS - 0.028;
  const legGeo = new THREE.BoxGeometry(0.042, legH, 0.042);
  const footGeo = new THREE.CylinderGeometry(0.032, 0.034, 0.028, 12);
  const crossGeo = new THREE.BoxGeometry(TABLE_WIDTH - 0.32, 0.034, 0.034);
  const braceGeo = new THREE.BoxGeometry(0.026, 0.026, TABLE_LENGTH - 0.98);
  disposables.push(legGeo, footGeo, crossGeo, braceGeo);

  const legZOffsets = [-TABLE_HALF_L + 0.44, TABLE_HALF_L - 0.44];
  const legXOffsets = [-TABLE_HALF_W + 0.16, TABLE_HALF_W - 0.16];

  for (const lz of legZOffsets) {
    for (const lx of legXOffsets) {
      const foot = new THREE.Mesh(footGeo, footMat);
      foot.position.set(lx, 0.014, lz);
      foot.castShadow = true;
      foot.receiveShadow = true;
      group.add(foot);

      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(lx, 0.028 + legH / 2, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
    }
    const cross = new THREE.Mesh(crossGeo, steelMat);
    cross.position.set(0, 0.28, lz);
    cross.castShadow = true;
    group.add(cross);
  }

  for (const lx of legXOffsets) {
    const brace = new THREE.Mesh(braceGeo, steelMat);
    brace.position.set(lx, 0.28, 0);
    brace.castShadow = true;
    group.add(brace);
  }

  // Subtle floor contact shadow beneath the table footprint
  const floorShadowTex = createDropShadowTexture();
  disposables.push(floorShadowTex);
  const floorShadowGeo = new THREE.PlaneGeometry(TABLE_WIDTH + 0.9, TABLE_LENGTH + 0.9);
  floorShadowGeo.rotateX(-Math.PI / 2);
  const floorShadowMat = new THREE.MeshBasicMaterial({
    map: floorShadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  disposables.push(floorShadowGeo, floorShadowMat);
  const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
  floorShadow.position.y = 0.004;
  group.add(floorShadow);

  // Tensioned net assembly with white cotton top tape
  const netGeo = new THREE.PlaneGeometry(NET_HALF_W * 2, NET_HEIGHT, 24, 2);
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.12,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.02,
  });
  disposables.push(netGeo, netMat);
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.y = TABLE_TOP_Y + NET_HEIGHT / 2;
  netMesh.castShadow = true;
  netMesh.receiveShadow = true;
  group.add(netMesh);

  // Side metal net posts & classic screw clamps gripping the tabletop
  const clampMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8cf,
    roughness: 0.26,
    metalness: 0.88,
  });
  const clampPadMat = new THREE.MeshStandardMaterial({
    color: 0x202226,
    roughness: 0.85,
    metalness: 0.1,
  });
  disposables.push(clampMat, clampPadMat);

  const postGeo = new THREE.CylinderGeometry(0.011, 0.011, NET_HEIGHT + 0.028, 12);
  const topJawGeo = new THREE.BoxGeometry(0.068, 0.014, 0.036);
  const verticalBarGeo = new THREE.BoxGeometry(0.014, TABLE_THICKNESS + 0.056, 0.036);
  const screwGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.052, 8);
  const knobGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10);
  disposables.push(postGeo, topJawGeo, verticalBarGeo, screwGeo, knobGeo);

  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, clampMat);
    post.position.set(sx * NET_HALF_W, TABLE_TOP_Y + NET_HEIGHT / 2 + 0.006, 0);
    post.castShadow = true;
    group.add(post);

    // Clamp bracket gripping side edge
    const bracket = new THREE.Group();
    bracket.position.set(sx * TABLE_HALF_W, TABLE_TOP_Y, 0);

    const jaw = new THREE.Mesh(topJawGeo, clampMat);
    jaw.position.set(sx * 0.015, 0.007, 0);
    bracket.add(jaw);

    const vBar = new THREE.Mesh(verticalBarGeo, clampMat);
    vBar.position.set(sx * 0.045, -TABLE_THICKNESS / 2 - 0.006, 0);
    bracket.add(vBar);

    const screw = new THREE.Mesh(screwGeo, clampMat);
    screw.position.set(sx * 0.016, -TABLE_THICKNESS - 0.028, 0);
    bracket.add(screw);

    const knob = new THREE.Mesh(knobGeo, clampPadMat);
    knob.position.set(sx * 0.016, -TABLE_THICKNESS - 0.052, 0);
    bracket.add(knob);

    // Horizontal sleeve bar connecting bracket out to net post
    const armGeo = new THREE.BoxGeometry(0.155, 0.014, 0.02);
    disposables.push(armGeo);
    const arm = new THREE.Mesh(armGeo, clampMat);
    arm.position.set(sx * 0.08, 0.005, 0);
    bracket.add(arm);

    group.add(bracket);
  }

  return { group, netMesh };
}

/**
 * Builds a realistic flared raw-wood paddle with layered 5-ply bevelled edge,
 * crimson-red slightly glossy dimpled rubber on hitting face (and charcoal reverse).
 * For the AI paddle, colors are flipped per official ITTF two-color rules.
 */
export function buildPaddle(
  isAI: boolean,
  anisotropy: number,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const paddle = new THREE.Group();
  paddle.name = isAI ? 'OpponentPaddle' : 'PlayerPaddle';

  const woodTex = createRawWoodTexture(anisotropy, true);
  const plyTex = createPlywoodEdgeTexture(anisotropy);
  const crimsonTex = createRubberTextures('crimson', anisotropy);
  const charcoalTex = createRubberTextures('charcoal', anisotropy);
  disposables.push(
    woodTex,
    plyTex,
    crimsonTex.map,
    crimsonTex.bumpMap,
    crimsonTex.roughnessMap,
    charcoalTex.map,
    charcoalTex.bumpMap,
    charcoalTex.roughnessMap,
  );

  // Authentic oval-teardrop blade silhouette
  const bladeShape = new THREE.Shape();
  const rw = PADDLE_BLADE_W / 2;
  const rh = PADDLE_BLADE_H / 2;
  bladeShape.moveTo(-0.02, -rh);
  bladeShape.bezierCurveTo(-rw * 0.96, -rh * 0.92, -rw * 1.06, rh * 0.25, -rw * 0.72, rh * 0.78);
  bladeShape.bezierCurveTo(-rw * 0.36, rh * 1.08, rw * 0.36, rh * 1.08, rw * 0.72, rh * 0.78);
  bladeShape.bezierCurveTo(rw * 1.06, rh * 0.25, rw * 0.96, -rh * 0.92, 0.02, -rh);
  bladeShape.lineTo(-0.02, -rh);

  // Layered 5-ply wood blade core
  const coreThick = 0.008;
  const coreGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: coreThick,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 2,
    curveSegments: 28,
  });
  coreGeo.translate(0, 0.032, -coreThick / 2);
  disposables.push(coreGeo);

  const plyMat = new THREE.MeshStandardMaterial({
    map: plyTex,
    roughness: 0.68,
    metalness: 0.02,
  });
  disposables.push(plyMat);
  const coreMesh = new THREE.Mesh(coreGeo, plyMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  paddle.add(coreMesh);

  // Rubber hitting sheets (crimson-red slightly glossy dimpled rubber on player front face)
  const frontTex = isAI ? charcoalTex : crimsonTex;
  const backTex = isAI ? crimsonTex : charcoalTex;

  const frontRubberMat = new THREE.MeshPhysicalMaterial({
    map: frontTex.map,
    bumpMap: frontTex.bumpMap,
    bumpScale: 0.0018,
    roughnessMap: frontTex.roughnessMap,
    roughness: 0.92, // multiplied with roughnessMap (~0.34-0.42 satin sheen)
    metalness: 0.02,
    clearcoat: isAI ? 0.25 : 0.42,
    clearcoatRoughness: 0.26,
  });
  const backRubberMat = new THREE.MeshPhysicalMaterial({
    map: backTex.map,
    bumpMap: backTex.bumpMap,
    bumpScale: 0.0018,
    roughnessMap: backTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
  });
  disposables.push(frontRubberMat, backRubberMat);

  const rubThick = (PADDLE_THICKNESS - coreThick) * 0.52;
  const rubberGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: rubThick,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: -0.0022,
    bevelSegments: 2,
    curveSegments: 28,
  });
  disposables.push(rubberGeo);

  // Normalize UVs on rubber faces so the dimpled texture maps cleanly across the blade
  const posAttr = rubberGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = posAttr.getX(i) / PADDLE_BLADE_W + 0.5;
    uvArr[i * 2 + 1] = posAttr.getY(i) / PADDLE_BLADE_H + 0.5;
  }
  rubberGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  // Player hits toward -Z; rubber facing opponent is at -Z, rubber facing player camera is at +Z.
  // For player paddle, put the gorgeous crimson-red rubber on BOTH visible camera face and edge-lit angle,
  // or crimson facing camera (+Z) so the player always sees their iconic crimson red bat clearly while playing!
  const cameraSideRubber = new THREE.Mesh(rubberGeo, frontRubberMat);
  cameraSideRubber.position.set(0, 0.032, coreThick / 2);
  cameraSideRubber.castShadow = true;
  cameraSideRubber.receiveShadow = true;
  paddle.add(cameraSideRubber);

  const oppositeRubber = new THREE.Mesh(rubberGeo, backRubberMat);
  oppositeRubber.position.set(0, 0.032, -coreThick / 2 - rubThick);
  oppositeRubber.castShadow = true;
  oppositeRubber.receiveShadow = true;
  paddle.add(oppositeRubber);

  // Flared raw-wood handle sculpted via tapered Box/Cylinder profile
  const handleMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.72,
    metalness: 0.0,
  });
  disposables.push(handleMat);

  // Lathe profile for authentic flared ergonomic shakehand grip (wider at bottom flare)
  const flarePts = [
    new THREE.Vector2(0.0, -0.068),
    new THREE.Vector2(0.0175, -0.068),
    new THREE.Vector2(0.0185, -0.06),
    new THREE.Vector2(0.0155, -0.04),
    new THREE.Vector2(0.0132, -0.012),
    new THREE.Vector2(0.0145, 0.018),
    new THREE.Vector2(0.0165, 0.038),
    new THREE.Vector2(0.0, 0.038),
  ];
  const handleGeo = new THREE.LatheGeometry(flarePts, 20);
  // Slightly flatten handle in Z so it sits comfortably like a real shakehand bat
  handleGeo.scale(1.06, 1.0, 0.74);
  handleGeo.translate(0, -0.082, 0);
  disposables.push(handleGeo);

  const handleMesh = new THREE.Mesh(handleGeo, handleMat);
  handleMesh.castShadow = true;
  handleMesh.receiveShadow = true;
  paddle.add(handleMesh);

  // Subtle brass butt-cap lens inset at base of handle
  const capGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.004, 16);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xc99c4e,
    roughness: 0.28,
    metalness: 0.85,
  });
  disposables.push(capGeo, capMat);
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.set(0, -0.149, 0);
  paddle.add(cap);

  // Natural raw-wood wing shoulders joining handle to blade
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0xc99f71,
    roughness: 0.78,
    metalness: 0.0,
  });
  disposables.push(shoulderMat);
  const shoulderGeo = new THREE.CylinderGeometry(0.019, 0.015, 0.022, 12);
  shoulderGeo.scale(1.5, 1.0, 0.42);
  disposables.push(shoulderGeo);
  const shoulder = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulder.position.set(0, -0.046, 0);
  paddle.add(shoulder);

  return paddle;
}

/**
 * Builds the 40mm-scale natural matte-orange celluloid ball plus a dedicated
 * vertical drop-shadow mesh projected directly onto the table surface for crisp depth perception.
 */
export function buildBall(
  anisotropy: number,
  disposables: { dispose: () => void }[],
): {
  ballMesh: THREE.Mesh;
  tableShadowMesh: THREE.Mesh;
  floorShadowMesh: THREE.Mesh;
} {
  const ballTex = createBallTexture(anisotropy);
  const shadowTex = createDropShadowTexture();
  disposables.push(ballTex, shadowTex);

  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 28, 22);
  const ballMat = new THREE.MeshStandardMaterial({
    map: ballTex,
    roughness: 0.41, // natural matte celluloid with crisp warm sun highlight
    metalness: 0.0,
    emissive: 0x260c00,
    emissiveIntensity: 0.025, // tiny bounce tint without flattening shadow hemisphere
  });
  disposables.push(ballGeo, ballMat);

  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = false;
  ballMesh.name = 'CelluloidBall';

  // Projected vertical drop shadow on tabletop (gives unmistakable height/depth perception!)
  const tShadowGeo = new THREE.PlaneGeometry(BALL_RADIUS * 3.8, BALL_RADIUS * 3.8);
  tShadowGeo.rotateX(-Math.PI / 2);
  const tShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(tShadowGeo, tShadowMat);
  const tableShadowMesh = new THREE.Mesh(tShadowGeo, tShadowMat);
  tableShadowMesh.position.y = TABLE_TOP_Y + 0.002;
  tableShadowMesh.renderOrder = 2;

  // Projected shadow when ball goes past the table over the concrete rooftop
  const fShadowGeo = new THREE.PlaneGeometry(BALL_RADIUS * 4.4, BALL_RADIUS * 4.4);
  fShadowGeo.rotateX(-Math.PI / 2);
  const fShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  disposables.push(fShadowGeo, fShadowMat);
  const floorShadowMesh = new THREE.Mesh(fShadowGeo, fShadowMat);
  floorShadowMesh.position.y = 0.006;

  return { ballMesh, tableShadowMesh, floorShadowMesh };
}

/**
 * Builds the sun-drenched Kirtipur / Patan rooftop environment surrounded by
 * Kathmandu Valley terracotta roofs, misty layered hills, and distant Himalayan peaks.
 */
export function buildRooftopEnvironment(anisotropy: number): RooftopAssets {
  const root = new THREE.Group();
  root.name = 'KirtipurRooftop';
  const flags: PrayerFlagHandle[] = [];
  const disposables: { dispose: () => void }[] = [];

  // ── 1. Natural Golden-Hour Sky Dome Shader with Wispy Cirrus Clouds ────────
  const skyGeo = new THREE.SphereGeometry(220, 48, 28);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#284c7a') },
      uMid: { value: new THREE.Color('#7f7c91') },
      uHorizon: { value: new THREE.Color('#ebb07a') },
      uSunDir: { value: new THREE.Vector3(0.62, 0.21, -0.75).normalize() },
      uSunColor: { value: new THREE.Color('#ffe9bc') },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;

      // Lightweight procedural 2D hash & FBM for delicate high-altitude cirrus clouds
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);

        // Natural Rayleigh-like golden-hour vertical gradient
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenith, smoothstep(0.20, 0.78, h));

        // Warm Mie forward scatter halo near the low western sun
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        col += uSunColor * pow(sunAmt, 7.0) * 0.28;
        col += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 64.0) * 0.42;
        col += vec3(1.0, 0.97, 0.90) * pow(sunAmt, 420.0) * 1.25;

        // Soft sunlit wispy Himalayan cirrus clouds above the horizon
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.14) * vec2(1.1, 1.85);
          float c1 = fbm(uv + vec2(2.4, -1.2));
          float c2 = fbm(uv * 1.9 + vec2(-0.8, 3.1));
          float cloudMask = smoothstep(0.49, 0.82, c1 * 0.72 + c2 * 0.36);
          cloudMask *= smoothstep(0.02, 0.14, dir.y) * smoothstep(0.88, 0.25, dir.y);
          vec3 cloudShadow = vec3(0.56, 0.49, 0.55);
          vec3 cloudLit = mix(vec3(0.98, 0.79, 0.62), vec3(1.0, 0.93, 0.80), pow(sunAmt, 3.0));
          float edgeLit = smoothstep(0.35, 0.85, c2);
          vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(0.42 + edgeLit * 0.55 + sunAmt * 0.3, 0.0, 1.0));
          col = mix(col, cloudCol, cloudMask * 0.52);
        }

        // Warm misty valley floor tone below horizon
        if (dir.y < 0.0) {
          col = mix(uHorizon, vec3(0.56, 0.42, 0.34), clamp(-dir.y * 4.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  root.add(skyDome);

  // ── 2. Rooftop Concrete Terrace Floor (y = 0) + Perimeter AO Grounding ─────
  const concTex = createRooftopConcreteTextures(anisotropy);
  const brickTex = createNewariBrickTextures(anisotropy);
  const aoTex = createRooftopAoTexture();
  disposables.push(concTex.map, concTex.roughnessMap, brickTex.map, brickTex.bumpMap, aoTex);

  const floorGeo = new THREE.BoxGeometry(ROOF_HALF_W * 2, 0.4, ROOF_HALF_D * 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: concTex.map,
    roughnessMap: concTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
  });
  disposables.push(floorGeo, floorMat);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.2;
  floor.receiveShadow = true;
  root.add(floor);

  // Soft perimeter AO plane anchoring the terracotta parapet walls onto the slab
  const aoGeo = new THREE.PlaneGeometry(ROOF_HALF_W * 2 - 0.14, ROOF_HALF_D * 2 - 0.14);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(aoGeo, aoMat);
  const aoPlane = new THREE.Mesh(aoGeo, aoMat);
  aoPlane.position.y = 0.002;
  root.add(aoPlane);

  // Lower building body supporting our rooftop (so descending rooftops feel grounded)
  const brickMat = new THREE.MeshStandardMaterial({
    map: brickTex.map,
    bumpMap: brickTex.bumpMap,
    bumpScale: 0.018,
    roughness: 0.92,
    metalness: 0.0,
  });
  const copingMat = new THREE.MeshStandardMaterial({
    color: 0xc2b4a0,
    roughness: 0.86,
    metalness: 0.02,
  });
  disposables.push(brickMat, copingMat);

  const baseBodyGeo = new THREE.BoxGeometry(ROOF_HALF_W * 2 + 0.04, 14, ROOF_HALF_D * 2 + 0.04);
  disposables.push(baseBodyGeo);
  const baseBody = new THREE.Mesh(baseBodyGeo, brickMat);
  baseBody.position.y = -7.2;
  root.add(baseBody);

  // ── 3. Low Newari Terracotta Brick Parapet Walls & Stone Coping ────────────
  const wallH = 0.88;
  const wallT = 0.28;
  const frontWallGeo = new THREE.BoxGeometry(ROOF_HALF_W * 2 + wallT, wallH, wallT);
  const sideWallGeo = new THREE.BoxGeometry(wallT, wallH, ROOF_HALF_D * 2);
  const frontCapGeo = new THREE.BoxGeometry(ROOF_HALF_W * 2 + wallT + 0.1, 0.075, wallT + 0.1);
  const sideCapGeo = new THREE.BoxGeometry(wallT + 0.1, 0.075, ROOF_HALF_D * 2 + 0.1);
  disposables.push(frontWallGeo, sideWallGeo, frontCapGeo, sideCapGeo);

  // Far wall (opponent horizon side) kept slightly lower for panoramic Kathmandu view!
  const farWallH = 0.68;
  const farWallGeo = new THREE.BoxGeometry(ROOF_HALF_W * 2 + wallT, farWallH, wallT);
  disposables.push(farWallGeo);

  const farWall = new THREE.Mesh(farWallGeo, brickMat);
  farWall.position.set(0, farWallH / 2, -ROOF_HALF_D);
  farWall.castShadow = true;
  farWall.receiveShadow = true;
  root.add(farWall);

  const farCap = new THREE.Mesh(frontCapGeo, copingMat);
  farCap.position.set(0, farWallH + 0.0375, -ROOF_HALF_D);
  farCap.castShadow = true;
  farCap.receiveShadow = true;
  root.add(farCap);

  // Near wall (opposite end when player switches sides) — also capped with stone coping!
  const nearWall = new THREE.Mesh(frontWallGeo, brickMat);
  nearWall.position.set(0, wallH / 2, ROOF_HALF_D);
  nearWall.castShadow = true;
  nearWall.receiveShadow = true;
  root.add(nearWall);

  const nearCap = new THREE.Mesh(frontCapGeo, copingMat);
  nearCap.position.set(0, wallH + 0.0375, ROOF_HALF_D);
  nearCap.castShadow = true;
  nearCap.receiveShadow = true;
  root.add(nearCap);

  for (const sx of [-1, 1]) {
    const sw = new THREE.Mesh(sideWallGeo, brickMat);
    sw.position.set(sx * ROOF_HALF_W, wallH / 2, 0);
    sw.castShadow = true;
    sw.receiveShadow = true;
    root.add(sw);

    const sc = new THREE.Mesh(sideCapGeo, copingMat);
    sc.position.set(sx * ROOF_HALF_W, wallH + 0.0375, 0);
    sc.castShadow = true;
    sc.receiveShadow = true;
    root.add(sc);
  }

  // Carved dark-sal-wood corner posts holding prayer flag wires
  const salWoodMat = new THREE.MeshStandardMaterial({
    color: 0x4b2f21,
    roughness: 0.84,
    metalness: 0.02,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a2d,
    roughness: 0.55,
    metalness: 0.65,
  });
  disposables.push(salWoodMat, wireMat);

  const postH = 3.1;
  const cornerPostGeo = new THREE.CylinderGeometry(0.055, 0.068, postH, 10);
  const finialGeo = new THREE.ConeGeometry(0.072, 0.12, 8);
  disposables.push(cornerPostGeo, finialGeo);

  const postCoords: [number, number][] = [
    [-ROOF_HALF_W + 0.15, -ROOF_HALF_D + 0.15],
    [ROOF_HALF_W - 0.15, -ROOF_HALF_D + 0.15],
    [-ROOF_HALF_W + 0.15, 1.5],
    [ROOF_HALF_W - 0.15, 1.5],
  ];
  for (const [px, pz] of postCoords) {
    const p = new THREE.Mesh(cornerPostGeo, salWoodMat);
    p.position.set(px, postH / 2, pz);
    p.castShadow = true;
    root.add(p);

    const fin = new THREE.Mesh(finialGeo, salWoodMat);
    fin.position.set(px, postH + 0.06, pz);
    root.add(fin);
  }

  // ── 4. Fluttering Himalayan Lung Ta Prayer Flag Strings ───────────────────
  const flagColors = ['#1f5ea8', '#f2ede0', '#c22b26', '#2a7d4a', '#e6b82e'];
  const flagMats = flagColors.map((hex) => {
    const tex = createPrayerFlagTexture(hex, anisotropy);
    disposables.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0.0,
    });
    disposables.push(mat);
    return mat;
  });

  const addPrayerString = (start: THREE.Vector3, end: THREE.Vector3, sag: number, count: number, phaseBase: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const ropeGeo = new THREE.TubeGeometry(curve, 24, 0.009, 5, false);
    disposables.push(ropeGeo);
    const rope = new THREE.Mesh(ropeGeo, wireMat);
    root.add(rope);

    const flagW = 0.28;
    const flagH = 0.34;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.6) / (count + 0.2);
      const pos = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const geo = new THREE.PlaneGeometry(flagW, flagH, 4, 4);
      // Pivot at top edge so flags hang and wave naturally from the rope
      geo.translate(0, -flagH / 2, 0);
      disposables.push(geo);

      const mat = flagMats[i % flagMats.length];
      const flag = new THREE.Mesh(geo, mat);
      flag.position.copy(pos);
      flag.rotation.y = Math.atan2(tan.x, tan.z) + Math.PI / 2;
      flag.castShadow = true;
      root.add(flag);

      flags.push({
        mesh: flag,
        basePositions: new Float32Array(geo.attributes.position.array),
        phaseOffset: phaseBase + i * 0.65,
        width: flagW,
      });
    }
  };

  // Diagonal banner across the far valley horizon + flanking side strands
  addPrayerString(
    new THREE.Vector3(-ROOF_HALF_W + 0.15, postH - 0.1, -ROOF_HALF_D + 0.15),
    new THREE.Vector3(ROOF_HALF_W - 0.15, postH - 0.08, -ROOF_HALF_D + 0.15),
    0.58,
    22,
    0.0,
  );
  addPrayerString(
    new THREE.Vector3(-ROOF_HALF_W + 0.15, postH - 0.15, 1.5),
    new THREE.Vector3(-ROOF_HALF_W + 0.15, postH - 0.1, -ROOF_HALF_D + 0.15),
    0.42,
    14,
    1.8,
  );
  addPrayerString(
    new THREE.Vector3(ROOF_HALF_W - 0.15, postH - 0.12, 1.5),
    new THREE.Vector3(ROOF_HALF_W - 0.15, postH - 0.08, -ROOF_HALF_D + 0.15),
    0.42,
    14,
    3.1,
  );

  // ── 5. Signature Kathmandu Rooftop Props (Grounded at y = 0) ───────────────
  // Blue polyethylene water tank on low brick plinth (far left corner)
  const tankGroup = new THREE.Group();
  tankGroup.position.set(-4.15, 0, -4.65);

  const plinthGeo = new THREE.BoxGeometry(1.28, 0.36, 1.28);
  disposables.push(plinthGeo);
  const plinth = new THREE.Mesh(plinthGeo, brickMat);
  plinth.position.y = 0.18;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  tankGroup.add(plinth);

  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x1e4d7b,
    roughness: 0.42,
    metalness: 0.08,
  });
  const tankBodyGeo = new THREE.CylinderGeometry(0.54, 0.56, 1.32, 20);
  const tankLidGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.14, 14);
  const ribGeo = new THREE.TorusGeometry(0.555, 0.025, 8, 24);
  ribGeo.rotateX(Math.PI / 2);
  disposables.push(tankMat, tankBodyGeo, tankLidGeo, ribGeo);

  const tankBody = new THREE.Mesh(tankBodyGeo, tankMat);
  tankBody.position.y = 0.36 + 0.66;
  tankBody.castShadow = true;
  tankBody.receiveShadow = true;
  tankGroup.add(tankBody);

  for (const ry of [0.68, 1.02, 1.36]) {
    const rib = new THREE.Mesh(ribGeo, tankMat);
    rib.position.y = ry;
    tankGroup.add(rib);
  }
  const lid = new THREE.Mesh(tankLidGeo, tankMat);
  lid.position.y = 0.36 + 1.32 + 0.06;
  tankGroup.add(lid);

  root.add(tankGroup);

  // Brick stairwell exit house with Newari carved tikijhya lattice window & eaves
  const carvedWinTex = createCarvedWindowTexture(anisotropy);
  disposables.push(carvedWinTex);

  const stairGroup = new THREE.Group();
  stairGroup.position.set(4.15, 0, -4.45);
  const stairGeo = new THREE.BoxGeometry(2.15, 2.28, 2.05);
  const stairRoofGeo = new THREE.BoxGeometry(2.58, 0.14, 2.48);
  const stairParapetGeo = new THREE.BoxGeometry(2.42, 0.22, 0.14);
  const stairDoorGeo = new THREE.BoxGeometry(0.76, 1.56, 0.08);
  const pilasterGeo = new THREE.BoxGeometry(0.18, 2.28, 0.18);
  const woodFrameGeo = new THREE.BoxGeometry(0.82, 0.86, 0.10);
  const windowLatticeMat = new THREE.MeshStandardMaterial({
    map: carvedWinTex,
    roughness: 0.82,
    metalness: 0.04,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x3b2216,
    roughness: 0.84,
    metalness: 0.02,
  });
  disposables.push(
    stairGeo,
    stairRoofGeo,
    stairParapetGeo,
    stairDoorGeo,
    pilasterGeo,
    woodFrameGeo,
    windowLatticeMat,
    doorMat,
  );

  const stairBox = new THREE.Mesh(stairGeo, brickMat);
  stairBox.position.y = 1.14;
  stairBox.castShadow = true;
  stairBox.receiveShadow = true;
  stairGroup.add(stairBox);

  // Subtle corner brick pilasters for deeper silhouette & shadow lines
  for (const sx of [-1.02, 1.02]) {
    for (const sz of [-0.97, 0.97]) {
      const pil = new THREE.Mesh(pilasterGeo, copingMat);
      pil.position.set(sx, 1.14, sz);
      pil.castShadow = true;
      stairGroup.add(pil);
    }
  }

  const stairRoof = new THREE.Mesh(stairRoofGeo, copingMat);
  stairRoof.position.y = 2.35;
  stairRoof.castShadow = true;
  stairRoof.receiveShadow = true;
  stairGroup.add(stairRoof);

  // Low brick rooftop cap on stairwell
  const spFront = new THREE.Mesh(stairParapetGeo, brickMat);
  spFront.position.set(0, 2.52, 1.1);
  stairGroup.add(spFront);

  // Carved Newari tikijhya window inset facing player
  const wf = new THREE.Mesh(woodFrameGeo, windowLatticeMat);
  wf.position.set(0.45, 1.48, 1.04);
  wf.castShadow = true;
  stairGroup.add(wf);

  // Heavy dark timber stairwell door facing terrace
  const door = new THREE.Mesh(stairDoorGeo, doorMat);
  door.position.set(-0.42, 0.78, 1.03);
  door.castShadow = true;
  stairGroup.add(door);

  // Signature Kathmandu evacuated-tube rooftop solar water heater perched on stairwell
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x162436,
    roughness: 0.16,
    metalness: 0.85,
  });
  const tankSteelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4d8,
    roughness: 0.28,
    metalness: 0.86,
  });
  const solarDrumGeo = new THREE.CylinderGeometry(0.18, 0.18, 1.12, 16);
  solarDrumGeo.rotateZ(Math.PI / 2);
  const solarPanelGeo = new THREE.BoxGeometry(1.06, 0.05, 0.92);
  disposables.push(solarMat, tankSteelMat, solarDrumGeo, solarPanelGeo);

  const solarDrum = new THREE.Mesh(solarDrumGeo, tankSteelMat);
  solarDrum.position.set(-0.2, 2.98, 0.12);
  solarDrum.castShadow = true;
  stairGroup.add(solarDrum);

  const solarPanel = new THREE.Mesh(solarPanelGeo, solarMat);
  solarPanel.position.set(-0.2, 2.68, 0.42);
  solarPanel.rotation.x = 0.48;
  solarPanel.castShadow = true;
  stairGroup.add(solarPanel);

  root.add(stairGroup);

  // Terracotta flower pots with marigold/bush foliage (InstancedMesh leaves!)
  const potMat = new THREE.MeshStandardMaterial({
    color: 0xb65d38,
    roughness: 0.86,
    metalness: 0.0,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a1d,
    roughness: 0.96,
    metalness: 0.0,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
  });
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xf49d1a, // Nepali sayapatri marigold!
    roughness: 0.72,
    metalness: 0.0,
  });
  const potGeo = new THREE.CylinderGeometry(0.22, 0.14, 0.34, 14);
  const rimGeo = new THREE.TorusGeometry(0.22, 0.025, 8, 16);
  rimGeo.rotateX(Math.PI / 2);
  const soilGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12);
  const leafGeo = new THREE.DodecahedronGeometry(0.085, 0);
  const flowerGeo = new THREE.DodecahedronGeometry(0.045, 0);
  disposables.push(potMat, soilMat, leafMat, flowerMat, potGeo, rimGeo, soilGeo, leafGeo, flowerGeo);

  const potLocations: [number, number, number][] = [
    [-4.65, 0, -2.5],
    [-4.45, 0, -1.7],
    [4.65, 0, -2.2],
    [4.55, 0, -1.3],
    [-2.4, 0, -5.5],
    [2.1, 0, -5.5],
  ];

  const leafCount = potLocations.length * 14;
  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const flowerCount = potLocations.length * 5;
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let lIdx = 0;
  let fIdx = 0;

  potLocations.forEach(([px, py, pz], pIndex) => {
    const pot = new THREE.Mesh(potGeo, potMat);
    pot.position.set(px, py + 0.17, pz);
    pot.castShadow = true;
    pot.receiveShadow = true;
    root.add(pot);

    const rim = new THREE.Mesh(rimGeo, potMat);
    rim.position.set(px, py + 0.34, pz);
    root.add(rim);

    const soil = new THREE.Mesh(soilGeo, soilMat);
    soil.position.set(px, py + 0.32, pz);
    root.add(soil);

    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + pIndex * 0.7;
      const r = 0.04 + ((i * 37) % 10) * 0.015;
      const h = 0.38 + ((i * 23) % 10) * 0.025;
      dummy.position.set(px + Math.cos(a) * r, py + h, pz + Math.sin(a) * r);
      const s = 0.8 + ((i * 19) % 10) * 0.04;
      dummy.scale.set(s * 1.1, s * 0.9, s);
      dummy.rotation.set(i * 0.4, a, i * 0.3);
      dummy.updateMatrix();
      leafInst.setMatrixAt(lIdx, dummy.matrix);
      cTmp.setHSL(0.28 + ((i * 13) % 10) * 0.008, 0.48, 0.24 + ((i * 7) % 10) * 0.016);
      leafInst.setColorAt(lIdx, cTmp);
      lIdx++;
    }

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + pIndex;
      const r = 0.06 + (i % 2) * 0.06;
      dummy.position.set(px + Math.cos(a) * r, py + 0.56 + (i % 3) * 0.04, pz + Math.sin(a) * r);
      dummy.scale.setScalar(0.9 + (i % 3) * 0.14);
      dummy.rotation.set(0.3, a, 0.2);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(fIdx, dummy.matrix);
      fIdx++;
    }
  });
  leafInst.instanceMatrix.needsUpdate = true;
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  leafInst.computeBoundingSphere();
  leafInst.castShadow = true;
  flowerInst.instanceMatrix.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  root.add(leafInst, flowerInst);

  // Small weathered wooden spectator stool near left wall
  const stoolGroup = new THREE.Group();
  stoolGroup.position.set(-4.3, 0, -0.4);
  stoolGroup.rotation.y = 0.35;
  const stoolTopGeo = new THREE.BoxGeometry(0.42, 0.04, 0.85);
  const stoolLegGeo = new THREE.BoxGeometry(0.05, 0.42, 0.05);
  disposables.push(stoolTopGeo, stoolLegGeo);
  const sTop = new THREE.Mesh(stoolTopGeo, salWoodMat);
  sTop.position.y = 0.44;
  sTop.castShadow = true;
  sTop.receiveShadow = true;
  stoolGroup.add(sTop);
  for (const sx of [-0.15, 0.15]) {
    for (const sz of [-0.34, 0.34]) {
      const sl = new THREE.Mesh(stoolLegGeo, salWoodMat);
      sl.position.set(sx, 0.21, sz);
      sl.castShadow = true;
      stoolGroup.add(sl);
    }
  }
  root.add(stoolGroup);

  // ── 6. Textured Multi-Story Kathmandu Valley Neighborhood ──────────────────
  const facadeTex = createKathmanduFacadeTexture(anisotropy);
  disposables.push(facadeTex);

  const hoodColors = [0xc47254, 0xb86649, 0xd4a482, 0xcab9a4, 0xa86c52, 0xd8b896, 0xb49680];
  const hoodBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const hoodCapGeo = new THREE.BoxGeometry(1.06, 0.08, 1.06);
  disposables.push(hoodBoxGeo, hoodCapGeo);

  const facadeMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const hoodRoofMat = new THREE.MeshStandardMaterial({
    color: 0x82746a,
    roughness: 0.92,
    metalness: 0.02,
  });
  disposables.push(facadeMat, hoodRoofMat);

  const bldgCount = 128;
  const bldgInst = new THREE.InstancedMesh(hoodBoxGeo, facadeMat, bldgCount);
  const capInst = new THREE.InstancedMesh(hoodCapGeo, hoodRoofMat, bldgCount);
  const bDummy = new THREE.Object3D();
  const cDummy = new THREE.Object3D();
  const bColor = new THREE.Color();

  for (let i = 0; i < bldgCount; i++) {
    // Full 360° neighborhood ring so switching sides always looks out over Kathmandu Valley
    const angle = (i / bldgCount) * Math.PI * 2;
    const ring = 14.5 + (i % 5) * 9.5 + ((i * 17) % 8);
    const bx = Math.sin(angle) * ring * 1.25;
    const bz = -Math.cos(angle) * ring;
    const bw = 4.0 + ((i * 13) % 5) * 1.15;
    const bd = 3.8 + ((i * 23) % 4) * 1.1;
    const bh = 10 + ((i * 31) % 6) * 2.4;
    const topY = -1.8 - (ring - 14.5) * 0.14 + ((i * 11) % 6) * 0.65;
    const rotY = ((i * 19) % 10 - 5) * 0.05;

    bDummy.position.set(bx, topY - bh / 2, bz);
    bDummy.scale.set(bw, bh, bd);
    bDummy.rotation.set(0, rotY, 0);
    bDummy.updateMatrix();
    bldgInst.setMatrixAt(i, bDummy.matrix);
    bColor.setHex(hoodColors[i % hoodColors.length]);
    bldgInst.setColorAt(i, bColor);

    cDummy.position.set(bx, topY + 0.04, bz);
    cDummy.scale.set(bw, 1, bd);
    cDummy.rotation.set(0, rotY, 0);
    cDummy.updateMatrix();
    capInst.setMatrixAt(i, cDummy.matrix);
  }
  bldgInst.instanceMatrix.needsUpdate = true;
  if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
  bldgInst.computeBoundingSphere();
  capInst.instanceMatrix.needsUpdate = true;
  capInst.computeBoundingSphere();
  root.add(bldgInst, capInst);

  // Subtle valley basin floor so nothing looks suspended in void
  const valleyGeo = new THREE.CircleGeometry(210, 36);
  valleyGeo.rotateX(-Math.PI / 2);
  const valleyMat = new THREE.MeshStandardMaterial({
    color: 0x625347,
    roughness: 0.98,
    metalness: 0.0,
  });
  disposables.push(valleyGeo, valleyMat);
  const valleyPlane = new THREE.Mesh(valleyGeo, valleyMat);
  valleyPlane.position.y = -12.0;
  root.add(valleyPlane);

  // ── 7. Multi-Layered Sculpted Valley Ridges & Snow-Capped Himalayan Peaks ──
  const buildMountainRange = (
    radius: number,
    baseHeight: number,
    ridgeAmp: number,
    lowHex: number,
    highHex: number,
    snowHex: number | null,
    seed: number,
    fogFactor: number,
  ) => {
    const segs = 140;
    const rows = 14;
    const geo = new THREE.PlaneGeometry(Math.PI * 2, 1, segs, rows);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cLow = new THREE.Color(lowHex);
    const cHigh = new THREE.Color(highHex);
    const cSnow = snowHex !== null ? new THREE.Color(snowHex) : null;
    const cFog = new THREE.Color('#e0a672');
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      // Map plane X (-pi..pi) into cylindrical ring around the valley
      const u = pos.getX(i); // angle
      const v = pos.getY(i) + 0.5; // 0 (base) -> 1 (ridge crest)

      // Layered FBM-style Himalayan ridgeline height
      const ridgeline =
        baseHeight +
        Math.sin(u * 3.0 + seed) * ridgeAmp * 0.42 +
        Math.sin(u * 7.0 + seed * 1.9) * ridgeAmp * 0.28 +
        Math.cos(u * 13.0 + seed * 0.7) * ridgeAmp * 0.16 +
        Math.sin(u * 23.0 + seed * 2.4) * ridgeAmp * 0.08 +
        Math.abs(Math.sin(u * 5.0 + seed * 1.3)) * ridgeAmp * 0.24;

      // Taper slopes realistically inward from crest toward valley base (real 3D mountain depth!)
      const slopeRelief = (Math.sin(u * 19.0 + v * 6.0 + seed) * 2.8 + Math.cos(u * 11.0 - v * 4.5 + seed) * 2.0) * (1 - v);
      const r = radius + (1 - v) * (radius * 0.22) - slopeRelief;
      const y = THREE.MathUtils.lerp(-14, ridgeline, Math.pow(v, 0.88));

      pos.setXYZ(i, Math.sin(u) * r, y, -Math.cos(u) * r);

      // Elevation shading: forest foothills -> slate rock -> sunlit snow caps -> warm atmospheric haze
      cTmp.copy(cLow).lerp(cHigh, Math.pow(v, 1.35));
      if (cSnow) {
        const snowLine = 0.62 + Math.sin(u * 17.0 + seed) * 0.09 + Math.cos(u * 29.0) * 0.04;
        const snowAmt = THREE.MathUtils.smoothstep(v, snowLine, snowLine + 0.18);
        cTmp.lerp(cSnow, snowAmt * 0.92);
      }
      // Subtle sun-facing highlight bias toward the golden-hour sun (+X, -Z)
      const sunFacing = Math.max(0, Math.sin(u + 0.65));
      cTmp.multiplyScalar(0.86 + sunFacing * 0.22);
      // Aerial perspective blend into golden-hour horizon haze
      cTmp.lerp(cFog, fogFactor * (1 - v * 0.42));

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
      fog: true,
    });
    disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    root.add(mesh);
  };

  // Near verdant Chandragiri / Kirtipur terraced hills
  buildMountainRange(86, 8.0, 9.5, 0x3b493c, 0x62705a, null, 0.8, 0.22);
  // Mid-distance hazy Phulchowki valley ridge
  buildMountainRange(128, 16.5, 13.0, 0x5c5b69, 0x8d7b83, null, 2.3, 0.42);
  // Distant majestic Langtang snow-capped Himalayan peaks catching golden-hour pink light!
  buildMountainRange(176, 31.0, 21.0, 0x6c7388, 0x8f8c9e, 0xffece0, 1.15, 0.28);

  return { root, flags, disposables };
}
