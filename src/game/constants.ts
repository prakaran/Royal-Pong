/**
 * Real-world ITTF-proportioned dimensions in meters (1 Three.js unit = 1m).
 * Coordinates:
 *   X: left (-) to right (+) from the player's perspective
 *   Y: vertical height above the rooftop concrete floor (floor is y = 0)
 *   Z: opponent end (-TABLE_HALF_L) to player end (+TABLE_HALF_L)
 */

export const TABLE_WIDTH = 1.525;
export const TABLE_LENGTH = 2.74;
export const TABLE_HALF_W = TABLE_WIDTH / 2;
export const TABLE_HALF_L = TABLE_LENGTH / 2;
export const TABLE_HEIGHT = 0.76;
export const TABLE_THICKNESS = 0.048;
export const TABLE_TOP_Y = TABLE_HEIGHT;

export const NET_HEIGHT = 0.1525;
export const NET_TOP_Y = TABLE_TOP_Y + NET_HEIGHT;
export const NET_OVERHANG = 0.1525;
export const NET_HALF_W = TABLE_HALF_W + NET_OVERHANG;

// Official 40mm ball is 0.020m radius; 0.0225m keeps true scale while reading
// crisply at behind-the-paddle viewing distances on mid-range mobile screens.
export const BALL_RADIUS = 0.0225;

// Paddle geometry dimensions (meters)
export const PADDLE_BLADE_W = 0.158;
export const PADDLE_BLADE_H = 0.172;
export const PADDLE_THICKNESS = 0.015;
export const PADDLE_COLLISION_RADIUS = 0.135; // generous hitbox for responsive mouse/touch play

// Physics constants
export const GRAVITY = -9.81;
export const AIR_DRAG = 0.12;
export const MAGNUS_COEFF = 0.00285; // authentic aerodynamic curve from topspin/backspin/sidespin
export const SPIN_DECAY = 0.42;
export const TABLE_RESTITUTION = 0.86;
export const TABLE_FRICTION = 0.28;
export const NET_RESTITUTION = 0.28;
export const PLAYER_Z_MIN = 0.72;
export const PLAYER_Z_MAX = 1.85;
export const PLAYER_DEFAULT_Z = 1.44;
export const AI_DEFAULT_Z = -1.44;

// Rooftop enclosure bounds (used to keep props grounded & ball contained visually)
export const ROOF_HALF_W = 5.6;
export const ROOF_HALF_D = 6.2;

export type Difficulty = 'club' | 'district' | 'national';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  shortLabel: string;
  reactionDelay: number; // seconds before AI reacts after player hit
  moveSpeed: number; // m/s lateral tracking speed
  errorChance: number; // probability of unforced miss/out shot
  aimJitter: number; // meters of placement randomness
  smashChance: number; // likelihood of driving high balls hard
  spinStrength: number; // multiplier on AI spin generation
  returnPower: number; // base shot pace factor
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  club: {
    id: 'club',
    label: 'Local Club',
    shortLabel: 'Club',
    reactionDelay: 0.24,
    moveSpeed: 3.1,
    errorChance: 0.16,
    aimJitter: 0.24,
    smashChance: 0.12,
    spinStrength: 0.45,
    returnPower: 0.86,
  },
  district: {
    id: 'district',
    label: 'District Champ',
    shortLabel: 'District',
    reactionDelay: 0.14,
    moveSpeed: 4.5,
    errorChance: 0.075,
    aimJitter: 0.14,
    smashChance: 0.34,
    spinStrength: 0.78,
    returnPower: 0.98,
  },
  national: {
    id: 'national',
    label: 'National Pro',
    shortLabel: 'National',
    reactionDelay: 0.065,
    moveSpeed: 6.2,
    errorChance: 0.028,
    aimJitter: 0.075,
    smashChance: 0.62,
    spinStrength: 1.08,
    returnPower: 1.12,
  },
};

export const CALLOUTS = {
  smash: ['Khatra shot!', 'Dammi!', 'Oho!'],
  rally: ['Oho!', 'Babal!', 'Nice shot!'],
  net: ['Net cord!', 'Oh, net!'],
  letServe: ['Let! Re-serve'],
  serveFault: ['Fault — bounce your side first'],
  playerPoint: ['Ramro!', 'Khatra!', 'Point!'],
  aiPoint: ['Oho, miss!', 'Aiyo!'],
  gamePoint: ['Game Point!'],
  deuce: ['Deuce!'],
  win: ['Jitiyo! Match Won!'],
  lose: ['Ramro khel!'],
  serveAce: ['Ace! Ramro serve!'],
} as const;

export function pickCallout(list: readonly string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

export type ServeStyle = 'auto' | 'topspin' | 'backspin' | 'sidespin' | 'pendulum' | 'flat';
export type ActualServeType = Exclude<ServeStyle, 'auto'>;

export const SERVE_STYLE_OPTIONS: { id: ServeStyle; label: string; shortLabel: string }[] = [
  { id: 'auto', label: 'Swing Auto', shortLabel: 'Auto' },
  { id: 'topspin', label: 'Topspin', shortLabel: 'Top' },
  { id: 'backspin', label: 'Backspin', shortLabel: 'Back' },
  { id: 'sidespin', label: 'Sidespin', shortLabel: 'Side' },
  { id: 'pendulum', label: 'Pendulum', shortLabel: 'Hook' },
  { id: 'flat', label: 'Fast Flat', shortLabel: 'Flat' },
];

export type GamePhase = 'title' | 'serve_wait' | 'playing' | 'point_pause' | 'match_over';

export interface HudSnapshot {
  phase: GamePhase;
  playerScore: number;
  aiScore: number;
  server: 'player' | 'ai';
  playerSide: 1 | -1;
  difficulty: Difficulty;
  serveStyle: ServeStyle;
  cameraZoom: number;
  muted: boolean;
  winner: 'player' | 'ai' | null;
  rallyCount: number;
  longestRally: number;
  playerSmashes: number;
  callout: { text: string; id: number; tone: 'gold' | 'crimson' | 'neutral' } | null;
  serveHint: string;
}
