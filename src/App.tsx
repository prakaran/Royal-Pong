/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Music2, Play, RotateCcw, Volume2, VolumeX, ZoomIn, ZoomOut } from 'lucide-react';
import { CrossedBatsMark } from './components/CrossedBatsMark';
import { SoundEngine } from './game/audio';
import {
  DIFFICULTY_CONFIGS,
  SERVE_STYLE_OPTIONS,
  type Difficulty,
  type HudSnapshot,
  type ServeStyle,
} from './game/constants';
import { TableTennisEngine } from './game/engine';

type AppScreen = 'loading' | 'menu' | 'versus' | 'game';

const KIRTIPUR_BACKDROP_SRC = '/src/assets/images/kirtipur_backdrop_1798652425665.jpg';

const INITIAL_HUD: HudSnapshot = {
  phase: 'serve_wait',
  playerScore: 0,
  aiScore: 0,
  server: 'player',
  playerSide: 1,
  difficulty: 'district',
  serveStyle: 'auto',
  cameraZoom: 0,
  muted: false,
  winner: null,
  rallyCount: 0,
  longestRally: 0,
  playerSmashes: 0,
  callout: null,
  serveHint: '',
};

const TIERS: Difficulty[] = ['club', 'district', 'national'];

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('loading');
  const [difficulty, setDifficulty] = useState<Difficulty>('district');
  const [muted, setMuted] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TableTennisEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const vsTimerRef = useRef<number | null>(null);

  // Lazily create a single shared SoundEngine for menu music, VS sting, and match foley
  const ensureSound = (): SoundEngine => {
    if (!soundRef.current) {
      soundRef.current = new SoundEngine();
    }
    return soundRef.current;
  };

  // Opening loading animation (~1.9s on initial load / hard refresh) -> Menu
  useEffect(() => {
    const t = window.setTimeout(() => {
      setScreen('menu');
    }, 1900);
    return () => window.clearTimeout(t);
  }, []);

  // Attempt to unlock & play cool rooftop background music on menu entry and first gesture
  useEffect(() => {
    const snd = ensureSound();
    if (screen === 'menu' || screen === 'versus') {
      snd.setMusicMode('menu');
    } else if (screen === 'game') {
      snd.setMusicMode('match');
    }

    const handleFirstGesture = () => {
      const s = ensureSound();
      s.unlock();
      if (screen === 'menu' || screen === 'versus') {
        s.setMusicMode('menu');
      } else if (screen === 'game') {
        s.setMusicMode('match');
      }
    };

    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [screen]);

  // Mount the live 3D WebGL playground strictly when entering the 'game' screen
  useEffect(() => {
    if (screen !== 'game') return;
    const el = mountRef.current;
    if (!el) return;

    const snd = ensureSound();
    snd.unlock();
    snd.setMusicMode('match');

    const engine = new TableTennisEngine(
      el,
      (snapshot) => {
        setHud(snapshot);
      },
      snd,
    );
    engine.setDifficulty(difficulty);
    engine.startMatch();
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally only mount/unmount when transitioning into or out of 'game'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  // Clean up timers & shared audio on unmount
  useEffect(() => {
    return () => {
      if (vsTimerRef.current !== null) {
        window.clearTimeout(vsTimerRef.current);
      }
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, []);

  const handleStartFromMenu = () => {
    const snd = ensureSound();
    snd.unlock();
    snd.setMusicMode('menu');
    snd.playVersusSting();
    setScreen('versus');

    if (vsTimerRef.current !== null) {
      window.clearTimeout(vsTimerRef.current);
    }
    vsTimerRef.current = window.setTimeout(() => {
      setScreen('game');
    }, 2200);
  };

  const handleBackToMenu = () => {
    if (vsTimerRef.current !== null) {
      window.clearTimeout(vsTimerRef.current);
      vsTimerRef.current = null;
    }
    setScreen('menu');
  };

  const handleRematch = () => {
    ensureSound().unlock();
    engineRef.current?.startMatch();
  };

  const handleDifficulty = (diff: Difficulty) => {
    ensureSound().unlock();
    setDifficulty(diff);
    engineRef.current?.setDifficulty(diff);
  };

  const handleServeStyle = (style: ServeStyle) => {
    ensureSound().unlock();
    engineRef.current?.setServeStyle(style);
  };

  const handleMute = () => {
    const snd = ensureSound();
    snd.unlock();
    const nextMuted = snd.toggleMute();
    setMuted(nextMuted);
    if (engineRef.current) {
      setHud((prev) => ({ ...prev, muted: nextMuted }));
    }
  };

  const handleSwitchSide = () => {
    ensureSound().unlock();
    engineRef.current?.switchSides();
  };

  const handleZoomIn = () => {
    ensureSound().unlock();
    engineRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    ensureSound().unlock();
    engineRef.current?.zoomOut();
  };

  const activeTierCfg = DIFFICULTY_CONFIGS[difficulty];

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#16110e] text-[#faf3e8] select-none touch-none">
      {/* Shared Blurred Kirtipur Backdrop for Menu & Versus screens (real photo blur, never backdrop-filter over WebGL) */}
      {(screen === 'menu' || screen === 'versus') && (
        <div className="fixed inset-0 z-0 overflow-hidden bg-gradient-to-b from-[#2f1d13] via-[#1c130e] to-[#120d0a]">
          {!backdropFailed && (
            <img
              src={KIRTIPUR_BACKDROP_SRC}
              alt="Golden-hour rooftop table tennis court overlooking Kirtipur and Kathmandu Valley"
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className={`h-full w-full scale-110 object-cover transition-transform duration-1000 ${
                screen === 'versus' ? 'blur-lg brightness-50' : 'blur-md brightness-75'
              }`}
            />
          )}
          {/* Warm measured scrim for high legibility over golden sunset highlights */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#140d09]/70 via-[#1a110b]/38 to-[#120c08]/82" />
        </div>
      )}

      {/* 1. OPENING LOADING ANIMATION (shown on first load / hard refresh) */}
      {screen === 'loading' && (
        <div className="animate-screen-in fixed inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-[#221610] via-[#17110d] to-[#110c09] px-6">
          {/* Animated bouncing orange ball between minimalist blade marks */}
          <div className="relative mb-6 flex h-16 w-28 items-end justify-center">
            <span className="h-8 w-2.5 -rotate-12 rounded-full bg-[#b91c1c] shadow-md" aria-hidden="true" />
            <div className="animate-ball-load mx-auto mb-2 h-5 w-5 rounded-full bg-gradient-to-br from-[#ffd080] via-[#f07e24] to-[#b84a0d] shadow-[0_6px_16px_rgba(240,126,36,0.45)]" />
            <span className="h-8 w-2.5 rotate-12 rounded-full bg-[#332d2b] shadow-md" aria-hidden="true" />
          </div>

          <h1 className="font-display text-5xl font-bold tracking-tight text-[#fff5e6] sm:text-6xl">
            Royal Pong
          </h1>

          {/* Crisp golden loading progress sweep */}
          <div className="mt-5 h-1 w-48 overflow-hidden rounded-full bg-[#f4d7b2]/15">
            <div className="animate-load-sweep h-full w-full rounded-full bg-gradient-to-r from-[#d97724] via-[#ffcb6b] to-[#e87924]" />
          </div>
        </div>
      )}

      {/* 2. TITLE MENU SCREEN (blurred Kirtipur + crossed bats center + Play button below + cool music) */}
      {screen === 'menu' && (
        <div className="animate-screen-in fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-[max(24px,env(safe-area-inset-top))]">
          {/* Minimal top bar: subtle music/mute toggle */}
          <div className="flex w-full items-center justify-end">
            <button
              type="button"
              onClick={handleMute}
              aria-label={muted ? 'Unmute music and sound' : 'Mute music and sound'}
              className="flex h-10 items-center gap-2 rounded-lg bg-[#19130f]/75 px-3 text-xs font-semibold text-[#f2e4d0] ring-1 ring-[#f4d7b2]/20 transition-colors hover:bg-[#2a2019] focus-visible:outline-2 focus-visible:outline-[#f6a542]"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Music2 className="h-4 w-4 text-[#f6b25e]" />}
              <span className="whitespace-nowrap">{muted ? 'Sound Off' : 'Sound On'}</span>
            </button>
          </div>

          {/* Centerpiece: Royal Pong wordmark + realistic crossed bats emblem */}
          <div className="flex flex-col items-center text-center">
            <h1
              className="font-display text-6xl font-bold tracking-tight text-[#fff7eb] drop-shadow-[0_6px_22px_rgba(12,6,2,0.75)] sm:text-7xl"
              style={{ textWrap: 'balance' }}
            >
              Royal Pong
            </h1>
            <p className="mt-1 text-sm font-medium text-[#f5dec2] drop-shadow-[0_2px_10px_rgba(12,6,2,0.8)]">
              Kathmandu Valley · Rooftop Table Tennis
            </p>

            <div className="animate-bats-float mt-2 w-[230px] sm:w-[290px]">
              <CrossedBatsMark className="h-auto w-full" />
            </div>
          </div>

          {/* Bottom actions: Opponent tier selector + primary Play button */}
          <div className="mb-5 flex w-full max-w-[296px] flex-col items-center gap-3.5 sm:mb-9">
            <div
              role="group"
              aria-label="Select opponent"
              className="flex w-full items-center justify-between gap-1 rounded-xl bg-[#19130f]/86 p-1 shadow-md ring-1 ring-[#f4d7b2]/18"
            >
              {TIERS.map((tier) => {
                const active = difficulty === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => handleDifficulty(tier)}
                    className={`flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#f6a542] ${
                      active
                        ? 'bg-gradient-to-b from-[#d1342e] to-[#a81d1d] text-[#fff8f0] shadow-[inset_0_1px_0_rgba(255,224,210,0.28)]'
                        : 'text-[#d8c6b2] hover:bg-[#281e18]/70 hover:text-[#fff8f0]'
                    }`}
                  >
                    {DIFFICULTY_CONFIGS[tier].shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleStartFromMenu}
              className="group relative flex h-14 w-full items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-gradient-to-b from-[#ffca70] via-[#ee8c2b] to-[#c96016] px-8 text-[#1d1006] shadow-[inset_0_1px_0_rgba(255,246,220,0.78),inset_0_-1px_0_rgba(98,35,4,0.4),0_12px_28px_-6px_rgba(220,114,24,0.52),0_4px_12px_rgba(12,6,2,0.55)] ring-1 ring-[#ffe6be]/55 transition-[transform,filter,box-shadow] duration-150 ease-out hover:brightness-105 hover:shadow-[inset_0_1px_0_rgba(255,248,228,0.9),inset_0_-1px_0_rgba(98,35,4,0.35),0_14px_34px_-4px_rgba(232,126,32,0.62),0_6px_16px_rgba(12,6,2,0.55)] active:translate-y-px active:scale-[0.985] active:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffe3b8]"
            >
              {/* Subtle warm sheen sweep (compositor-only transform) */}
              <span
                aria-hidden="true"
                className="animate-play-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/32 to-transparent"
              />
              {/* Delicate top specular edge */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-px h-px bg-gradient-to-r from-transparent via-[#fff6dc]/80 to-transparent"
              />
              <Play
                className="relative h-5 w-5 fill-[#1d1006] stroke-[#1d1006] transition-transform duration-150 ease-out group-hover:translate-x-0.5"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span className="relative font-display text-[1.7rem] font-bold leading-none tracking-[0.16em]">
                PLAY
              </span>
            </button>
          </div>
        </div>
      )}

      {/* 3. VERSUS INTRO SCREEN (triggered when clicking Play -> live 3D playground) */}
      {screen === 'versus' && (
        <div className="animate-screen-in fixed inset-0 z-30 flex flex-col items-center justify-center px-6">
          <div className="flex w-full max-w-2xl flex-col items-center justify-center gap-6 sm:flex-row sm:gap-10">
            {/* Player side */}
            <div className="animate-vs-left flex w-48 flex-col items-center text-center sm:w-56">
              <div className="mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#d9382e] to-[#7a1114] shadow-[0_8px_24px_rgba(185,28,28,0.45)] ring-2 ring-[#f3d6a7]/65">
                <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#ffcf78] to-[#e06a14] shadow-inner" aria-hidden="true" />
              </div>
              <span className="font-display text-4xl font-bold tracking-wide text-[#fff7eb] sm:text-5xl">
                YOU
              </span>
              <span className="mt-1 text-xs font-medium text-[#e9d2b7]">
                Challenger · South End
              </span>
            </div>

            {/* Center VS crest */}
            <div className="animate-vs-crest flex flex-col items-center">
              <span className="font-display text-6xl font-bold italic tracking-tight text-[#ffcb6b] drop-shadow-[0_6px_24px_rgba(255,180,60,0.45)] sm:text-7xl">
                VS
              </span>
            </div>

            {/* Opponent side */}
            <div className="animate-vs-right flex w-48 flex-col items-center text-center sm:w-56">
              <div className="mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#3f3a38] to-[#171312] shadow-[0_8px_24px_rgba(0,0,0,0.65)] ring-2 ring-[#f3d6a7]/55">
                <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#ffd991] to-[#c75e12] opacity-80 shadow-inner" aria-hidden="true" />
              </div>
              <span className="font-display text-4xl font-bold tracking-wide text-[#fff7eb] sm:text-5xl">
                {activeTierCfg.shortLabel.toUpperCase()}
              </span>
              <span className="mt-1 text-xs font-medium text-[#e9d2b7]">
                {activeTierCfg.label} · North End
              </span>
            </div>
          </div>

          <div className="mt-10 h-0.5 w-40 overflow-hidden rounded-full bg-[#f4d7b2]/15">
            <div className="animate-load-sweep h-full w-full rounded-full bg-[#ffcb6b]" />
          </div>
        </div>
      )}

      {/* 4. REAL LIVE 3D PLAYGROUND */}
      {screen === 'game' && (
        <>
          <div
            ref={mountRef}
            className="absolute inset-0 h-full w-full cursor-none touch-none"
            aria-label="Royal Pong 3D table tennis court"
          />

          {/* Systematic Floating Top HUD (matching heights, shared surface language, zero backdrop-filter over WebGL) */}
          <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pt-[max(12px,env(safe-area-inset-top))] sm:px-6">
            {/* Desktop/Tablet left brand wordmark (hidden on mobile per user request) */}
            <button
              type="button"
              onClick={handleBackToMenu}
              title="Back to Menu"
              className="pointer-events-auto hidden h-10 items-center rounded-xl bg-[#19130f]/86 px-3.5 shadow-md ring-1 ring-[#f4d7b2]/16 transition-colors hover:bg-[#2a2019] focus-visible:outline-2 focus-visible:outline-[#f6a542] sm:flex"
            >
              <span className="font-display text-xl font-bold tracking-wide text-[#f6e8d5] whitespace-nowrap">
                Royal Pong
              </span>
            </button>

            {/* Broadcast Scoreboard Module (exact h-10 aligned with tool rail) */}
            <div
              className="pointer-events-auto flex h-10 items-center gap-3 rounded-xl bg-[#19130f]/88 px-3.5 shadow-md ring-1 ring-[#f4d7b2]/18 sm:gap-4 sm:px-5"
              aria-label={`Score: You ${hud.playerScore}, Opponent ${hud.aiScore}`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`border-b-2 pb-0.5 text-[11px] font-bold tracking-wider transition-colors sm:text-xs ${
                    hud.server === 'player'
                      ? 'border-[#f6a542] text-[#ffcf78]'
                      : 'border-transparent text-[#bda994]'
                  }`}
                >
                  YOU
                </span>
                <span className="font-display min-w-[1.2ch] text-center text-2xl font-bold leading-none tabular-nums text-[#fff8ee] sm:text-3xl">
                  {hud.playerScore}
                </span>
              </div>

              <span className="h-4 w-px bg-[#f4d7b2]/20" aria-hidden="true" />

              <div className="flex items-center gap-2">
                <span className="font-display min-w-[1.2ch] text-center text-2xl font-bold leading-none tabular-nums text-[#fff8ee] sm:text-3xl">
                  {hud.aiScore}
                </span>
                <span
                  className={`border-b-2 pb-0.5 text-[11px] font-bold tracking-wider transition-colors sm:text-xs ${
                    hud.server === 'ai'
                      ? 'border-[#f6a542] text-[#ffcf78]'
                      : 'border-transparent text-[#bda994]'
                  }`}
                >
                  OPP
                </span>
              </div>
            </div>

            {/* Unified Right Tool Rail (Switch Sides | Sound | Restart) */}
            <div
              className="pointer-events-auto flex h-10 items-center overflow-hidden rounded-xl bg-[#19130f]/86 shadow-md ring-1 ring-[#f4d7b2]/16"
              role="group"
              aria-label="Match controls"
            >
              <button
                type="button"
                onClick={handleSwitchSide}
                aria-label="Switch side of table"
                title={hud.playerSide === 1 ? 'Switch to North end' : 'Switch to South end'}
                className="flex h-10 w-10 items-center justify-center text-[#f2e4d0] transition-colors hover:bg-[#2a2019] active:bg-[#362920] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#f6a542]"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
              <span className="h-5 w-px bg-[#f4d7b2]/14" aria-hidden="true" />
              <button
                type="button"
                onClick={handleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                title={muted ? 'Unmute sound' : 'Mute sound'}
                className="flex h-10 w-10 items-center justify-center text-[#f2e4d0] transition-colors hover:bg-[#2a2019] active:bg-[#362920] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#f6a542]"
              >
                {muted ? <VolumeX className="h-4 w-4 text-[#d6b29a]" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <span className="h-5 w-px bg-[#f4d7b2]/14" aria-hidden="true" />
              <button
                type="button"
                onClick={handleRematch}
                aria-label="Restart match"
                title="Restart match"
                className="flex h-10 w-10 items-center justify-center text-[#f2e4d0] transition-colors hover:bg-[#2a2019] active:bg-[#362920] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#f6a542]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Compact Upper-Right Zoom Rail (aligned directly beneath Match Controls in open sky — out of thumb play zone!) */}
          {hud.phase !== 'match_over' && (
            <div
              className="pointer-events-auto fixed right-3 top-[calc(max(12px,env(safe-area-inset-top))+48px)] z-20 flex h-9 items-center overflow-hidden rounded-xl bg-[#19130f]/82 shadow-sm ring-1 ring-[#f4d7b2]/14 sm:right-6"
              role="group"
              aria-label="Board zoom"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={hud.cameraZoom <= 0.01}
                aria-label="Zoom out from board"
                title="Zoom out"
                className="flex h-9 w-10 items-center justify-center text-[#f2e4d0] transition-colors hover:bg-[#2a2019] active:bg-[#362920] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#f6a542]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="h-4 w-px bg-[#f4d7b2]/14" aria-hidden="true" />
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={hud.cameraZoom >= 0.99}
                aria-label="Zoom in closer to board"
                title="Zoom in"
                className="flex h-9 w-10 items-center justify-center text-[#f2e4d0] transition-colors hover:bg-[#2a2019] active:bg-[#362920] disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#f6a542]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Brief Floating Nepali / Spin Callout */}
          {hud.callout && hud.phase !== 'match_over' && (
            <div
              key={hud.callout.id}
              className="animate-callout pointer-events-none fixed left-1/2 top-[24%] z-20 whitespace-nowrap text-center"
            >
              <span
                className={`font-display text-3xl font-bold tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.65)] sm:text-4xl ${
                  hud.callout.tone === 'gold'
                    ? 'text-[#ffcb6b]'
                    : hud.callout.tone === 'crimson'
                      ? 'text-[#ff6b6b]'
                      : 'text-[#f8efe3]'
                }`}
              >
                {hud.callout.text}
              </span>
            </div>
          )}

          {/* Subtle Bottom Serve Style & Desktop Difficulty Dock during active match */}
          {hud.phase !== 'match_over' && (
            <div className="pointer-events-none fixed inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-2 px-4">
              {hud.serveHint && (
                <span className="text-center text-xs font-medium tracking-wide text-[#fff2de] drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]">
                  {hud.serveHint}
                </span>
              )}
              {hud.phase === 'serve_wait' && hud.server === 'player' && (
                <div
                  role="group"
                  aria-label="Serve spin style"
                  className="pointer-events-auto flex items-center gap-1 rounded-lg bg-[#19130f]/86 p-1 ring-1 ring-[#f4d7b2]/18"
                >
                  {SERVE_STYLE_OPTIONS.map((opt) => {
                    const active = hud.serveStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleServeStyle(opt.id)}
                        title={opt.label}
                        className={`whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#f6a542] ${
                          active
                            ? 'bg-[#e87924] text-[#1a1108]'
                            : 'text-[#d8c6b2] hover:text-[#fff8f0]'
                        }`}
                      >
                        <span className="hidden sm:inline">{opt.label}</span>
                        <span className="sm:hidden">{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Difficulty toggle bar hidden on mobile during active match (still selectable on Menu) */}
              <div
                role="group"
                aria-label="Opponent difficulty"
                className="pointer-events-auto hidden items-center gap-1 rounded-lg bg-[#19130f]/82 p-1 ring-1 ring-[#f4d7b2]/15 sm:flex"
              >
                {TIERS.map((tier) => {
                  const active = hud.difficulty === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => handleDifficulty(tier)}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#f6a542] ${
                        active
                          ? 'bg-[#c92a2a] text-[#fff8f0]'
                          : 'text-[#d8c6b2] hover:text-[#fff8f0]'
                      }`}
                    >
                      <span>{DIFFICULTY_CONFIGS[tier].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Match Over Overlay */}
          {hud.phase === 'match_over' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#140e0a]/55 px-6">
              <div className="flex w-full max-w-sm flex-col items-center rounded-xl bg-[#1c1510]/95 px-6 py-7 text-center shadow-2xl ring-1 ring-[#f4d7b2]/20">
                <span className="text-xs font-semibold tracking-wider text-[#f6a542]">
                  {hud.winner === 'player' ? 'Victory' : 'Match Complete'}
                </span>
                <h2 className="mt-1 font-display text-4xl font-bold text-[#fff6e9]">
                  {hud.winner === 'player' ? 'Jitiyo!' : 'Good Game'}
                </h2>

                <div className="mt-4 flex items-center gap-4">
                  <span className="font-display text-5xl font-bold tabular-nums text-[#fff8ee]">
                    {hud.playerScore}
                  </span>
                  <span className="text-2xl text-[#9f8d7a]">–</span>
                  <span className="font-display text-5xl font-bold tabular-nums text-[#fff8ee]">
                    {hud.aiScore}
                  </span>
                </div>

                <div className="mt-5 flex w-full items-center justify-center gap-4 border-t border-[#f4d7b2]/12 pt-4 text-xs text-[#d6c3ad]">
                  <span className="tabular-nums">
                    Longest rally: <strong className="text-[#fff6e9]">{hud.longestRally}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Smashes: <strong className="text-[#fff6e9]">{hud.playerSmashes}</strong>
                  </span>
                </div>

                <div className="mt-6 flex w-full flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleRematch}
                    className="w-full rounded-lg bg-[#e87924] px-6 py-3 font-display text-xl font-bold tracking-wide text-[#1a1108] transition-colors hover:bg-[#f28938] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#ffe1b3]"
                  >
                    Rematch
                  </button>
                  <button
                    type="button"
                    onClick={handleBackToMenu}
                    className="w-full rounded-lg bg-[#281e18] px-6 py-2.5 text-xs font-semibold text-[#e6d4be] transition-colors hover:bg-[#352820] hover:text-[#fff8f0]"
                  >
                    Back to Menu
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
