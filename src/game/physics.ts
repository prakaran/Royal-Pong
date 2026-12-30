import {
  AIR_DRAG,
  BALL_RADIUS,
  GRAVITY,
  MAGNUS_COEFF,
  NET_HALF_W,
  NET_RESTITUTION,
  NET_TOP_Y,
  PADDLE_COLLISION_RADIUS,
  SPIN_DECAY,
  TABLE_FRICTION,
  TABLE_HALF_L,
  TABLE_HALF_W,
  TABLE_RESTITUTION,
  TABLE_TOP_Y,
  type ActualServeType,
  type ServeStyle,
} from './constants';

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /**
   * Angular velocity (spin) in rad/s using the true right-hand rule:
   *   Magnus acceleration: a = MAGNUS_COEFF * (ω × v)
   *     my = wz * vx - wx * vz
   *       -> Moving toward -Z (vz < 0): wx < 0 dips DOWN (topspin), wx > 0 floats UP (backspin).
   *       -> Moving toward +Z (vz > 0): wx > 0 dips DOWN (topspin), wx < 0 floats UP (backspin).
   *     mx = wy * vz
   *       -> Sidespin curves horizontally in mid-air.
   *   Contact surface velocity at bottom (0, -R, 0):
   *     v_surf = v + ω × (0, -R, 0) = (vx + wz * R, vy, vz - wx * R)
   */
  wx: number;
  wy: number;
  wz: number;
}

export interface PaddleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tiltX: number; // forward/back pitch radians (closing blade adds topspin)
  tiltY: number; // side angle radians (opens/closes shot left/right)
  hitCooldown: number;
}

export type PhysicsEvent =
  | { type: 'table_bounce'; side: 'player' | 'ai'; speed: number; x: number; z: number }
  | { type: 'net_clip'; speed: number; x: number; y: number; solidMesh: boolean }
  | { type: 'floor_bounce'; speed: number }
  | {
      type: 'paddle_hit';
      hitter: 'player' | 'ai';
      speed: number;
      isSmash: boolean;
      spinMag: number;
      serveType?: ActualServeType;
      spinLabel?: string;
      x: number;
      y: number;
      z: number;
    };

export function createBallState(): BallState {
  return { x: 0, y: TABLE_TOP_Y + 0.25, z: 1.1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0 };
}

export function createPaddleState(z: number): PaddleState {
  return { x: 0, y: TABLE_TOP_Y + 0.24, z, vx: 0, vy: 0, vz: 0, tiltX: 0, tiltY: 0, hitCooldown: 0 };
}

/**
 * Advances ball kinematics by dt using sub-stepping so fast smashes
 * never tunnel through the tabletop, net cord, or paddle plane.
 *
 * Includes:
 *   1. Gravity + velocity-scaled aerodynamic drag
 *   2. Exact Magnus effect: a = k * (ω × v) (topspin dip, backspin float, sidespin curve)
 *   3. Realistic tabletop bounce with spin-to-velocity friction coupling
 *   4. Net mesh rebound & top-cord let graze
 *   5. Swept paddle-plane hit detection converting flick velocity & tilt to spin
 */
