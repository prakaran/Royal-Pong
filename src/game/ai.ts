import {
  AI_DEFAULT_Z,
  DIFFICULTY_CONFIGS,
  TABLE_HALF_L,
  TABLE_HALF_W,
  TABLE_TOP_Y,
  type ActualServeType,
  type Difficulty,
} from './constants';
import { computeLegalServeVelocity, type BallState, type PaddleState } from './physics';

const AI_SERVE_POOL_CLUB: ActualServeType[] = ['flat', 'flat', 'topspin', 'backspin'];
const AI_SERVE_POOL_DISTRICT: ActualServeType[] = ['topspin', 'backspin', 'sidespin', 'flat'];
const AI_SERVE_POOL_NATIONAL: ActualServeType[] = ['topspin', 'backspin', 'sidespin', 'pendulum', 'flat'];

/**
 * Fair, human-like AI opponent supporting 3 selectable tiers:
 * Local Club, District Champ, National Pro.
 * Executes legal bounce-first serves across varied spin styles and adapts return
 * height to incoming backspin/topspin/sidespin.
 */
export class AiController {
  private difficulty: Difficulty = 'district';
  private reactionTimer = 0;
  private targetX = 0;
  private targetY = TABLE_TOP_Y + 0.26;
  private targetZ = AI_DEFAULT_Z;
  private shouldSwingError = false;
  private errorOffsetX = 0;
  private swingCharge = 0;

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
  }

  public getDifficulty(): Difficulty {
    return this.difficulty;
  }

  /** Called right after the player hits the ball so AI exhibits human reaction delay */
  public onPlayerHit(): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    this.reactionTimer = cfg.reactionDelay * (0.85 + Math.random() * 0.3);
    this.shouldSwingError = Math.random() < cfg.errorChance;
    this.errorOffsetX = this.shouldSwingError
      ? (Math.random() > 0.5 ? 1 : -1) * (0.18 + Math.random() * 0.16)
      : (Math.random() - 0.5) * cfg.aimJitter * 0.32;
  }

  public reset(playerSide: 1 | -1 = 1): void {
    this.reactionTimer = 0;
    this.targetX = 0;
    this.targetY = TABLE_TOP_Y + 0.26;
    this.targetZ = Math.abs(AI_DEFAULT_Z) * -playerSide;
    this.shouldSwingError = false;
    this.swingCharge = 0;
  }

  public update(
    aiPaddle: PaddleState,
    ball: BallState,
    dt: number,
    ballHeadingToAI: boolean,
    playerSide: 1 | -1 = 1,
  ): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const aiSide = -playerSide;
    const aiHomeZ = Math.abs(AI_DEFAULT_Z) * aiSide;

    if (ballHeadingToAI && ball.vz * aiSide > 0.25) {
      if (this.reactionTimer > 0) {
        this.reactionTimer -= dt;
      } else {
        // Predict where ball crosses AI plane accounting for sidespin Magnus curve
        const distZ = (aiHomeZ - ball.z) * aiSide;
        if (distZ > 0) {
          const estT = Math.min(0.9, distZ / Math.max(0.6, Math.abs(ball.vz)));
          let predX = ball.x + ball.vx * estT + 0.5 * (0.00285 * ball.wy * ball.vz) * estT * estT;
          predX = Math.max(-TABLE_HALF_W * 1.18, Math.min(TABLE_HALF_W * 1.18, predX));
          this.targetX = predX + this.errorOffsetX;

          // Match ball height around comfortable strike zone
          const idealY = Math.max(TABLE_TOP_Y + 0.11, Math.min(TABLE_TOP_Y + 0.62, ball.y + 0.02));
          this.targetY = idealY;

          // Step in naturally for short backspin balls
          this.targetZ = ball.z * aiSide > 0.25 && Math.abs(ball.vz) < 2.8
            ? aiHomeZ - aiSide * 0.26
            : ball.y > TABLE_TOP_Y + 0.3 && ball.z * aiSide > 0.35
              ? aiHomeZ - aiSide * 0.2
              : aiHomeZ;
        }
      }

      if (ball.z * aiSide > 0.72 && ball.z * aiSide < Math.abs(AI_DEFAULT_Z) + 0.16 && !this.shouldSwingError) {
        const isHighBall = ball.y > TABLE_TOP_Y + 0.28;
        const doSmash = isHighBall && Math.random() < cfg.smashChance * dt * 8;
        this.swingCharge = (doSmash ? 3.8 : 1.45 * cfg.returnPower) * playerSide;
      } else {
        this.swingCharge *= Math.exp(-8 * dt);
      }
    } else {
      this.targetX *= Math.exp(-2.8 * dt);
      this.targetY = TABLE_TOP_Y + 0.26;
      this.targetZ = aiHomeZ;
      this.swingCharge *= Math.exp(-8 * dt);
    }

    const prevX = aiPaddle.x;
    const prevY = aiPaddle.y;
    const prevZ = aiPaddle.z;

    const maxStep = cfg.moveSpeed * dt;
    const dx = this.targetX - aiPaddle.x;
    const dy = this.targetY - aiPaddle.y;
    const dz = this.targetZ - aiPaddle.z;

    aiPaddle.x += Math.max(-maxStep, Math.min(maxStep, dx * Math.min(1, dt * 11)));
    aiPaddle.y += Math.max(-maxStep, Math.min(maxStep, dy * Math.min(1, dt * 10)));
    aiPaddle.z += dz * Math.min(1, dt * 8);

    const rawVx = (aiPaddle.x - prevX) / Math.max(0.004, dt);
    const rawVy = (aiPaddle.y - prevY) / Math.max(0.004, dt);
    const rawVz = (aiPaddle.z - prevZ) / Math.max(0.004, dt);

    aiPaddle.vx = rawVx * 0.7;
    aiPaddle.vy = Math.max(rawVy * 0.7, 0.75 * cfg.spinStrength);
    aiPaddle.vz = rawVz + this.swingCharge;

    const aimBias = Math.sin(performance.now() * 0.0017) * 0.22 + (Math.random() - 0.5) * cfg.aimJitter;
    aiPaddle.tiltY = Math.max(-0.34, Math.min(0.34, -aiPaddle.x * 0.24 + aimBias)) * playerSide;
    aiPaddle.tiltX = 0.14 * cfg.spinStrength;
  }

  /**
   * Computes a LEGAL bounce-first AI serve across varied spin types
   * (Topspin, Backspin, Sidespin, Pendulum, Flat) that hits AI's own half first,
   * clears the net, and lands on the player's half.
   */
  public getServeParams(
    playerSide: 1 | -1 = 1,
  ): {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    wx: number;
    wy: number;
    wz: number;
    serveType: ActualServeType;
  } {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const aiSide: 1 | -1 = playerSide === 1 ? -1 : 1;
    const pool =
      this.difficulty === 'club'
        ? AI_SERVE_POOL_CLUB
        : this.difficulty === 'national'
          ? AI_SERVE_POOL_NATIONAL
          : AI_SERVE_POOL_DISTRICT;
    const serveType = pool[Math.floor(Math.random() * pool.length)];

    const startX = (Math.random() - 0.5) * 0.62;
    const startZ = (TABLE_HALF_L - 0.02) * aiSide;
    const startY = TABLE_TOP_Y + 0.30;
    const aimX = (Math.random() - 0.5) * TABLE_HALF_W * 1.1;
    const sideSpinSign: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
    const power01 = Math.min(1, 0.25 + cfg.returnPower * 0.45);

    const launch = computeLegalServeVelocity(
      startX,
      startY,
      startZ,
      aiSide,
      serveType,
      aimX,
      sideSpinSign,
      power01,
    );

    return {
      x: startX,
      y: startY,
      z: startZ,
      ...launch,
      serveType,
    };
  }
}
