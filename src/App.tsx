/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Play, Pause, RotateCcw, Trophy, Volume2, VolumeX, Settings, 
  HelpCircle, Home, Zap, Award, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Sparkles, Shield, Compass
} from 'lucide-react';

// Game Types & Constants
type GameState = 'MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER' | 'HOW_TO' | 'SETTINGS';
type Difficulty = 'EASY' | 'NORMAL' | 'HARD' | 'EXPERT';
type ThemeId = 'NEON' | 'ARCADE' | 'FOREST' | 'CYBERPUNK';

interface Point {
  x: number;
  y: number;
}

interface Food extends Point {
  type: 'NORMAL' | 'GOLDEN' | 'SLOW';
  expiresAt?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  alpha: number;
  size: number;
}

interface Theme {
  name: string;
  bg: string;
  grid: string;
  snakeHead: string;
  snakeBody: string;
  snakeGlow: string;
  normalFood: string;
  goldenFood: string;
  slowFood: string;
  text: string;
  accent: string;
}

const THEMES: Record<ThemeId, Theme> = {
  NEON: {
    name: 'Retro Neon',
    bg: '#090d16',
    grid: '#131c31',
    snakeHead: '#22d3ee',
    snakeBody: '#06b6d4',
    snakeGlow: 'rgba(34, 211, 238, 0.6)',
    normalFood: '#f43f5e',
    goldenFood: '#fbbf24',
    slowFood: '#a855f7',
    text: '#e2e8f0',
    accent: '#22d3ee'
  },
  ARCADE: {
    name: 'Classic Arcade',
    bg: '#000000',
    grid: '#1a1a1a',
    snakeHead: '#22c55e',
    snakeBody: '#16a34a',
    snakeGlow: 'rgba(34, 197, 94, 0.5)',
    normalFood: '#ef4444',
    goldenFood: '#eab308',
    slowFood: '#3b82f6',
    text: '#ffffff',
    accent: '#22c55e'
  },
  FOREST: {
    name: 'Forest Moss',
    bg: '#0f172a',
    grid: '#1e293b',
    snakeHead: '#34d399',
    snakeBody: '#059669',
    snakeGlow: 'rgba(52, 211, 153, 0.5)',
    normalFood: '#fb7185',
    goldenFood: '#facc15',
    slowFood: '#38bdf8',
    text: '#f1f5f9',
    accent: '#34d399'
  },
  CYBERPUNK: {
    name: 'Cyberpunk 2077',
    bg: '#18022d',
    grid: '#2b0a4a',
    snakeHead: '#facc15',
    snakeBody: '#eab308',
    snakeGlow: 'rgba(250, 204, 21, 0.6)',
    normalFood: '#ec4899',
    goldenFood: '#06b6d4',
    slowFood: '#10b981',
    text: '#fdf4ff',
    accent: '#facc15'
  }
};

const DIFFICULTY_CONFIG: Record<Difficulty, { speed: number; name: string; scoreMultiplier: number }> = {
  EASY: { speed: 130, name: 'Easy', scoreMultiplier: 1 },
  NORMAL: { speed: 100, name: 'Normal', scoreMultiplier: 2 },
  HARD: { speed: 75, name: 'Hard', scoreMultiplier: 3 },
  EXPERT: { speed: 55, name: 'Expert', scoreMultiplier: 5 }
};

const GRID_SIZE = 20; // 20x20 grid cells