export function stepBallPhysics(
  ball: BallState,
  playerPaddle: PaddleState,
  aiPaddle: PaddleState,
  dt: number,
  events: PhysicsEvent[],
  allowPlayerHit: boolean,
  allowAiHit: boolean,
  playerSide: 1 | -1 = 1,
): void {
  const substeps = Math.max(4, Math.min(10, Math.ceil(dt * 360)));
  const h = dt / substeps;

  for (let s = 0; s < substeps; s++) {
    const prevX = ball.x;
    const prevY = ball.y;
    const prevZ = ball.z;

    if (playerPaddle.hitCooldown > 0) playerPaddle.hitCooldown -= h;
    if (aiPaddle.hitCooldown > 0) aiPaddle.hitCooldown -= h;

    // 1. Forces: gravity + air drag + exact Magnus force (ω × v)
    const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
    const dragFactor = AIR_DRAG * (1 + speed * 0.042);

    const mx = ball.wy * ball.vz - ball.wz * ball.vy;
    const my = ball.wz * ball.vx - ball.wx * ball.vz;
    const mz = ball.wx * ball.vy - ball.wy * ball.vx;

    const ax = -dragFactor * ball.vx + MAGNUS_COEFF * mx;
    const ay = GRAVITY - dragFactor * ball.vy + MAGNUS_COEFF * my;
    const az = -dragFactor * ball.vz + MAGNUS_COEFF * mz;

    ball.vx += ax * h;
    ball.vy += ay * h;
    ball.vz += az * h;

    // Spin slowly decays in air
    const sDecay = Math.exp(-SPIN_DECAY * h);
    ball.wx *= sDecay;
    ball.wy *= sDecay;
    ball.wz *= sDecay;

    ball.x += ball.vx * h;
    ball.y += ball.vy * h;
    ball.z += ball.vz * h;

    // 2. Tabletop bounce collision (with physically exact spin-grip friction coupling)
    const overTableX = Math.abs(ball.x) <= TABLE_HALF_W + BALL_RADIUS * 0.55;
    const overTableZ = Math.abs(ball.z) <= TABLE_HALF_L + BALL_RADIUS * 0.55;
    const tablePlaneY = TABLE_TOP_Y + BALL_RADIUS;

    if (overTableX && overTableZ && prevY >= tablePlaneY - 0.015 && ball.y < tablePlaneY && ball.vy < 0) {
      ball.y = tablePlaneY;
      const impactVy = Math.abs(ball.vy);
      ball.vy = impactVy * TABLE_RESTITUTION;

      // Exact bottom contact velocity: v_surf = v + ω × (0, -R, 0)
      const relVx = ball.vx + ball.wz * BALL_RADIUS;
      const relVz = ball.vz - ball.wx * BALL_RADIUS;
      // Friction opposes slip: topspin kicks forward faster, backspin checks/slows!
      const dvx = -relVx * TABLE_FRICTION;
      const dvz = -relVz * TABLE_FRICTION;
      ball.vx += dvx;
      ball.vz += dvz;

      // Back-couple tabletop friction into spin (ball bites matte painted wood)
      ball.wx = (ball.wx + (relVz / BALL_RADIUS) * 0.24) * 0.86;
      ball.wz = (ball.wz - (relVx / BALL_RADIUS) * 0.24) * 0.86;
      ball.wy *= 0.9;

      if (impactVy > 0.35) {
        events.push({
          type: 'table_bounce',
          side: ball.z * playerSide > 0 ? 'player' : 'ai',
          speed: impactVy,
          x: ball.x,
          z: ball.z,
        });
      }
    }

    // 3. Rooftop concrete floor bounce (when ball leaves the table area)
    const floorPlaneY = BALL_RADIUS;
    if (ball.y < floorPlaneY && ball.vy < 0) {
      ball.y = floorPlaneY;
      const impact = Math.abs(ball.vy);
      ball.vy = impact * 0.62;
      ball.vx *= 0.78;
      ball.vz *= 0.78;
      if (impact > 0.45) {
        events.push({ type: 'floor_bounce', speed: impact });
      }
    }

    // 4. Net plane collision (z = 0, y between table top and net top)
    const crossedNet = (prevZ > 0 && ball.z <= 0) || (prevZ < 0 && ball.z >= 0);
    if (crossedNet && Math.abs(ball.x) <= NET_HALF_W + BALL_RADIUS) {
      const t = Math.abs(prevZ) / Math.max(0.0001, Math.abs(prevZ - ball.z));
      const crossY = prevY + (ball.y - prevY) * t;
      if (crossY >= TABLE_TOP_Y - 0.01 && crossY <= NET_TOP_Y + BALL_RADIUS * 0.7) {
        const netSpeed = Math.hypot(ball.vx, ball.vy, ball.vz);
        const sideSign = prevZ >= 0 ? 1 : -1;
        // Cord graze right near the top white tape: ball clips cleanly over with reduced pace
        if (crossY >= NET_TOP_Y - BALL_RADIUS * 0.85) {
          ball.vy = Math.max(ball.vy * 0.45, 0.95);
          const minCarryVz = 0.95;
          const nextVz = ball.vz * 0.62;
          ball.vz = Math.abs(nextVz) < minCarryVz ? -sideSign * minCarryVz : nextVz;
          ball.vx *= 0.78;
          ball.y = NET_TOP_Y + BALL_RADIUS * 0.78;
          ball.z = -sideSign * (BALL_RADIUS + 0.01);
          events.push({ type: 'net_clip', speed: netSpeed, x: ball.x, y: crossY, solidMesh: false });
        } else {
          // Solid fabric mesh rebound cleanly back toward hitter (never sticks at z = 0)
          ball.z = sideSign * (BALL_RADIUS + 0.014);
          const reboundSpeed = Math.max(0.45, Math.abs(ball.vz) * NET_RESTITUTION);
          ball.vz = sideSign * reboundSpeed;
          ball.vx *= 0.52;
          ball.vy = Math.max(0.28, Math.min(1.1, ball.vy * 0.35 + 0.18));
          ball.wx *= 0.35;
          ball.wy *= 0.35;
          events.push({ type: 'net_clip', speed: netSpeed, x: ball.x, y: crossY, solidMesh: true });
        }
      }
    }

    // 5. Player paddle swept collision
    if (allowPlayerHit && playerPaddle.hitCooldown <= 0 && ball.vz * playerSide >= -0.25) {
      const hit = checkPaddleHit(ball, prevX, prevY, prevZ, playerPaddle, true, -playerSide);
      if (hit) {
        events.push(hit);
      }
    }

    // 6. AI paddle swept collision
    if (allowAiHit && aiPaddle.hitCooldown <= 0 && ball.vz * -playerSide >= -0.25) {
      const hit = checkPaddleHit(ball, prevX, prevY, prevZ, aiPaddle, false, playerSide);
      if (hit) {
        events.push(hit);
      }
    }
  }
}

/**
 * Checks proximity & plane crossing between the ball and a paddle, then converts
 * paddle flick velocity + blade tilt into realistic launch velocity and spin.
 */
function checkPaddleHit(
  ball: BallState,
  prevX: number,
  prevY: number,
  prevZ: number,
  paddle: PaddleState,
  isPlayer: boolean,
  dirZ: number, // -1 when hitting toward -Z, +1 when hitting toward +Z
): PhysicsEvent | null {
  const dzPrev = (prevZ - paddle.z) * -dirZ;
  const dzCurr = (ball.z - paddle.z) * -dirZ;

  const depthWindow = 0.092;
  const crossedPlane = dzPrev >= -depthWindow && dzCurr <= depthWindow;
  if (!crossedPlane) return null;

  const dx = ball.x - paddle.x;
  const dy = ball.y - paddle.y;
  const radius = isPlayer ? PADDLE_COLLISION_RADIUS : PADDLE_COLLISION_RADIUS * 1.05;
  if (dx * dx + dy * dy > radius * radius) return null;

  const flickX = Math.max(-5.5, Math.min(5.5, paddle.vx));
  const flickY = Math.max(-4.0, Math.min(4.8, paddle.vy));
  const forwardSwing = Math.max(0, Math.min(5.5, paddle.vz * dirZ));
  const lateralSpeed = Math.abs(flickX);
  const upwardBrush = Math.max(0, flickY);

  const power = Math.min(1.0, forwardSwing * 0.22 + upwardBrush * 0.14 + lateralSpeed * 0.11);
  const isSmash = isPlayer
    ? ball.y > TABLE_TOP_Y + 0.24 && (forwardSwing > 2.2 || power > 0.62)
    : ball.y > TABLE_TOP_Y + 0.28 && forwardSwing > 2.0;

  const tiltAimX = paddle.tiltY * (dirZ < 0 ? 1.15 : -1.15);
  const aimX = Math.max(
    -TABLE_HALF_W * 0.94,
    Math.min(TABLE_HALF_W * 0.94, ball.x * 0.32 + flickX * 0.22 + tiltAimX),
  );
  const aimZ = dirZ * (0.48 + power * 0.68);

  const distZ = Math.abs(aimZ - ball.z);
  const flightSpeed = isSmash ? 6.2 + power * 1.65 : 3.9 + power * 1.6;
  const tFlight = Math.max(0.28, Math.min(0.68, distZ / flightSpeed));

  // Real-world spin generation from upward brush (topspin), downward slice (backspin), & side wipe
  const pitchClose = Math.max(0, isPlayer ? -paddle.tiltX : paddle.tiltX);
  const topspinMag = Math.max(0, upwardBrush * 26 + pitchClose * 50 + power * 16);
  const backspinMag = flickY < -0.55 ? Math.min(72, Math.abs(flickY) * 26) : 0;
  const netTopspin = topspinMag - backspinMag;

  // Exact right-hand-rule sign: downward dip (topspin) requires wx * dirZ > 0 => wx = dirZ * netTopspin
  ball.wx = dirZ * netTopspin;
  ball.wy = Math.max(-88, Math.min(88, flickX * 18));
  ball.wz = Math.max(-28, Math.min(28, -flickX * 5 + (Math.random() - 0.5) * 4));

  // Compensate vertical launch slightly for gravity + true Magnus dip/float
  const avgMagnusY = MAGNUS_COEFF * (-ball.wx * (dirZ * flightSpeed));
  const effG = GRAVITY + avgMagnusY * 0.55;
  const targetY = TABLE_TOP_Y + BALL_RADIUS;

  // Compensate aimX slightly for horizontal Magnus sidespin curve so shot stays fair & readable
  const avgMagnusX = MAGNUS_COEFF * (ball.wy * (dirZ * flightSpeed));
  const curveOffset = 0.5 * avgMagnusX * tFlight * tFlight;

  let vx = (aimX - ball.x - curveOffset * 0.45) / tFlight;
  let vz = dirZ * (distZ / tFlight);
  let vy = (targetY - ball.y - 0.5 * effG * tFlight * tFlight) / tFlight;

  // Ensure trajectory clears the net cleanly (unless slammed hard from low)
  if (Math.abs(ball.z) > 0.1) {
    const tToNet = Math.abs(ball.z / Math.max(0.2, Math.abs(vz)));
    const yAtNet = ball.y + vy * tToNet + 0.5 * effG * tToNet * tToNet;
    const minNetClear = NET_TOP_Y + BALL_RADIUS * 1.45;
    if (yAtNet < minNetClear && !isSmash) {
      vy += (minNetClear - yAtNet) / Math.max(0.12, tToNet);
    } else if (yAtNet < NET_TOP_Y + BALL_RADIUS * 0.9 && isSmash) {
      vy += (NET_TOP_Y + BALL_RADIUS * 1.05 - yAtNet) / Math.max(0.1, tToNet);
    }
  }

  vy = Math.max(-1.6, Math.min(isSmash ? 4.2 : 5.4, vy));
  vx = Math.max(-4.5, Math.min(4.5, vx));

  ball.vx = vx;
  ball.vy = vy;
  ball.vz = vz;
  ball.z = paddle.z + dirZ * (depthWindow * 0.65);

  paddle.hitCooldown = 0.22;

  // Label notable spin shots for tactile player feedback
  let spinLabel: string | undefined;
  if (!isSmash && isPlayer) {
    if (Math.abs(ball.wy) > 48) spinLabel = 'Sidespin!';
    else if (netTopspin < -26) spinLabel = 'Backspin!';
    else if (netTopspin > 52) spinLabel = 'Topspin!';
  }

  return {
    type: 'paddle_hit',
    hitter: isPlayer ? 'player' : 'ai',
    speed: Math.hypot(vx, vy, vz),
    isSmash,
    spinMag: Math.hypot(ball.wx, ball.wy),
    spinLabel,
    x: ball.x,
    y: ball.y,
    z: ball.z,
  };
}