export default function App() {
  // Game state
  const [gameState, setGameState] = useState<GameState>('MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('NORMAL');
  const [themeId, setThemeId] = useState<ThemeId>('NEON');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [wallsPassable, setWallsPassable] = useState<boolean>(true);

  // Scores & Stats
  const [score, setScore] = useState<number>(0);
  const [highScores, setHighScores] = useState<Record<Difficulty, number>>({
    EASY: 0,
    NORMAL: 0,
    HARD: 0,
    EXPERT: 0
  });
  const [foodsEaten, setFoodsEaten] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [timeElapsed, setTimeElapsed] = useState<number>(0);
  const [isNewHighScore, setIsNewHighScore] = useState<boolean>(false);

  // Snake & Board state refs for game loop
  const snakeRef = useRef<Point[]>([
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 }
  ]);
  const directionRef = useRef<Point>({ x: 1, y: 0 }); // Moving right initially
  const nextDirectionRef = useRef<Point>({ x: 1, y: 0 });
  const foodRef = useRef<Food>({ x: 5, y: 5, type: 'NORMAL' });
  const particlesRef = useRef<Particle[]>([]);

  // Canvas ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Audio Context ref for synthesized Web Audio FX
  const audioCtxRef = useRef<AudioContext | null>(null);

  const initAudio = () => {
    if (!audioCtxRef.current) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        audioCtxRef.current = new AudioContextClass();
      }
    }
  };

  const playSound = useCallback((type: 'eat' | 'die' | 'pause' | 'click' | 'golden') => {
    if (!soundEnabled) return;
    try {
      initAudio();
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;

      if (type === 'eat') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.1);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (type === 'golden') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
        osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
        gain.gain.setValueAtTime(0.25, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === 'die') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(250, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.4);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.4);
      } else if (type === 'pause') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.setValueAtTime(450, now + 0.05);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (type === 'click') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, now);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
      }
    } catch {
      // Audio error ignored safely
    }
  }, [soundEnabled]);

  // Load high scores from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('arcade_snake_highscores');
      if (saved) {
        const parsed = JSON.parse(saved);
        setHighScores(prev => ({ ...prev, ...parsed }));
      }
    } catch {
      // LocalStorage error ignored
    }
  }, []);

  // Save high scores
  const updateHighScore = (newScore: number, diff: Difficulty) => {
    const currentHigh = highScores[diff];
    if (newScore > currentHigh) {
      const updated = { ...highScores, [diff]: newScore };
      setHighScores(updated);
      setIsNewHighScore(true);
      try {
        localStorage.setItem('arcade_snake_highscores', JSON.stringify(updated));
      } catch {
        // Storage error ignored
      }
    } else {
      setIsNewHighScore(false);
    }
  };

  // Spawn food at valid location not occupied by snake
  const spawnFood = useCallback((): Food => {
    const snake = snakeRef.current;
    let valid = false;
    let x = 0;
    let y = 0;

    while (!valid) {
      x = Math.floor(Math.random() * GRID_SIZE);
      y = Math.floor(Math.random() * GRID_SIZE);
      valid = !snake.some(segment => segment.x === x && segment.y === y);
    }

    // Determine food type (80% normal, 15% golden, 5% slow)
    const rand = Math.random();
    let type: 'NORMAL' | 'GOLDEN' | 'SLOW' = 'NORMAL';
    if (rand > 0.95) type = 'SLOW';
    else if (rand > 0.80) type = 'GOLDEN';

    return { x, y, type };
  }, []);

  // Create particles on food collection
  const addParticles = (x: number, y: number, color: string, count = 12) => {
    const cellSize = (canvasRef.current?.width || 400) / GRID_SIZE;
    const px = (x + 0.5) * cellSize;
    const py = (y + 0.5) * cellSize;

    const newParticles: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      newParticles.push({
        x: px,
        y: py,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color,
        alpha: 1,
        size: 3 + Math.random() * 4
      });
    }
    particlesRef.current = [...particlesRef.current, ...newParticles];
  };

  // Start new game
  const startGame = () => {
    playSound('click');
    snakeRef.current = [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 }
    ];
    directionRef.current = { x: 1, y: 0 };
    nextDirectionRef.current = { x: 1, y: 0 };
    foodRef.current = spawnFood();
    particlesRef.current = [];
    setScore(0);
    setFoodsEaten(0);
    setCombo(0);
    setMaxCombo(0);
    setTimeElapsed(0);
    setIsNewHighScore(false);
    setGameState('PLAYING');
  };

  // Game timer
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (gameState === 'PLAYING') {
      timer = setInterval(() => {
        setTimeElapsed(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [gameState]);

  // Main game tick loop
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    const config = DIFFICULTY_CONFIG[difficulty];
    const interval = setInterval(() => {
      const snake = snakeRef.current;
      const dir = nextDirectionRef.current;
      directionRef.current = dir;

      const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

      // Wall collision check
      if (head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE) {
        if (wallsPassable) {
          if (head.x < 0) head.x = GRID_SIZE - 1;
          else if (head.x >= GRID_SIZE) head.x = 0;
          if (head.y < 0) head.y = GRID_SIZE - 1;
          else if (head.y >= GRID_SIZE) head.y = 0;
        } else {
          playSound('die');
          updateHighScore(score, difficulty);
          setGameState('GAME_OVER');
          return;
        }
      }

      // Self collision check
      if (snake.some(segment => segment.x === head.x && segment.y === head.y)) {
        playSound('die');
        updateHighScore(score, difficulty);
        setGameState('GAME_OVER');
        return;
      }

      const newSnake = [head, ...snake];
      const food = foodRef.current;
      const theme = THEMES[themeId];

      // Check food collision
      if (head.x === food.x && head.y === food.y) {
        let pts = 10 * DIFFICULTY_CONFIG[difficulty].scoreMultiplier;
        if (food.type === 'GOLDEN') {
          pts = 30 * DIFFICULTY_CONFIG[difficulty].scoreMultiplier;
          playSound('golden');
          addParticles(food.x, food.y, theme.goldenFood, 20);
        } else if (food.type === 'SLOW') {
          pts = 15 * DIFFICULTY_CONFIG[difficulty].scoreMultiplier;
          playSound('eat');
          addParticles(food.x, food.y, theme.slowFood, 15);
        } else {
          playSound('eat');
          addParticles(food.x, food.y, theme.normalFood, 12);
        }

        const newScore = score + pts + combo * 5;
        setScore(newScore);
        setFoodsEaten(prev => prev + 1);
        const newCombo = combo + 1;
        setCombo(newCombo);
        setMaxCombo(prev => Math.max(prev, newCombo));

        foodRef.current = spawnFood();
      } else {
        newSnake.pop(); // Remove tail if no food eaten
      }

      snakeRef.current = newSnake;
    }, config.speed);

    return () => clearInterval(interval);
  }, [gameState, difficulty, score, combo, wallsPassable, themeId, spawnFood, playSound]);

  // Keyboard controls listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const currentDir = directionRef.current;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (currentDir.y === 0) nextDirectionRef.current = { x: 0, y: -1 };
        e.preventDefault();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        if (currentDir.y === 0) nextDirectionRef.current = { x: 0, y: 1 };
        e.preventDefault();
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (currentDir.x === 0) nextDirectionRef.current = { x: -1, y: 0 };
        e.preventDefault();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (currentDir.x === 0) nextDirectionRef.current = { x: 1, y: 0 };
        e.preventDefault();
      } else if (e.key === 'p' || e.key === 'P' || e.key === ' ') {
        if (gameState === 'PLAYING') {
          playSound('pause');
          setGameState('PAUSED');
        } else if (gameState === 'PAUSED') {
          playSound('pause');
          setGameState('PLAYING');
        }
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gameState, playSound]);

  // Canvas rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;

    const render = () => {
      const theme = THEMES[themeId];
      const width = canvas.width;
      const height = canvas.height;
      const cellSize = width / GRID_SIZE;

      // Clear background
      ctx.fillStyle = theme.bg;
      ctx.fillRect(0, 0, width, height);

      // Draw grid lines
      ctx.strokeStyle = theme.grid;
      ctx.lineWidth = 1;
      for (let i = 0; i <= GRID_SIZE; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cellSize, 0);
        ctx.lineTo(i * cellSize, height);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i * cellSize);
        ctx.lineTo(width, i * cellSize);
        ctx.stroke();
      }

      // Draw particles & update
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= 0.03;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
        } else {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Draw Food
      const food = foodRef.current;
      ctx.save();
      if (food.type === 'GOLDEN') {
        ctx.fillStyle = theme.goldenFood;
        ctx.shadowColor = theme.goldenFood;
        ctx.shadowBlur = 12;
      } else if (food.type === 'SLOW') {
        ctx.fillStyle = theme.slowFood;
        ctx.shadowColor = theme.slowFood;
        ctx.shadowBlur = 10;
      } else {
        ctx.fillStyle = theme.normalFood;
        ctx.shadowColor = theme.normalFood;
        ctx.shadowBlur = 8;
      }
      const fx = food.x * cellSize + 2;
      const fy = food.y * cellSize + 2;
      const fsize = cellSize - 4;
      ctx.beginPath();
      ctx.roundRect(fx, fy, fsize, fsize, 6);
      ctx.fill();
      ctx.restore();

      // Draw Snake
      const snake = snakeRef.current;
      snake.forEach((segment, index) => {
        ctx.save();
        if (index === 0) {
          ctx.fillStyle = theme.snakeHead;
          ctx.shadowColor = theme.snakeGlow;
          ctx.shadowBlur = 15;
        } else {
          ctx.fillStyle = theme.snakeBody;
          ctx.shadowColor = theme.snakeGlow;
          ctx.shadowBlur = 6;
        }

        const sx = segment.x * cellSize + 1;
        const sy = segment.y * cellSize + 1;
        const ssize = cellSize - 2;
        ctx.beginPath();
        ctx.roundRect(sx, sy, ssize, ssize, index === 0 ? 6 : 4);
        ctx.fill();
        ctx.restore();
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [themeId, gameState]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none antialiased">
      {/* Top Header Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800 bg-slate-900/60 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 font-bold shadow-lg shadow-cyan-500/10">
            🐍
          </div>
          <h1 className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Arcade Snake Ultimate
          </h1>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          <button onClick={() => { playSound('click'); setGameState('MENU'); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Home
          </button>
          <button onClick={() => { playSound('click'); setGameState('HOW_TO'); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            How to Play
          </button>
          <button onClick={() => { playSound('click'); setGameState('SETTINGS'); }} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Settings
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button 
            onClick={() => setSoundEnabled(!soundEnabled)} 
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title={soundEnabled ? 'Mute Sound' : 'Enable Sound'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
          <button 
            onClick={() => { playSound('click'); setGameState('SETTINGS'); }}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Container Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 md:p-8 max-w-5xl mx-auto w-full">
        
        {/* MENU VIEW */}
        {gameState === 'MENU' && (
          <div className="flex flex-col items-center text-center max-w-lg w-full animate-fade-in">
            <div className="mb-6 p-4 rounded-3xl bg-cyan-500/10 border border-cyan-500/20 shadow-2xl shadow-cyan-500/10">
              <span className="text-6xl">🐍</span>
            </div>
            
            <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-3">
              Arcade Snake Ultimate
            </h2>
            <p className="text-slate-400 text-sm md:text-base mb-8 max-w-md">
              The classic grid survival game reinvented with fluid retro arcade lighting, special food types, Web Audio FX, and custom themes.
            </p>

            <div className="w-full bg-slate-900/80 border border-slate-800 rounded-2xl p-6 mb-6 shadow-xl backdrop-blur-sm">
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="flex flex-col items-start p-3 rounded-xl bg-slate-800/50 border border-slate-700/50">
                  <span className="text-xs text-slate-400 mb-1 font-medium">Difficulty</span>
                  <select 
                    value={difficulty} 
                    onChange={e => { playSound('click'); setDifficulty(e.target.value as Difficulty); }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm font-semibold text-cyan-400 focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value="EASY">Easy</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HARD">Hard</option>
                    <option value="EXPERT">Expert</option>
                  </select>
                </div>

                <div className="flex flex-col items-start p-3 rounded-xl bg-slate-800/50 border border-slate-700/50">
                  <span className="text-xs text-slate-400 mb-1 font-medium">Theme</span>
                  <select 
                    value={themeId} 
                    onChange={e => { playSound('click'); setThemeId(e.target.value as ThemeId); }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm font-semibold text-cyan-400 focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    {Object.entries(THEMES).map(([id, t]) => (
                      <option key={id} value={id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-800/30 border border-slate-700/40 text-sm">
                <span className="text-slate-300 font-medium">High Score ({DIFFICULTY_CONFIG[difficulty].name})</span>
                <span className="font-mono font-bold text-cyan-400 text-base">{highScores[difficulty]} pts</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <button 
                onClick={startGame}
                className="flex-1 py-4 px-6 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base shadow-lg shadow-cyan-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-slate-950" /> Start Game
              </button>
              <button 
                onClick={() => { playSound('click'); setGameState('HOW_TO'); }}
                className="py-4 px-6 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-700"
              >
                <HelpCircle className="w-4 h-4" /> Rules
              </button>
            </div>
          </div>
        )}

        {/* HOW TO PLAY VIEW */}
        {gameState === 'HOW_TO' && (
          <div className="flex flex-col items-center max-w-xl w-full animate-fade-in bg-slate-900/80 border border-slate-800 rounded-3xl p-8 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-4">
              <Compass className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">How to Play</h2>
            <p className="text-slate-400 text-sm mb-6 text-center">Master the art of snake navigation and score big.</p>

            <div className="space-y-4 text-left w-full mb-8 text-sm text-slate-300">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/50">
                <span className="text-lg">⌨️</span>
                <div>
                  <strong className="text-white block mb-0.5">Controls</strong>
                  Use Arrow Keys or <code className="text-cyan-400 font-mono bg-slate-900 px-1.5 py-0.5 rounded">W A S D</code> to steer the snake. Press <code className="text-cyan-400 font-mono bg-slate-900 px-1.5 py-0.5 rounded">P</code> or <code className="text-cyan-400 font-mono bg-slate-900 px-1.5 py-0.5 rounded">Space</code> to Pause.
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/50">
                <span className="text-lg">🍎</span>
                <div>
                  <strong className="text-white block mb-0.5">Food Types</strong>
                  <ul className="list-disc list-inside space-y-1 text-slate-400 text-xs">
                    <li><strong className="text-rose-400">Normal Food</strong>: +10 pts & grows snake.</li>
                    <li><strong className="text-amber-400">Golden Food</strong>: +30 pts high bonus!</li>
                    <li><strong className="text-purple-400">Slow Food</strong>: +15 pts & slows snake tempo.</li>
                  </ul>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/50">
                <span className="text-lg">⚠️</span>
                <div>
                  <strong className="text-white block mb-0.5">Survival Rule</strong>
                  Avoid hitting the outer boundaries (unless wall pass is enabled) and never collide with your own tail!
                </div>
              </div>
            </div>

            <button 
              onClick={() => { playSound('click'); setGameState('MENU'); }}
              className="py-3 px-8 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
            >
              Back to Menu
            </button>
          </div>
        )}

        {/* SETTINGS VIEW */}
        {gameState === 'SETTINGS' && (
          <div className="flex flex-col items-center max-w-md w-full animate-fade-in bg-slate-900/80 border border-slate-800 rounded-3xl p-8 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mb-4">
              <Settings className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Game Settings</h2>
            <p className="text-slate-400 text-sm mb-6 text-center">Customize your gameplay preferences.</p>

            <div className="space-y-4 w-full mb-8">
              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-800/50 border border-slate-700/50">
                <div>
                  <span className="text-sm font-medium text-white block">Wall Pass-Through</span>
                  <span className="text-xs text-slate-400">Wrap around borders instead of dying</span>
                </div>
                <button 
                  onClick={() => { playSound('click'); setWallsPassable(!wallsPassable); }}
                  className={`w-12 h-6 rounded-full transition-colors p-1 flex items-center ${wallsPassable ? 'bg-cyan-500 justify-end' : 'bg-slate-700 justify-start'}`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-md"></div>
                </button>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-slate-800/50 border border-slate-700/50">
                <div>
                  <span className="text-sm font-medium text-white block">Sound Effects</span>
                  <span className="text-xs text-slate-400">Web Audio synthesis beeps</span>
                </div>
                <button 
                  onClick={() => { playSound('click'); setSoundEnabled(!soundEnabled); }}
                  className={`w-12 h-6 rounded-full transition-colors p-1 flex items-center ${soundEnabled ? 'bg-cyan-500 justify-end' : 'bg-slate-700 justify-start'}`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-md"></div>
                </button>
              </div>
            </div>

            <button 
              onClick={() => { playSound('click'); setGameState('MENU'); }}
              className="py-3 px-8 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
            >
              Save & Back
            </button>
          </div>
        )}

        {/* PLAYING & PAUSED VIEW */}
        {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
          <div className="flex flex-col items-center w-full max-w-md animate-fade-in">
            {/* HUD Header */}
            <div className="w-full flex items-center justify-between bg-slate-900/90 border border-slate-800 px-5 py-3 rounded-2xl mb-4 shadow-lg backdrop-blur-md">
              <div className="flex flex-col">
                <span className="text-xs text-slate-400 font-medium">Score</span>
                <span className="text-xl font-extrabold font-mono text-cyan-400">{score}</span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-xs text-slate-400 font-medium">High Score</span>
                <span className="text-sm font-bold font-mono text-white">{highScores[difficulty]}</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-xs text-slate-400 font-medium">Combo</span>
                <span className="text-xl font-extrabold font-mono text-amber-400">{combo}x</span>
              </div>
            </div>

            {/* Canvas Container */}
            <div className="relative rounded-2xl overflow-hidden border-2 border-slate-700/80 shadow-2xl bg-black">
              <canvas 
                ref={canvasRef} 
                width={400} 
                height={400} 
                className="block w-[360px] h-[360px] sm:w-[400px] sm:h-[400px]"
              />

              {/* Pause Overlay */}
              {gameState === 'PAUSED' && (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center animate-fade-in">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-3 shadow-lg">
                    <Pause className="w-7 h-7" />
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-6">Game Paused</h3>
                  <div className="flex flex-col gap-3 w-48">
                    <button 
                      onClick={() => { playSound('pause'); setGameState('PLAYING'); }}
                      className="py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-500/20 cursor-pointer"
                    >
                      Resume
                    </button>
                    <button 
                      onClick={startGame}
                      className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm border border-slate-700 cursor-pointer"
                    >
                      Restart
                    </button>
                    <button 
                      onClick={() => { playSound('click'); setGameState('MENU'); }}
                      className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 font-semibold text-sm cursor-pointer"
                    >
                      Main Menu
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* In-Game Action Bar */}
            <div className="w-full flex items-center justify-between mt-4 px-2">
              <div className="text-xs text-slate-400">
                Difficulty: <strong className="text-slate-200">{DIFFICULTY_CONFIG[difficulty].name}</strong>
              </div>
              <button 
                onClick={() => { 
                  if (gameState === 'PLAYING') {
                    playSound('pause');
                    setGameState('PAUSED');
                  } else {
                    playSound('pause');
                    setGameState('PLAYING');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 flex items-center gap-1.5 cursor-pointer shadow"
              >
                {gameState === 'PLAYING' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {gameState === 'PLAYING' ? 'Pause (P)' : 'Resume'}
              </button>
            </div>

            {/* Mobile On-Screen Controls */}
            <div className="grid grid-cols-3 gap-2 mt-6 w-full max-w-[240px] md:hidden">
              <div></div>
              <button 
                onClick={() => { if (directionRef.current.y === 0) nextDirectionRef.current = { x: 0, y: -1 }; }}
                className="h-14 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center border border-slate-700 active:bg-cyan-500 active:text-slate-950 transition-colors"
              >
                <ArrowUp className="w-6 h-6 text-slate-200" />
              </button>
              <div></div>
              
              <button 
                onClick={() => { if (directionRef.current.x === 0) nextDirectionRef.current = { x: -1, y: 0 }; }}
                className="h-14 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center border border-slate-700 active:bg-cyan-500 active:text-slate-950 transition-colors"
              >
                <ArrowLeft className="w-6 h-6 text-slate-200" />
              </button>
              <button 
                onClick={() => { if (directionRef.current.y === 0) nextDirectionRef.current = { x: 0, y: 1 }; }}
                className="h-14 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center border border-slate-700 active:bg-cyan-500 active:text-slate-950 transition-colors"
              >
                <ArrowDown className="w-6 h-6 text-slate-200" />
              </button>
              <button 
                onClick={() => { if (directionRef.current.x === 0) nextDirectionRef.current = { x: 1, y: 0 }; }}
                className="h-14 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center border border-slate-700 active:bg-cyan-500 active:text-slate-950 transition-colors"
              >
                <ArrowRight className="w-6 h-6 text-slate-200" />
              </button>
            </div>
          </div>
        )}

        {/* GAME OVER VIEW */}
        {gameState === 'GAME_OVER' && (
          <div className="flex flex-col items-center max-w-md w-full animate-fade-in bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl backdrop-blur-md">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500 mb-4 shadow-lg shadow-rose-500/10">
              💀
            </div>
            
            <h2 className="text-3xl font-extrabold text-white mb-1">Game Over</h2>
            <p className="text-slate-400 text-sm mb-6">Your snake ran into trouble!</p>

            {isNewHighScore && (
              <div className="w-full mb-6 py-2 px-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold flex items-center justify-center gap-2 animate-bounce">
                <Trophy className="w-4 h-4" /> New High Score Record!
              </div>
            )}

            <div className="w-full bg-slate-800/50 border border-slate-700/50 rounded-2xl p-5 mb-6 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Final Score</span>
                <span className="font-mono font-extrabold text-cyan-400 text-lg">{score}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Foods Eaten</span>
                <span className="font-mono font-bold text-white">{foodsEaten}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Max Combo</span>
                <span className="font-mono font-bold text-amber-400">{maxCombo}x</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Time Survived</span>
                <span className="font-mono font-bold text-white">{timeElapsed}s</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <button 
                onClick={startGame}
                className="flex-1 py-3.5 px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Play Again
              </button>
              <button 
                onClick={() => { playSound('click'); setGameState('MENU'); }}
                className="py-3.5 px-6 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm border border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" /> Menu
              </button>
            </div>
          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-xs text-slate-600 border-t border-slate-900">
        Arcade Snake Ultimate · Built with React & HTML5 Canvas
      </footer>
    </div>
  );
}