/**
 * Computes exact initial launch velocity & spin for a LEGAL bounce-first table tennis serve:
 *   1. Bounces squarely on the server's OWN half first (z1 on serverSide).
 *   2. Rebounds cleanly over the net cord.
 *   3. Lands inside the opponent's half with authentic Topspin kick, Backspin check,
 *      Sidespin air curve, Pendulum hook, or Fast Flat pace.
 *
 * Uses a fast internal micro-simulation refinement loop using the exact same drag,
 * Magnus, and spin-bounce equations as stepBallPhysics so every serve is physically true.
 */
export function computeLegalServeVelocity(
  x0: number,
  y0: number,
  z0: number,
  serverSide: 1 | -1,
  serveType: ActualServeType,
  aimX: number,
  sideSpinSign: 1 | -1 = 1,
  power01 = 0.5,
): { vx: number; vy: number; vz: number; wx: number; wy: number; wz: number } {
  const dirZ = -serverSide;
  const p = clamp(power01, 0, 1);

  // Per-serve physical characteristics (own-side bounce zone, apex height after bounce, spin vector)
  let ownBounceDist = 0.72;
  let yApex = 1.035;
  let targetNetSpin = 18; // +topspin, -backspin
  let wy = 0;
  let wz = 0;

  switch (serveType) {
    case 'topspin':
      ownBounceDist = 0.72 - p * 0.14; // lower b1 = farther from baseline = faster/deeper!
      yApex = 1.035;
      targetNetSpin = 54 + p * 28;
      wy = sideSpinSign * (12 + p * 12);
      break;
    case 'backspin':
      ownBounceDist = 0.86 - p * 0.10; // shorter bounce = checks softly over net
      yApex = 1.075;
      targetNetSpin = -(58 + p * 28);
      wy = sideSpinSign * 14;
      break;
    case 'sidespin':
      ownBounceDist = 0.76 - p * 0.10;
      yApex = 1.06;
      targetNetSpin = 14;
      wy = sideSpinSign * (68 + p * 22);
      wz = -sideSpinSign * 14;
      break;
    case 'pendulum':
      ownBounceDist = 0.74 - p * 0.10;
      yApex = 1.07;
      targetNetSpin = -42;
      wy = sideSpinSign * (76 + p * 18);
      wz = -sideSpinSign * 18;
      break;
    case 'flat':
    default:
      ownBounceDist = 0.68 - p * 0.12;
      yApex = 1.045;
      targetNetSpin = 6;
      wy = sideSpinSign * 6;
      break;
  }

  const wx = dirZ * targetNetSpin;
  const tablePlaneY = TABLE_TOP_Y + BALL_RADIUS;
  const absG = Math.abs(GRAVITY);
  const diffY = Math.max(0.02, y0 - tablePlaneY);

  let vx = 0;
  let vy = 0;
  let vz = dirZ * 3.6;

  // Iteratively refine ownBounceDist (closer to net = faster forward vz!), yApex, and aim vx
  for (let iter = 0; iter < 10; iter++) {
    const vyAfter = Math.sqrt(2 * absG * Math.max(0.12, yApex - tablePlaneY));
    const vyImpact = vyAfter / TABLE_RESTITUTION;
    vy =
      vyImpact * vyImpact > 2 * absG * diffY
        ? -Math.sqrt(vyImpact * vyImpact - 2 * absG * diffY)
        : 0.25;
    const t1 = Math.max(0.10, (vy + vyImpact) / absG);

    const z1 = serverSide * ownBounceDist;
    const dist1Z = (z1 - z0) * dirZ;
    vz = dirZ * clamp(dist1Z / t1, 2.5, 6.0);
    if (iter === 0) {
      vx = (aimX - x0) / Math.max(0.45, t1 + 0.44);
    }

    const sim = simulateServeArc(x0, y0, z0, vx, vy, vz, wx, wy, wz, serverSide);

    if (!sim.bouncedOwn) {
      // Did not bounce on own side yet -> aim closer to baseline (larger ownBounceDist)
      ownBounceDist = clamp(ownBounceDist + 0.10, 0.36, 1.02);
      continue;
    }

    let adjusted = false;
    if (sim.netY === null) {
      // Double-bounced on own side before reaching net -> need more forward speed (smaller ownBounceDist) & lift
      ownBounceDist = clamp(ownBounceDist - 0.10, 0.36, 1.02);
      yApex = clamp(yApex + 0.025, 1.01, 1.19);
      adjusted = true;
    } else if (sim.netY < NET_TOP_Y + BALL_RADIUS + 0.032) {
      yApex = clamp(yApex + 0.028, 1.01, 1.19);
      adjusted = true;
    }

    if (sim.oppBounceZ !== null) {
      const oppDist = Math.abs(sim.oppBounceZ);
      const desiredMin = serveType === 'backspin' ? 0.32 : serveType === 'topspin' || serveType === 'flat' ? 0.58 : 0.42;
      const desiredMax = serveType === 'backspin' ? 0.78 : 1.18;
      if (oppDist > desiredMax) {
        // Went too deep -> slow forward speed slightly (larger ownBounceDist closer to server)
        ownBounceDist = clamp(ownBounceDist + 0.07, 0.36, 1.02);
        adjusted = true;
      } else if (oppDist < desiredMin) {
        // Landed too short -> increase forward speed (smaller ownBounceDist closer to net)
        ownBounceDist = clamp(ownBounceDist - 0.07, 0.36, 1.02);
        adjusted = true;
      }
      if (sim.oppBounceX !== null) {
        const errX = aimX - sim.oppBounceX;
        vx += errX * 1.15;
        vx = clamp(vx, -3.2, 3.2);
      }
    }

    if (!adjusted && sim.netY !== null && sim.oppBounceZ !== null) {
      break;
    }
  }

  return { vx, vy, vz, wx, wy, wz };
}

function simulateServeArc(
  x0: number,
  y0: number,
  z0: number,
  vx0: number,
  vy0: number,
  vz0: number,
  wx0: number,
  wy0: number,
  wz0: number,
  serverSide: 1 | -1,
): { bouncedOwn: boolean; netY: number | null; oppBounceZ: number | null; oppBounceX: number | null } {
  let x = x0;
  let y = y0;
  let z = z0;
  let vx = vx0;
  let vy = vy0;
  let vz = vz0;
  let wx = wx0;
  let wy = wy0;
  let wz = wz0;

  let bouncedOwn = false;
  let netY: number | null = null;
  let oppBounceZ: number | null = null;
  let oppBounceX: number | null = null;

  const h = 0.005;
  const tablePlaneY = TABLE_TOP_Y + BALL_RADIUS;

  for (let i = 0; i < 200; i++) {
    const prevY = y;
    const prevZ = z;

    const speed = Math.hypot(vx, vy, vz);
    const dragFactor = AIR_DRAG * (1 + speed * 0.042);

    const mx = wy * vz - wz * vy;
    const my = wz * vx - wx * vz;
    const mz = wx * vy - wy * vx;

    vx += (-dragFactor * vx + MAGNUS_COEFF * mx) * h;
    vy += (GRAVITY - dragFactor * vy + MAGNUS_COEFF * my) * h;
    vz += (-dragFactor * vz + MAGNUS_COEFF * mz) * h;

    const sDecay = Math.exp(-SPIN_DECAY * h);
    wx *= sDecay;
    wy *= sDecay;
    wz *= sDecay;

    x += vx * h;
    y += vy * h;
    z += vz * h;

    if (prevY >= tablePlaneY - 0.015 && y < tablePlaneY && vy < 0) {
      y = tablePlaneY;
      vy = Math.abs(vy) * TABLE_RESTITUTION;
      const relVx = vx + wz * BALL_RADIUS;
      const relVz = vz - wx * BALL_RADIUS;
      vx -= relVx * TABLE_FRICTION;
      vz -= relVz * TABLE_FRICTION;
      wx = (wx + (relVz / BALL_RADIUS) * 0.24) * 0.86;
      wz = (wz - (relVx / BALL_RADIUS) * 0.24) * 0.86;
      wy *= 0.9;

      if (z * serverSide > 0) {
        bouncedOwn = true;
      } else {
        oppBounceZ = z;
        oppBounceX = x;
        break;
      }
    }

    if (netY === null && ((prevZ > 0 && z <= 0) || (prevZ < 0 && z >= 0))) {
      const t = Math.abs(prevZ) / Math.max(0.0001, Math.abs(prevZ - z));
      netY = prevY + (y - prevY) * t;
    }

    if (y < TABLE_TOP_Y - 0.15) break;
  }

  return { bouncedOwn, netY, oppBounceZ, oppBounceX };
}

/**
 * Manual bat-to-ball contact check for player serves.
 * Launches a LEGAL bounce-first serve strictly when the player's red bat physically
 * reaches and strikes the waiting ball.
 *
 * When serveStyle is 'auto', naturally classifies the serve from real bat motion:
 *   - Strong sideways swipe -> Sidespin (or Pendulum if also chopping down!)
 *   - Downward chop/slice   -> Backspin
 *   - Fast upward/forward   -> Topspin
 *   - Gentle forward push   -> Fast Flat / Classic
 */
export function tryBatServeContact(
  ball: BallState,
  paddle: PaddleState,
  playerSide: 1 | -1,
  serveStyle: ServeStyle = 'auto',
): PhysicsEvent | null {
  if (paddle.hitCooldown > 0) return null;

  const dx = ball.x - paddle.x;
  const dy = ball.y - paddle.y;
  const dz = ball.z - paddle.z;

  const hitR = PADDLE_COLLISION_RADIUS * 1.04;
  const hitDepth = 0.15;
  if (dx * dx + dy * dy > hitR * hitR || Math.abs(dz) > hitDepth) {
    return null;
  }

  const dirZ = -playerSide;
  const forwardSpeed = Math.max(0, paddle.vz * dirZ);
  const lateralVx = clamp(paddle.vx, -4.2, 4.2);
  const verticalVy = clamp(paddle.vy, -3.6, 3.8);
  const speedFactor = clamp(
    forwardSpeed * 0.22 + Math.abs(lateralVx) * 0.11 + Math.abs(verticalVy) * 0.10,
    0.15,
    1.0,
  );

  // Detect real serve type from actual bat swing vector when in Auto mode
  let actualServe: ActualServeType;
  if (serveStyle === 'auto') {
    const absLat = Math.abs(lateralVx);
    if (absLat > 1.35 && verticalVy < -0.45) {
      actualServe = 'pendulum';
    } else if (absLat > 1.35) {
      actualServe = 'sidespin';
    } else if (verticalVy < -0.55) {
      actualServe = 'backspin';
    } else if (verticalVy > 0.65 || forwardSpeed > 1.9) {
      actualServe = 'topspin';
    } else {
      actualServe = 'flat';
    }
  } else {
    actualServe = serveStyle;
  }

  // Aim across opponent's half based on lateral contact & swipe
  const aimX = clamp(ball.x * 0.2 + lateralVx * 0.24, -TABLE_HALF_W * 0.78, TABLE_HALF_W * 0.78);
  const sideSpinSign: 1 | -1 = Math.abs(lateralVx) > 0.25 ? (lateralVx >= 0 ? 1 : -1) : playerSide;

  const launch = computeLegalServeVelocity(
    ball.x,
    ball.y,
    ball.z,
    playerSide,
    actualServe,
    aimX,
    sideSpinSign,
    speedFactor,
  );

  ball.vx = launch.vx;
  ball.vy = launch.vy;
  ball.vz = launch.vz;
  ball.wx = launch.wx;
  ball.wy = launch.wy;
  ball.wz = launch.wz;

  paddle.hitCooldown = 0.32;

  return {
    type: 'paddle_hit',
    hitter: 'player',
    speed: Math.hypot(ball.vx, ball.vy, ball.vz),
    isSmash: false,
    spinMag: Math.hypot(ball.wx, ball.wy),
    serveType: actualServe,
    x: ball.x,
    y: ball.y,
    z: ball.z,
  };
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}
