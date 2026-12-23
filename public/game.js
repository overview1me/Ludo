// ═══════════════════════════════════════════════════════════
//  Ludo Friends — Clean Multiplayer Client
//  Smooth box-by-box hopping, per-player board rotation,
//  WhatsApp invite sharing, 15s turn timer & smart bots
// ═══════════════════════════════════════════════════════════

const isLocalHost = (
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(location.hostname)
);
const BACKEND_URL = isLocalHost ? '' : 'https://ludo-cox.onrender.com';

const socket = io(BACKEND_URL || undefined, {
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 4000
});

// ─── Haptic Feedback (strong tactile vibration patterns) ────
function haptic(pattern) {
  try {
    if (!navigator.vibrate) return;
    navigator.vibrate(pattern);
  } catch (e) {}
}

function hapticEvent(type) {
  switch (type) {
    case 'tap':     haptic(20); break;
    case 'dice':    haptic([40, 28, 36, 26, 44, 30, 52, 34, 85]); break;
    case 'six':     haptic([65, 35, 110]); break;
    case 'hop':     haptic(24); break;
    case 'capture': haptic([95, 45, 140]); break;
    case 'finish':  haptic([55, 35, 75, 35, 130]); break;
    case 'turn':    haptic([45, 35, 45]); break;
    case 'tick':    haptic(55); break;
    case 'win':     haptic([80, 40, 80, 40, 140, 50, 210]); break;
    default: break;
  }
}

// ─── Sound Effects (Web Audio API) ──────────────────────────
let audioCtx = null;
let soundEnabled = true;

function initAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

function playNoiseBurst(startTime, duration, freq, gainLevel, q = 3.5) {
  if (!audioCtx) return;
  const sampleCount = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
  const buffer = audioCtx.createBuffer(1, sampleCount, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(gainLevel, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start(startTime);
  src.stop(startTime + duration);
}

function playSound(type) {
  if (!soundEnabled) return;
  try {
    initAudio();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;

    if (type === 'dice') {
      // Realistic wooden/acrylic die tumbling rattle + final settle knock
      const hits = [
        { dt: 0.00, freq: 1150, tone: 290, vol: 0.24 },
        { dt: 0.055, freq: 1480, tone: 340, vol: 0.20 },
        { dt: 0.115, freq: 980,  tone: 250, vol: 0.22 },
        { dt: 0.175, freq: 1620, tone: 360, vol: 0.18 },
        { dt: 0.245, freq: 1210, tone: 280, vol: 0.21 },
        { dt: 0.325, freq: 920,  tone: 220, vol: 0.23 },
        { dt: 0.420, freq: 640,  tone: 145, vol: 0.34 }
      ];
      hits.forEach(({ dt, freq, tone, vol }) => {
        const at = t + dt;
        playNoiseBurst(at, 0.055, freq, vol, 2.8);
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(tone, at);
        osc.frequency.exponentialRampToValueAtTime(tone * 0.42, at + 0.045);
        g.gain.setValueAtTime(vol * 0.65, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
        osc.connect(g); g.connect(audioCtx.destination);
        osc.start(at); osc.stop(at + 0.055);
      });
    } else if (type === 'pop') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.07);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.09);
      osc.start(t); osc.stop(t + 0.09);
    } else if (type === 'hop') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.04);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.085);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.008, t + 0.09);
      osc.start(t); osc.stop(t + 0.095);
    } else if (type === 'capture') {
      // Punchy impact crunch + dramatic falling slide back to home base
      playNoiseBurst(t, 0.16, 620, 0.36, 1.4);
      const impact = audioCtx.createOscillator();
      const ig = audioCtx.createGain();
      impact.type = 'square';
      impact.frequency.setValueAtTime(220, t);
      impact.frequency.exponentialRampToValueAtTime(65, t + 0.14);
      ig.gain.setValueAtTime(0.24, t);
      ig.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      impact.connect(ig); ig.connect(audioCtx.destination);
      impact.start(t); impact.stop(t + 0.16);

      const slide = audioCtx.createOscillator();
      const sg = audioCtx.createGain();
      slide.type = 'sawtooth';
      slide.frequency.setValueAtTime(680, t + 0.05);
      slide.frequency.exponentialRampToValueAtTime(110, t + 0.38);
      sg.gain.setValueAtTime(0.18, t + 0.05);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      slide.connect(sg); sg.connect(audioCtx.destination);
      slide.start(t + 0.05); slide.stop(t + 0.41);
    } else if (type === 'tick') {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(480, t + 0.045);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.055);
      osc.start(t); osc.stop(t + 0.06);
    } else if (type === 'pinHome') {
      // Bright triumphant chime when a single pin reaches the center
      [587.33, 783.99, 1046.5].forEach((freq, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.connect(g); g.connect(audioCtx.destination);
        o.frequency.setValueAtTime(freq, t + i * 0.08);
        g.gain.setValueAtTime(0.2, t + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.005, t + i * 0.08 + 0.3);
        o.start(t + i * 0.08);
        o.stop(t + i * 0.08 + 0.32);
      });
    } else if (type === 'win') {
      // Grand celebratory fanfare
      const notes = [
        { f: 523.25, dt: 0.00, d: 0.22 },
        { f: 659.25, dt: 0.10, d: 0.22 },
        { f: 783.99, dt: 0.20, d: 0.22 },
        { f: 1046.5, dt: 0.32, d: 0.55 },
        { f: 783.99, dt: 0.32, d: 0.55 },
        { f: 659.25, dt: 0.32, d: 0.55 }
      ];
      notes.forEach(({ f, dt, d }) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.connect(g); g.connect(audioCtx.destination);
        o.frequency.setValueAtTime(f, t + dt);
        g.gain.setValueAtTime(0.2, t + dt);
        g.gain.exponentialRampToValueAtTime(0.003, t + dt + d);
        o.start(t + dt);
        o.stop(t + dt + d + 0.02);
      });
    } else if (type === 'emojiLaugh') {
      // Cheerful bouncy giggle chirps
      [0, 0.09, 0.18, 0.27].forEach((dt, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(520 + (i % 2) * 140, t + dt);
        o.frequency.exponentialRampToValueAtTime(760 + (i % 2) * 110, t + dt + 0.06);
        g.gain.setValueAtTime(0.16, t + dt);
        g.gain.exponentialRampToValueAtTime(0.005, t + dt + 0.08);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t + dt); o.stop(t + dt + 0.085);
      });
    } else if (type === 'emojiFire') {
      // Rising fiery whoosh + crackle
      playNoiseBurst(t, 0.28, 900, 0.24, 1.1);
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(190, t);
      o.frequency.exponentialRampToValueAtTime(560, t + 0.22);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.004, t + 0.25);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + 0.26);
    } else if (type === 'emojiClap') {
      // Triple crisp hand clap
      [0, 0.11, 0.22].forEach(dt => playNoiseBurst(t + dt, 0.075, 1650, 0.28, 2.2));
    } else if (type === 'emojiCry') {
      // Playful sad descending wah-wah
      const segs = [
        { f1: 392, f2: 370, dt: 0.00, d: 0.18 },
        { f1: 349, f2: 262, dt: 0.19, d: 0.34 }
      ];
      segs.forEach(({ f1, f2, dt, d }) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f1, t + dt);
        o.frequency.exponentialRampToValueAtTime(f2, t + dt + d);
        g.gain.setValueAtTime(0.18, t + dt);
        g.gain.exponentialRampToValueAtTime(0.004, t + dt + d);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t + dt); o.stop(t + dt + d + 0.02);
      });
    }
  } catch (e) {}
}

const EMOJI_SOUND_MAP = {
  '😂': 'emojiLaugh',
  '🔥': 'emojiFire',
  '👏': 'emojiClap',
  '😭': 'emojiCry',
  '🎲': 'dice'
};

function spawnFloatingEmoji(emoji) {
  const layer = document.getElementById('floatingEmojiLayer');
  if (!layer) return;
  const el = document.createElement('span');
  el.className = 'floating-emoji';
  el.textContent = emoji;
  el.style.left = `${22 + Math.random() * 56}%`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1700);
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  const icon = document.getElementById('soundIcon');
  if (icon) icon.textContent = soundEnabled ? '🔊' : '🔇';
  if (soundEnabled) playSound('pop');
}

// ─── Theme System (ready for future unlockable cosmetics) ──
const THEMES = {
  classic: {
    name: 'Classic',
    metaBg: '#f3f6fb',
    boardBg: '#ffffff',
    plateBg: '#ffffff',
    tileBg: '#ffffff',
    safeTileBg: '#f8fafc',
    tileStroke: '#e2e8f0',
    outerStroke: '#e2e8f0',
    centerBg: '#ffffff',
    centerStroke: 'rgba(15, 23, 42, 0.1)',
    starColor: '#94a3b8',
    dockInner: 'rgba(255, 255, 255, 0.7)'
  },
  wood: {
    name: 'Warm Wood',
    metaBg: '#f4ece0',
    boardBg: '#f8efe2',
    plateBg: '#fffaf2',
    tileBg: '#fdf6ec',
    safeTileBg: '#f3e5d0',
    tileStroke: '#dfd0bc',
    outerStroke: '#bfa07a',
    centerBg: '#fffaf2',
    centerStroke: 'rgba(92, 61, 30, 0.18)',
    starColor: '#a67c52',
    dockInner: 'rgba(255, 250, 242, 0.78)'
  },
  midnight: {
    name: 'Midnight',
    metaBg: '#0f172a',
    boardBg: '#1e293b',
    plateBg: '#0f172a',
    tileBg: '#1e293b',
    safeTileBg: '#273449',
    tileStroke: '#334155',
    outerStroke: '#475569',
    centerBg: '#0f172a',
    centerStroke: 'rgba(255, 255, 255, 0.16)',
    starColor: '#94a3b8',
    dockInner: 'rgba(15, 23, 42, 0.55)'
  },
  mint: {
    name: 'Mint',
    metaBg: '#ecfdf5',
    boardBg: '#f4fdf9',
    plateBg: '#ffffff',
    tileBg: '#ffffff',
    safeTileBg: '#e6f9f0',
    tileStroke: '#cceee0',
    outerStroke: '#86efac',
    centerBg: '#ffffff',
    centerStroke: 'rgba(6, 95, 70, 0.14)',
    starColor: '#34d399',
    dockInner: 'rgba(255, 255, 255, 0.75)'
  }
};

let currentTheme = 'classic';

function setTheme(themeId, persist = true) {
  if (!THEMES[themeId]) themeId = 'classic';
  currentTheme = themeId;
  document.documentElement.setAttribute('data-theme', themeId);
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', THEMES[themeId].metaBg);

  document.querySelectorAll('.theme-option').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-theme') === themeId);
  });

  if (persist) {
    try { localStorage.setItem(STORAGE_KEYS.theme, themeId); } catch (e) {}
    hapticEvent('tap');
    playSound('pop');
    closeThemeMenu();
  }
}

function toggleThemeMenu() {
  const pop = document.getElementById('themePopover');
  const btn = document.getElementById('themeToggleBtn');
  if (!pop) return;
  const open = pop.classList.toggle('open');
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

function closeThemeMenu() {
  const pop = document.getElementById('themePopover');
  const btn = document.getElementById('themeToggleBtn');
  if (pop) pop.classList.remove('open');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

// ─── Local Player Preferences (no backend DB needed) ─────────
const STORAGE_KEYS = {
  id: 'ludo_player_id',
  name: 'ludo_player_name',
  avatar: 'ludo_player_avatar',
  activeRoom: 'ludo_active_room',
  theme: 'ludo_theme'
};

function saveActiveRoom(code) {
  if (code) localStorage.setItem(STORAGE_KEYS.activeRoom, code);
  else localStorage.removeItem(STORAGE_KEYS.activeRoom);
}

function getSavedActiveRoom() {
  const code = localStorage.getItem(STORAGE_KEYS.activeRoom);
  return code && /^\d{3}$/.test(code) ? code : null;
}

function tryAutoRejoin() {
  if (currentRoom) return;
  if (!localPlayer.id) loadLocalPrefs();
  const savedRoom = getSavedActiveRoom();
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  // If user clicked a WhatsApp link for a DIFFERENT room, respect the link instead
  if (urlRoom && /^\d{3}$/.test(urlRoom.trim()) && urlRoom.trim() !== savedRoom) return;
  if (!savedRoom) return;

  socket.emit('joinRoom', {
    roomCode: savedRoom,
    playerName: localPlayer.name || 'Player',
    persistentId: localPlayer.id,
    avatar: localPlayer.avatar,
    autoRejoin: true
  });
}

const localPlayer = {
  id: '',
  name: '',
  avatar: '😎'
};

function loadLocalPrefs() {
  let pid = localStorage.getItem(STORAGE_KEYS.id);
  if (!pid) {
    pid = 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    localStorage.setItem(STORAGE_KEYS.id, pid);
  }
  localPlayer.id = pid;
  localPlayer.name = localStorage.getItem(STORAGE_KEYS.name) || '';
  localPlayer.avatar = localStorage.getItem(STORAGE_KEYS.avatar) || '😎';

  const nameInput = document.getElementById('playerName');
  if (nameInput && localPlayer.name) {
    nameInput.value = localPlayer.name;
  }

  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-avatar') === localPlayer.avatar);
  });

  const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'classic';
  setTheme(savedTheme, false);
}

function selectAvatar(emoji) {
  localPlayer.avatar = emoji;
  localStorage.setItem(STORAGE_KEYS.avatar, emoji);
  document.querySelectorAll('.avatar-opt').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-avatar') === emoji);
  });
  hapticEvent('tap');
  playSound('pop');
}

function getChosenName() {
  const input = document.getElementById('playerName');
  const raw = (input ? input.value : localPlayer.name).trim().slice(0, 15);
  const name = raw || 'Player';
  localPlayer.name = name;
  localStorage.setItem(STORAGE_KEYS.name, name);
  return name;
}

// ─── Board Geometry & Colors ────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#ef4444', bright: '#ff7a7a', light: '#fee2e2', soft: '#fef2f2', dark: '#b91c1c', deep: '#7f1d1d', border: '#fca5a5', name: 'Red' },
  green:  { hex: '#22c55e', bright: '#6ee7a0', light: '#dcfce7', soft: '#f0fdf4', dark: '#15803d', deep: '#14532d', border: '#86efac', name: 'Green' },
  yellow: { hex: '#f59e0b', bright: '#fde047', light: '#fef3c7', soft: '#fffbeb', dark: '#b45309', deep: '#78350f', border: '#fcd34d', name: 'Yellow' },
  blue:   { hex: '#3b82f6', bright: '#8ec5ff', light: '#dbeafe', soft: '#eff6ff', dark: '#1d4ed8', deep: '#1e3a8a', border: '#93c5fd', name: 'Blue' }
};

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];
const START_TILE_COLOR = { 0: 'red', 13: 'green', 26: 'yellow', 39: 'blue' };

const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],
  [7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
  [14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
  [7,14],[6,14],[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
  [0,7],[0,6]
];

const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9]]
};

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 50 },
  green:  { startPos: 13, homeEntryPos: 11 },
  yellow: { startPos: 26, homeEntryPos: 24 },
  blue:   { startPos: 39, homeEntryPos: 37 }
};

const TEAM_MAP = { red: 'A', yellow: 'A', green: 'B', blue: 'B' };

const HOME_BASES = {
  red:    [[2, 2], [4, 2], [2, 4], [4, 4]],
  green:  [[11, 2], [13, 2], [11, 4], [13, 4]],
  yellow: [[11, 11], [13, 11], [11, 13], [13, 13]],
  blue:   [[2, 11], [4, 11], [2, 13], [4, 13]]
};

function getBaseDockCoords(clr, idx) {
  if (fastMode) {
    // 2 balanced diagonal docks in the center of the tray
    return idx === 0 ? HOME_BASES[clr][0] : HOME_BASES[clr][3];
  }
  return HOME_BASES[clr][idx] || HOME_BASES[clr][0];
}

let currentRotationAngle = 1.5 * Math.PI;

function getBoardRotationAngle(color) {
  switch (color) {
    case 'red':    return 1.5 * Math.PI; // Red at lower-left
    case 'green':  return 1.0 * Math.PI; // Green at lower-left
    case 'yellow': return 0.5 * Math.PI; // Yellow at lower-left
    case 'blue':   return 0;             // Blue at lower-left
    default:       return 1.5 * Math.PI;
  }
}

// ─── Game State ─────────────────────────────────────────────
let myId = null;
let hostId = null;
let currentRoom = null;
let isHost = false;
let players = [];
let tokens = {};
let currentPlayerIndex = 0;
let isMyTurn = false;
let diceRolled = false;
let diceValue = null;
let validMoves = [];
let isGameActive = false;
let fastMode = false;
let teamMode = false;
let pinCount = 4;
let controlledColor = null;

let activePawnHop = null;
let hopSafetyTimeout = null;
let rollAckTimeout = null;
const capturedPinFlights = [];
const landingRipples = [];
const particles = [];
let confettiAnimId = null;
let confettiPieces = [];

let clientTimerInterval = null;
let lastTickSecond = -1;
let toastTimeout = null;
let diceAnimTimeout = null;
let autoMoveTimeout = null;
let sixHapticTimeout = null;

function clearTransientTimers() {
  if (autoMoveTimeout) { clearTimeout(autoMoveTimeout); autoMoveTimeout = null; }
  if (rollAckTimeout) { clearTimeout(rollAckTimeout); rollAckTimeout = null; }
  if (hopSafetyTimeout) { clearTimeout(hopSafetyTimeout); hopSafetyTimeout = null; }
  if (diceAnimTimeout) { clearTimeout(diceAnimTimeout); diceAnimTimeout = null; }
  if (sixHapticTimeout) { clearTimeout(sixHapticTimeout); sixHapticTimeout = null; }
  const die = document.getElementById('diceDisplay');
  if (die) die.classList.remove('rolling');
}

// ─── UI Helpers ─────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function showError(msg) {
  const el = document.getElementById('landingError');
  if (!el) return;
  el.textContent = msg;
  setTimeout(() => {
    if (el.textContent === msg) el.textContent = '';
  }, 4500);
}

function showToast(msg, duration = 2400) {
  const el = document.getElementById('toastBanner');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove('show'), duration);
}

function setMessage(msg) {
  const el = document.getElementById('gameMessage');
  if (el) el.textContent = msg;
}

function setConnectionStatus(state, label) {
  const pill = document.getElementById('connectionPill');
  const text = document.getElementById('connectionLabel');
  if (pill) pill.className = `conn-pill ${state}`;
  if (text) text.textContent = label;
}

function getMyPlayer() {
  return players.find(p => p.id === myId);
}

function getPlayerByColor(color) {
  return players.find(p => p.color === color);
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}

// ─── Turn Timer (Perimeter Ring Around Dice Card) ──────────
function syncTimerRingSize() {
  const dock = document.getElementById('diceDock');
  const svg = document.getElementById('diceTimerSvg');
  const track = document.getElementById('timerRingTrack');
  const fill = document.getElementById('timerRingFill');
  if (!dock || !svg || !track || !fill) return;

  const rect = dock.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;

  const stroke = 4.5;
  const half = stroke / 2;
  const w = Math.max(1, rect.width - stroke);
  const h = Math.max(1, rect.height - stroke);
  const r = Math.max(6, parseFloat(getComputedStyle(dock).borderRadius) - half || 18);

  svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
  [track, fill].forEach(el => {
    el.setAttribute('x', String(half));
    el.setAttribute('y', String(half));
    el.setAttribute('width', String(w));
    el.setAttribute('height', String(h));
    el.setAttribute('rx', String(r));
    el.setAttribute('ry', String(r));
  });
}

function stopClientTurnTimer() {
  if (clientTimerInterval) {
    clearInterval(clientTimerInterval);
    clientTimerInterval = null;
  }
  const fill = document.getElementById('timerRingFill');
  if (fill) {
    fill.style.strokeDashoffset = '100';
    fill.classList.remove('warning', 'danger');
  }
}

function startClientTurnTimer(duration, phase, playerColor, playerId, playerName) {
  stopClientTurnTimer();
  syncTimerRingSize();

  const totalSec = duration || 15;
  lastTickSecond = -1;

  const fill = document.getElementById('timerRingFill');
  const label = document.getElementById('timerLabel');
  const isMe = playerId === myId;
  const colorHex = COLORS[playerColor]?.hex || '#4f46e5';

  if (fill) {
    fill.style.stroke = colorHex;
  }
  if (label) {
    label.textContent = isMe
      ? (phase === 'roll' ? 'Tap the die to roll!' : 'Tap a glowing pin!')
      : `${playerName} is ${phase === 'roll' ? 'rolling' : 'moving'}`;
    label.style.color = colorHex;
  }

  const startTime = Date.now();
  const totalMs = totalSec * 1000;

  function update() {
    const rem = Math.max(0, totalMs - (Date.now() - startTime));
    const s = Math.ceil(rem / 1000);
    const pct = Math.max(0, (rem / totalMs) * 100);

    if (fill) {
      fill.style.strokeDashoffset = String(100 - pct);
      const isDanger = s <= 3;
      const isWarn = s > 3 && s <= 6;
      fill.classList.toggle('danger', isDanger);
      fill.classList.toggle('warning', isWarn);
      if (!isDanger && !isWarn) fill.style.stroke = colorHex;
      else fill.style.stroke = '';
    }

    if (isMe && s <= 3 && s > 0 && s !== lastTickSecond) {
      lastTickSecond = s;
      hapticEvent('tick');
      playSound('tick');
    }
    if (rem <= 0) {
      stopClientTurnTimer();
    }
  }

  update();
  clientTimerInterval = setInterval(update, 50);
}

// ─── Actions ────────────────────────────────────────────────
let pendingAction = null;

function createRoom() {
  initAudio();
  const name = getChosenName();
  if (!socket.connected) {
    pendingAction = { type: 'create', name };
    showToast('Connecting to server… creating your room in a moment!', 3200);
    if (socket.disconnected) socket.connect();
    return;
  }
  socket.emit('createRoom', {
    playerName: name,
    persistentId: localPlayer.id,
    avatar: localPlayer.avatar
  });
}

function joinRoom() {
  initAudio();
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!/^\d{3}$/.test(code)) {
    showError('Enter a valid 3-digit room code.');
    return;
  }
  const name = getChosenName();
  if (!socket.connected) {
    pendingAction = { type: 'join', code, name };
    showToast(`Connecting to server… joining room ${code} automatically!`, 3200);
    if (socket.disconnected) socket.connect();
    return;
  }
  socket.emit('joinRoom', {
    roomCode: code,
    playerName: name,
    persistentId: localPlayer.id,
    avatar: localPlayer.avatar
  });
}

function addBot() { socket.emit('addBot'); }
function removeBot() { socket.emit('removeBot'); }
function startGame() { initAudio(); socket.emit('startGame'); }

function toggleFastMode() {
  if (!isHost) return;
  hapticEvent('tap');
  socket.emit('updateRoomSettings', { fastMode: !fastMode });
}

function toggleTeamMode() {
  if (!isHost) return;
  hapticEvent('tap');
  socket.emit('updateRoomSettings', { teamMode: !teamMode });
}

function requestRematch() {
  initAudio();
  hapticEvent('tap');
  const btn = document.getElementById('btnRematch');
  if (btn) { btn.disabled = true; btn.textContent = 'Waiting for players...'; }
  socket.emit('requestRematch');
}

function rollDice() {
  if (!socket.connected) {
    showToast('Reconnecting… please wait a moment.', 2000);
    socket.connect();
    return;
  }
  // Never let a stale finished hop keep the die frozen
  if (activePawnHop && Date.now() - activePawnHop.createdAt > 1800) {
    finishActiveHop();
  }
  if (!isMyTurn || diceRolled || activePawnHop) return;
  initAudio();
  hapticEvent('dice');
  socket.emit('rollDice');

  // Watchdog: if server doesn't ack within 2.5s (e.g. packet drop / stale turn), resync automatically
  if (rollAckTimeout) clearTimeout(rollAckTimeout);
  rollAckTimeout = setTimeout(() => {
    rollAckTimeout = null;
    if (isGameActive && isMyTurn && !diceRolled && !activePawnHop) {
      socket.emit('syncState');
    }
  }, 2500);
}

function sendChat() {
  const input = document.getElementById('chatInput');
  if (!input) return;
  const msg = input.value.trim();
  if (!msg) return;
  socket.emit('chatMessage', { message: msg });
  input.value = '';
}

function sendQuickReaction(emoji) {
  initAudio();
  socket.emit('chatMessage', { message: emoji });
}

function toggleMobileChat() {
  const dock = document.getElementById('chatDock');
  if (!dock) return;
  dock.classList.toggle('open');
  if (dock.classList.contains('open')) {
    const dot = document.getElementById('chatUnreadDot');
    if (dot) dot.style.display = 'none';
    const list = document.getElementById('chatMessages');
    if (list) list.scrollTop = list.scrollHeight;
  }
}

function getInviteUrl() {
  return `${window.location.origin}/?room=${currentRoom}`;
}

function copyRoomCode() {
  if (!currentRoom) return;
  copyText(currentRoom, `Room code ${currentRoom} copied!`);
}

function copyInviteLink() {
  if (!currentRoom) return;
  copyText(getInviteUrl(), 'Invite link copied!');
}

function copyText(text, successMsg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => showToast(successMsg))
      .catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(successMsg);
  } catch (e) {
    prompt('Copy this:', text);
  }
  document.body.removeChild(ta);
}

function shareToWhatsApp() {
  if (!currentRoom) return;
  const link = getInviteUrl();
  const text = `🎲 Join my Ludo match!\nRoom Code: ${currentRoom}\n\n${link}`;
  const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;

  const isMobile = /Android|iPhone|iPad|iPod|WhatsApp/i.test(navigator.userAgent);
  if (isMobile) {
    // Direct navigation works reliably inside mobile browsers, PWAs & WhatsApp WebView
    window.location.href = waUrl;
  } else {
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

function confirmLeaveToHome() {
  if (!currentRoom) return;
  if (isGameActive) {
    if (!confirm('Leave this game and return to the home screen?')) return;
  }
  leaveRoomToHome();
}

function leaveRoomToHome() {
  stopClientTurnTimer();
  clearTransientTimers();
  if (currentRoom) socket.emit('leaveRoom');
  saveActiveRoom(null);
  if (window.location.search) {
    try { history.replaceState(null, '', window.location.pathname); } catch (e) {}
  }

  currentRoom = null;
  hostId = null;
  isHost = false;
  players = [];
  tokens = {};
  currentPlayerIndex = 0;
  isMyTurn = false;
  diceRolled = false;
  diceValue = null;
  validMoves = [];
  activePawnHop = null;
  capturedPinFlights.length = 0;
  isGameActive = false;
  fastMode = false;
  teamMode = false;
  pinCount = 4;
  controlledColor = null;
  landingRipples.length = 0;
  particles.length = 0;
  stopConfetti();

  document.getElementById('gameOverOverlay').style.display = 'none';
  const chat = document.getElementById('chatMessages');
  if (chat) chat.innerHTML = '';
  const chatDock = document.getElementById('chatDock');
  if (chatDock) chatDock.classList.remove('open');
  const dot = document.getElementById('chatUnreadDot');
  if (dot) dot.style.display = 'none';

  showScreen('landing');
}

// ─── Socket Events ──────────────────────────────────────────
socket.on('connect', () => {
  myId = socket.id;
  setConnectionStatus('online', 'Live');

  // Run any queued create/join action triggered while server was waking up
  if (pendingAction) {
    const act = pendingAction;
    pendingAction = null;
    if (act.type === 'create') {
      socket.emit('createRoom', {
        playerName: act.name,
        persistentId: localPlayer.id,
        avatar: localPlayer.avatar
      });
    } else if (act.type === 'join') {
      socket.emit('joinRoom', {
        roomCode: act.code,
        playerName: act.name,
        persistentId: localPlayer.id,
        avatar: localPlayer.avatar
      });
    }
    return;
  }

  // Automatically restore seat if player accidentally refreshed/closed the tab or dropped connection
  if (currentRoom) {
    socket.emit('joinRoom', {
      roomCode: currentRoom,
      playerName: localPlayer.name || getChosenName(),
      persistentId: localPlayer.id,
      avatar: localPlayer.avatar,
      autoRejoin: true
    });
  } else {
    tryAutoRejoin();
  }
});

socket.on('rejoinFailed', () => {
  saveActiveRoom(null);
});

socket.on('disconnect', () => {
  setConnectionStatus('offline', 'Reconnecting');
});

socket.on('connect_error', () => {
  setConnectionStatus('connecting', 'Waking up...');
});

socket.on('roomCreated', (data) => {
  currentRoom = data.roomCode;
  saveActiveRoom(currentRoom);
  hostId = data.hostId || myId;
  isHost = true;
  players = data.players;
  fastMode = !!data.fastMode;
  teamMode = !!data.teamMode;
  isGameActive = false;

  const errEl = document.getElementById('landingError');
  if (errEl) errEl.textContent = '';

  updateLobbyHeader();
  renderLobbyPlayers();
  showScreen('lobby');
  playSound('pop');
});

socket.on('roomJoined', (data) => {
  currentRoom = data.roomCode;
  saveActiveRoom(currentRoom);
  hostId = data.hostId || null;
  isHost = hostId === myId;
  players = data.players;
  fastMode = !!data.fastMode;
  teamMode = !!data.teamMode;

  const errEl = document.getElementById('landingError');
  if (errEl) errEl.textContent = '';

  updateLobbyHeader();
  renderLobbyPlayers();
  if (data.reconnected) {
    showToast(data.gameStarted ? 'Reconnected to the game!' : 'Reconnected to the room!');
    // Avoid flashing the lobby when reconnecting into an already-started game
    if (!data.gameStarted && !isGameActive) showScreen('lobby');
  } else {
    showScreen('lobby');
  }
  playSound('pop');
});

socket.on('roomSettingsUpdated', (data) => {
  fastMode = !!data.fastMode;
  teamMode = !!data.teamMode;
  updateLobbyHeader();
  renderLobbyPlayers();
  playSound('pop');
});

socket.on('playerJoined', (data) => {
  players = data.players;
  renderLobbyPlayers();
  playSound('pop');
});

socket.on('playerLeft', (data) => {
  players = data.players;
  if (data.hostId) {
    hostId = data.hostId;
    isHost = hostId === myId;
  }
  updateLobbyHeader();
  renderLobbyPlayers();
  showToast(`${data.leftPlayer} left the room`);
});

socket.on('playerDisconnected', (data) => {
  players = data.players;
  renderGamePlayers();
  addChatMessage('System', `${data.playerName} disconnected (can rejoin)`, '#64748b', true);
});

socket.on('playerReconnected', (data) => {
  players = data.players;
  renderGamePlayers();
  addChatMessage('System', `${data.playerName} reconnected!`, '#15803d', true);
});

socket.on('gameStarted', (data) => {
  clearTransientTimers();
  players = data.players;
  tokens = data.tokens;
  currentPlayerIndex = data.currentPlayerIndex;
  fastMode = !!data.fastMode;
  teamMode = !!data.teamMode;
  pinCount = data.pinCount || (fastMode ? 2 : 4);
  controlledColor = data.controlledColor || players[currentPlayerIndex]?.color || null;
  diceValue = data.diceValue || null;
  diceRolled = !!data.diceRolled;
  validMoves = [];
  activePawnHop = null;
  capturedPinFlights.length = 0;
  isGameActive = true;
  landingRipples.length = 0;
  particles.length = 0;
  stopConfetti();

  const btnRematch = document.getElementById('btnRematch');
  if (btnRematch) { btnRematch.disabled = false; btnRematch.textContent = '🔄 Rematch'; }
  const rematchStatus = document.getElementById('rematchStatus');
  if (rematchStatus) rematchStatus.textContent = '';

  document.getElementById('gameRoomCode').textContent = currentRoom;
  document.getElementById('gameOverOverlay').style.display = 'none';
  renderDicePips(diceValue || 1);

  initCanvas();
  renderGamePlayers();
  updateTurnUI();
  showScreen('game');
  requestAnimationFrame(syncTimerRingSize);
  playSound('pinHome');

  if (data.reconnected) {
    addChatMessage('System', 'Game restored!', '#15803d', true);
  }
});

socket.on('rematchUpdate', (data) => {
  const el = document.getElementById('rematchStatus');
  if (el) {
    el.textContent = `${data.readyCount}/${data.neededCount} ready for rematch`;
  }
});

socket.on('turnTimerStart', (data) => {
  startClientTurnTimer(data.duration, data.phase, data.playerColor, data.playerId, data.playerName);
});

socket.on('autoActionTriggered', (data) => {
  setMessage(data.message);
  showToast(data.message, 1800);
});

socket.on('diceRolled', (data) => {
  if (rollAckTimeout) { clearTimeout(rollAckTimeout); rollAckTimeout = null; }
  diceValue = data.diceValue;
  diceRolled = true;
  animateDiceRoll(diceValue);
  playSound('dice');
  if (data.playerId !== myId) {
    // Subtle haptic cue for opponents rolling; local roller already got immediate strong rattle on tap
    haptic(25);
  } else if (diceValue === 6) {
    if (sixHapticTimeout) clearTimeout(sixHapticTimeout);
    sixHapticTimeout = setTimeout(() => { sixHapticTimeout = null; hapticEvent('six'); }, 440);
  }
  updateTurnUI();

  const roller = players.find(p => p.id === data.playerId);
  const name = roller ? (roller.id === myId ? 'You' : roller.name) : data.playerColor;
  setMessage(`${name} rolled a ${diceValue}!`);
});

socket.on('validMoves', (data) => {
  validMoves = data.moves || [];
  if (data.controlledColor) controlledColor = data.controlledColor;
  if (autoMoveTimeout) { clearTimeout(autoMoveTimeout); autoMoveTimeout = null; }

  if (data.autoMove && validMoves.length >= 1) {
    setMessage(`Rolled ${diceValue} — moving automatically...`);
    autoMoveTimeout = setTimeout(() => {
      if (validMoves.length >= 1 && isMyTurn) {
        socket.emit('moveToken', { tokenIndex: validMoves[0].tokenIndex });
        validMoves = [];
      }
    }, 480);
  } else {
    setMessage(`Rolled ${diceValue}! Tap a glowing pin.`);
  }
});

socket.on('tokenMoved', (data) => {
  if (autoMoveTimeout) { clearTimeout(autoMoveTimeout); autoMoveTimeout = null; }
  startBoxByBoxHop(data);
});

socket.on('tokenCaptured', (data) => {
  const msg = `${data.byName} captured ${data.capturedName}'s piece!`;
  addChatMessage('Game', msg, COLORS[data.byColor]?.dark || '#0f172a', true);
  showToast(`💥 ${msg}`, 2200);
});

socket.on('playerFinished', (data) => {
  const msg = data.helpingTeammate
    ? `${data.playerName} finished — now helping teammate!`
    : `${data.playerName} finished ${['1st', '2nd', '3rd', '4th'][data.rank - 1] || `${data.rank}th`}!`;
  addChatMessage('Game', msg, COLORS[data.playerColor]?.dark || '#0f172a', true);
  showToast(`🏁 ${msg}`, 2600);
  playSound('pinHome');
});

socket.on('extraTurn', (data) => {
  setMessage(data.reason);
  const isMe = players[currentPlayerIndex]?.id === myId;
  if (isMe) showToast(data.reason, 1800);
});

socket.on('turnChanged', (data) => {
  if (rollAckTimeout) { clearTimeout(rollAckTimeout); rollAckTimeout = null; }
  if (autoMoveTimeout) { clearTimeout(autoMoveTimeout); autoMoveTimeout = null; }
  if (diceAnimTimeout) {
    clearTimeout(diceAnimTimeout);
    diceAnimTimeout = null;
    const die = document.getElementById('diceDisplay');
    if (die) die.classList.remove('rolling');
  }
  // Ensure no stale hop animation stays locked when the next turn starts
  if (activePawnHop) finishActiveHop();
  const wasMyTurn = isMyTurn;
  currentPlayerIndex = data.currentPlayerIndex;
  controlledColor = data.controlledColor || players[currentPlayerIndex]?.color || null;
  diceRolled = false;
  diceValue = null;
  validMoves = [];
  updateTurnUI();
  renderGamePlayers();
  if (isMyTurn && !wasMyTurn) {
    hapticEvent('turn');
  }
});

socket.on('turnLost', (data) => {
  setMessage(data.reason);
  showToast(`${data.playerName}: ${data.reason}`, 2400);
});

socket.on('noMoves', (data) => {
  setMessage(`No moves for ${data.playerName}.`);
});

socket.on('gameOver', (data) => {
  isGameActive = false;
  saveActiveRoom(null);
  stopClientTurnTimer();
  clearTransientTimers();
  if (activePawnHop) {
    activePawnHop = null;
  }
  hapticEvent('win');
  showGameOver(data);
  playSound('win');
});

socket.on('chatMessage', (data) => {
  const colorHex = COLORS[data.playerColor]?.dark || '#0f172a';
  const trimmed = (data.message || '').trim();
  if (EMOJI_SOUND_MAP[trimmed]) {
    playSound(EMOJI_SOUND_MAP[trimmed]);
    spawnFloatingEmoji(trimmed);
  }
  addChatMessage(data.playerName, data.message, colorHex, false, data.avatar);
});

socket.on('error', (data) => {
  showError(data.message);
  if (isGameActive) showToast(data.message, 2200);
});

// ─── UI Rendering ───────────────────────────────────────────
function updateLobbyHeader() {
  const codeEl = document.getElementById('lobbyRoomCode');
  if (codeEl) codeEl.textContent = currentRoom || '---';

  const hostControls = document.getElementById('hostControls');
  const waitingMsg = document.getElementById('waitingMsg');
  if (hostControls) hostControls.style.display = isHost ? 'flex' : 'none';
  if (waitingMsg) waitingMsg.style.display = isHost ? 'none' : 'block';

  const fastBtn = document.getElementById('toggleFastMode');
  const teamBtn = document.getElementById('toggleTeamMode');
  if (fastBtn) {
    fastBtn.classList.toggle('active', fastMode);
    fastBtn.disabled = !isHost;
  }
  if (teamBtn) {
    teamBtn.classList.toggle('active', teamMode);
    teamBtn.disabled = !isHost;
  }
}

function renderLobbyPlayers() {
  const list = document.getElementById('playerList');
  const count = document.getElementById('playerCount');
  if (count) count.textContent = players.length;
  if (!list) return;

  list.innerHTML = players.map(p => {
    const isMe = p.id === myId;
    const clr = COLORS[p.color] || COLORS.red;
    const team = TEAM_MAP[p.color] || 'A';
    const teamTag = teamMode ? `<span class="team-badge team-${team}">Team ${team}</span>` : '';
    const badge = p.id === hostId ? 'Host' : (p.isBot ? 'Bot' : (isMe ? 'You' : clr.name));

    return `
      <div class="lobby-player-item ${isMe ? 'is-me' : ''}">
        <div class="lp-left">
          <div class="lp-avatar" style="background:${clr.hex};">${escapeHtml(p.avatar || '😎')}</div>
          <div class="lp-info">
            <span class="lp-name">${escapeHtml(p.name)}${isMe ? ' (You)' : ''}${teamTag}</span>
            <span class="lp-color" style="color:${clr.dark};">${clr.name}</span>
          </div>
        </div>
        <span class="lp-tag">${badge}</span>
      </div>
    `;
  }).join('');

  const addBtn = document.getElementById('btnAddBot');
  const remBtn = document.getElementById('btnRemoveBot');
  const startBtn = document.getElementById('btnStart');
  const hasBot = players.some(p => p.isBot);
  if (addBtn) addBtn.disabled = players.length >= 4;
  if (remBtn) remBtn.disabled = !hasBot;
  if (startBtn) startBtn.disabled = teamMode ? players.length !== 4 : players.length < 2;
}

function updateTurnUI() {
  const cur = players[currentPlayerIndex];
  if (!cur) return;

  const me = getMyPlayer();
  isMyTurn = Boolean(me && cur.id === me.id);
  const activeColor = controlledColor || cur.color;
  const clr = COLORS[activeColor] || COLORS.red;
  const helpingMate = teamMode && activeColor !== cur.color;
  const matePlayer = helpingMate ? getPlayerByColor(activeColor) : null;

  const turnText = document.getElementById('turnText');
  const turnDot = document.getElementById('turnDot');
  const die = document.getElementById('diceDisplay');

  if (turnDot) turnDot.style.background = clr.hex;
  if (turnText) {
    if (isMyTurn) {
      turnText.textContent = matePlayer ? `Your Turn (${matePlayer.name})` : 'Your Turn!';
    } else {
      turnText.textContent = matePlayer ? `${cur.name} (${matePlayer.name})` : `${cur.name}'s Turn`;
    }
    const isDarkTheme = currentTheme === 'midnight';
    turnText.style.color = isMyTurn ? (isDarkTheme ? clr.bright : clr.dark) : (isDarkTheme ? '#f1f5f9' : '#0f172a');
  }

  if (die) {
    const canRoll = isMyTurn && !diceRolled && !activePawnHop;
    die.style.background = `linear-gradient(145deg, ${clr.hex}, ${clr.dark})`;
    die.disabled = !canRoll;
    die.classList.toggle('my-turn-ready', canRoll);
    die.style.boxShadow = canRoll
      ? `0 12px 28px ${clr.hex}66, inset 0 2px 4px rgba(255,255,255,0.42)`
      : '0 8px 18px rgba(15,23,42,0.16), inset 0 2px 4px rgba(255,255,255,0.28)';
  }
}

function renderGamePlayers() {
  const list = document.getElementById('gamePlayerList');
  if (!list) return;

  list.innerHTML = players.map(p => {
    const isCur = players[currentPlayerIndex]?.id === p.id;
    const clr = COLORS[p.color] || COLORS.red;
    const toks = tokens[p.color] || [];
    const fin = toks.filter(t => t.state === 'finished').length;
    const total = toks.length || pinCount;
    const team = TEAM_MAP[p.color] || 'A';
    const teamTag = teamMode ? `<span class="team-badge team-${team}">${team}</span>` : '';
    const borderStyle = isCur ? `border-color:${clr.hex};` : '';
    const opacityStyle = p.disconnected ? 'opacity:0.45;' : '';

    return `
      <div class="gp-item ${isCur ? 'active-turn' : ''}" style="${borderStyle}${opacityStyle}">
        <div class="gp-left">
          <div class="gp-avatar" style="background:${clr.hex};">${escapeHtml(p.avatar || '😎')}</div>
          <span class="gp-name">${escapeHtml(p.name)}${teamTag}${p.disconnected ? ' (off)' : ''}</span>
        </div>
        <span class="gp-score">${fin}/${total}</span>
      </div>
    `;
  }).join('');
}

function addChatMessage(author, message, color, isSystem = false, avatar = '') {
  const list = document.getElementById('chatMessages');
  if (!list) return;

  const el = document.createElement('div');
  el.className = `chat-msg ${isSystem ? 'system' : ''}`;
  if (isSystem) {
    el.textContent = message;
  } else {
    el.innerHTML = `<strong style="color:${color};">${escapeHtml(avatar ? avatar + ' ' : '')}${escapeHtml(author)}:</strong> ${escapeHtml(message)}`;
  }
  list.appendChild(el);
  list.scrollTop = list.scrollHeight;

  // Show unread indicator if mobile chat is collapsed
  const dock = document.getElementById('chatDock');
  const dot = document.getElementById('chatUnreadDot');
  if (!isSystem && dock && dot && window.innerWidth <= 900 && !dock.classList.contains('open')) {
    dot.style.display = 'inline-block';
  }
}

function animateDiceRoll(val) {
  const die = document.getElementById('diceDisplay');
  if (!die) return;
  die.classList.remove('rolling');
  void die.offsetWidth; // restart CSS animation cleanly
  die.classList.add('rolling');

  if (diceAnimTimeout) clearTimeout(diceAnimTimeout);
  diceAnimTimeout = setTimeout(() => {
    renderDicePips(val);
    die.classList.remove('rolling');
  }, 460);
}

function renderDicePips(val) {
  const container = document.getElementById('dicePips');
  if (!container) return;
  container.innerHTML = '';

  const layouts = {
    1: [[2, 2]],
    2: [[1, 1], [3, 3]],
    3: [[1, 1], [2, 2], [3, 3]],
    4: [[1, 1], [1, 3], [3, 1], [3, 3]],
    5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
    6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]]
  };

  (layouts[val] || layouts[1]).forEach(([r, c]) => {
    const pip = document.createElement('span');
    pip.className = 'pip';
    pip.style.gridRow = r;
    pip.style.gridColumn = c;
    container.appendChild(pip);
  });
}

function showGameOver(data) {
  const overlay = document.getElementById('gameOverOverlay');
  const heading = document.getElementById('gameOverHeading');
  const sub = document.getElementById('gameOverSub');
  const results = document.getElementById('gameOverResults');
  const btnRematch = document.getElementById('btnRematch');
  const rematchStatus = document.getElementById('rematchStatus');
  if (!overlay || !results) return;

  if (btnRematch) { btnRematch.disabled = false; btnRematch.textContent = '🔄 Rematch'; }
  if (rematchStatus) rematchStatus.textContent = '';

  const summary = data.summary || [];
  if (data.teamMode && data.winningNames) {
    if (heading) heading.textContent = `${data.winningNames} Win!`;
    if (sub) sub.textContent = `Team ${data.winningTeam} conquered the board!`;
  } else {
    const winner = summary[0];
    if (heading && winner) heading.textContent = `${winner.name} Wins!`;
    if (sub) sub.textContent = 'Great match, everyone!';
  }

  const medals = ['🥇', '🥈', '🥉', '4th'];
  results.innerHTML = summary.map((r) => {
    const clr = COLORS[r.color] || COLORS.red;
    const total = r.totalPins || pinCount;
    const medal = data.teamMode ? (r.rank === 1 ? '🏆' : '—') : (medals[r.rank - 1] || `${r.rank}th`);
    const teamTag = data.teamMode ? `<span class="team-badge team-${r.team}">Team ${r.team}</span>` : '';
    return `
      <div class="result-item ${r.rank === 1 ? 'rank-1' : ''}">
        <div class="result-left">
          <div class="result-avatar" style="background:${clr.hex};">${escapeHtml(r.avatar || '😎')}</div>
          <div>
            <div class="result-name">${escapeHtml(r.name)}${teamTag}</div>
            <div class="result-meta">${r.finished || 0}/${total} home · ${r.captures || 0} captures · ${r.sixes || 0} sixes</div>
          </div>
        </div>
        <span class="result-rank">${medal}</span>
      </div>
    `;
  }).join('');

  overlay.style.display = 'flex';
  addCelebrationParticles(boardPx / 2, boardPx / 2, 42);
  launchConfetti();
}

function launchConfetti() {
  const c = document.getElementById('confettiCanvas');
  if (!c) return;
  const ctxC = c.getContext('2d');
  c.style.display = 'block';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  c.width = w * dpr;
  c.height = h * dpr;
  ctxC.setTransform(dpr, 0, 0, dpr, 0, 0);

  const palette = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
  confettiPieces = Array.from({ length: 110 }, () => ({
    x: Math.random() * w,
    y: -20 - Math.random() * h * 0.6,
    vx: (Math.random() - 0.5) * 3.5,
    vy: 2.5 + Math.random() * 4.5,
    size: 6 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.2,
    color: palette[Math.floor(Math.random() * palette.length)]
  }));

  if (confettiAnimId) cancelAnimationFrame(confettiAnimId);
  const start = Date.now();
  function tick() {
    ctxC.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of confettiPieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      if (p.y < h + 24) alive = true;
      ctxC.save();
      ctxC.translate(p.x, p.y);
      ctxC.rotate(p.rot);
      ctxC.fillStyle = p.color;
      ctxC.fillRect(-p.size / 2, -p.size / 4, p.size, p.size * 0.55);
      ctxC.restore();
    }
    if (alive && Date.now() - start < 4500) {
      confettiAnimId = requestAnimationFrame(tick);
    } else {
      stopConfetti();
    }
  }
  confettiAnimId = requestAnimationFrame(tick);
}

function stopConfetti() {
  if (confettiAnimId) {
    cancelAnimationFrame(confettiAnimId);
    confettiAnimId = null;
  }
  const c = document.getElementById('confettiCanvas');
  if (c) c.style.display = 'none';
}

function triggerBoardShake() {
  const frame = document.getElementById('boardFrame');
  if (!frame) return;
  frame.classList.remove('board-shake');
  void frame.offsetWidth;
  frame.classList.add('board-shake');
}

// ═══════════════════════════════════════════════════════════
//  CANVAS RENDERER — Crisp Clean Board, Upright Names & Hops
// ═══════════════════════════════════════════════════════════

let canvas, ctx;
let loopStarted = false;
const boardPx = 600;
const cellSize = boardPx / 15;

function initCanvas() {
  canvas = document.getElementById('boardCanvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = boardPx * dpr;
  canvas.height = boardPx * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (!loopStarted) {
    loopStarted = true;
    requestAnimationFrame(gameLoop);
  }
}

function gameLoop() {
  if (ctx && isGameActive) {
    const now = Date.now();
    const myColor = getMyPlayer()?.color;
    currentRotationAngle = getBoardRotationAngle(myColor);

    ctx.clearRect(0, 0, boardPx, boardPx);

    ctx.save();
    ctx.translate(boardPx / 2, boardPx / 2);
    ctx.rotate(currentRotationAngle);
    ctx.translate(-boardPx / 2, -boardPx / 2);

    drawBoard();
    drawAllPawns(now);
    updateAndDrawActiveHop(now);
    updateAndDrawCapturedFlights(now);
    updateAndDrawLandingRipples(now);
    updateAndDrawParticles();

    ctx.restore();
  }
  requestAnimationFrame(gameLoop);
}

// ─── Box-by-Box Hopping Animation ───────────────────────────
function buildMoveWaypoints(playerColor, prevToken, move) {
  const cs = cellSize;
  const cfg = PLAYER_CONFIG[playerColor];
  const waypoints = [];
  if (!prevToken) return waypoints;

  if (move.type === 'enter') {
    const [c, r] = TRACK[move.targetTrackPos];
    waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
  } else if (move.type === 'move') {
    const steps = (move.targetTrackPos - prevToken.trackPos + 52) % 52;
    for (let s = 1; s <= steps; s++) {
      const [c, r] = TRACK[(prevToken.trackPos + s) % 52];
      waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
    }
  } else if (move.type === 'enterHome') {
    const stepsToEntry = (cfg.homeEntryPos - prevToken.trackPos + 52) % 52;
    for (let s = 1; s <= stepsToEntry; s++) {
      const [c, r] = TRACK[(prevToken.trackPos + s) % 52];
      waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
    }
    for (let h = 0; h <= move.homePos; h++) {
      const [c, r] = HOME_PATHS[playerColor][h];
      waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
    }
  } else if (move.type === 'homeMove') {
    for (let h = prevToken.homePos + 1; h <= move.homePos; h++) {
      const [c, r] = HOME_PATHS[playerColor][h];
      waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
    }
  } else if (move.type === 'finish') {
    if (prevToken.state === 'active') {
      const stepsToEntry = (cfg.homeEntryPos - prevToken.trackPos + 52) % 52;
      for (let s = 1; s <= stepsToEntry; s++) {
        const [c, r] = TRACK[(prevToken.trackPos + s) % 52];
        waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
      }
      for (let h = 0; h <= 4; h++) {
        const [c, r] = HOME_PATHS[playerColor][h];
        waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
      }
    } else if (prevToken.state === 'homeColumn') {
      for (let h = prevToken.homePos + 1; h <= 4; h++) {
        const [c, r] = HOME_PATHS[playerColor][h];
        waypoints.push({ x: c * cs + cs / 2, y: r * cs + cs / 2 });
      }
    }
    waypoints.push({ x: 7.5 * cs, y: 7.5 * cs });
  }

  return waypoints;
}

function startBoxByBoxHop(data) {
  if (activePawnHop) finishActiveHop();

  const prevTok = tokens[data.playerColor]?.[data.move.tokenIndex];
  const waypoints = buildMoveWaypoints(data.playerColor, prevTok, data.move);

  validMoves = [];
  diceRolled = false;
  diceValue = null;
  updateTurnUI();

  if (waypoints.length > 0 && prevTok) {
    const cs = cellSize;
    let startX, startY;
    if (prevTok.state === 'home') {
      const b = getBaseDockCoords(data.playerColor, data.move.tokenIndex);
      startX = b[0] * cs;
      startY = b[1] * cs;
    } else if (prevTok.state === 'active') {
      const [c, r] = TRACK[prevTok.trackPos];
      startX = c * cs + cs / 2;
      startY = r * cs + cs / 2;
    } else if (prevTok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[data.playerColor][prevTok.homePos];
      startX = c * cs + cs / 2;
      startY = r * cs + cs / 2;
    } else {
      startX = waypoints[0].x;
      startY = waypoints[0].y;
    }

    const hopObj = {
      color: data.playerColor,
      tokenIndex: data.move.tokenIndex,
      waypoints,
      currentStepIndex: 0,
      startX,
      startY,
      stepStartTime: Date.now(),
      createdAt: Date.now(),
      stepDuration: 145,
      finalTokens: data.tokens,
      captured: data.captured,
      tokenFinished: data.tokenFinished
    };
    activePawnHop = hopObj;

    // Hard wall-clock safety net so a throttled/backgrounded tab can NEVER freeze the die
    if (hopSafetyTimeout) clearTimeout(hopSafetyTimeout);
    const maxMs = Math.max(450, waypoints.length * 160 + 450);
    hopSafetyTimeout = setTimeout(() => {
      if (activePawnHop === hopObj) finishActiveHop();
    }, maxMs);
  } else {
    tokens = data.tokens;
    playSound('hop');
    if (data.captured) playSound('capture');
    updateTurnUI();
    renderGamePlayers();
  }
}

function updateAndDrawActiveHop(now) {
  if (!activePawnHop) return;
  const ah = activePawnHop;
  const rawT = Math.max(0, Math.min(1, (now - ah.stepStartTime) / ah.stepDuration));
  // Smooth ease for crisp box-to-box hop
  const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

  const target = ah.waypoints[ah.currentStepIndex];
  if (!target) {
    finishActiveHop();
    return;
  }

  const curX = ah.startX + (target.x - ah.startX) * t;
  const curY = ah.startY + (target.y - ah.startY) * t;

  // Lift straight "up" in screen space regardless of board rotation
  const arc = Math.sin(rawT * Math.PI);
  const liftPx = arc * 18;
  const cos = Math.cos(-currentRotationAngle);
  const sin = Math.sin(-currentRotationAngle);
  const liftX = sin * liftPx;
  const liftY = -cos * liftPx;
  const hopScale = 1 + 0.16 * arc;

  // Ground shadow
  const shadowScale = Math.max(0.55, 1 - 0.35 * arc);
  ctx.save();
  ctx.beginPath();
  ctx.arc(curX, curY, cellSize * 0.34 * shadowScale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.fill();
  ctx.restore();

  drawPiece(curX + liftX, curY + liftY, ah.color, ah.tokenIndex + 1, false, hopScale, now);

  if (rawT >= 1) {
    hapticEvent('hop');
    playSound('hop');
    addLandingRipple(target.x, target.y, ah.color);
    ah.currentStepIndex++;
    if (ah.currentStepIndex < ah.waypoints.length) {
      ah.startX = target.x;
      ah.startY = target.y;
      ah.stepStartTime = now;
    } else {
      finishActiveHop();
    }
  }
}

function finishActiveHop() {
  if (hopSafetyTimeout) { clearTimeout(hopSafetyTimeout); hopSafetyTimeout = null; }
  if (!activePawnHop) return;
  const ah = activePawnHop;
  tokens = ah.finalTokens;

  if (ah.captured) {
    hapticEvent('capture');
    playSound('capture');
    triggerBoardShake();
    const finalWp = ah.waypoints[ah.waypoints.length - 1];
    if (finalWp) {
      addCaptureParticles(finalWp.x, finalWp.y);
      // Fly the captured pin smoothly back to its home dock
      const [dc, dr] = getBaseDockCoords(ah.captured.color, ah.captured.tokenIndex);
      capturedPinFlights.push({
        color: ah.captured.color,
        tokenIndex: ah.captured.tokenIndex,
        startX: finalWp.x,
        startY: finalWp.y,
        endX: dc * cellSize,
        endY: dr * cellSize,
        startTime: Date.now(),
        duration: 420
      });
    }
  }
  if (ah.tokenFinished) {
    hapticEvent('finish');
    playSound('pinHome');
    addCelebrationParticles(7.5 * cellSize, 7.5 * cellSize, 28);
  }

  activePawnHop = null;
  updateTurnUI();
  renderGamePlayers();
}

function updateAndDrawCapturedFlights(now) {
  for (let i = capturedPinFlights.length - 1; i >= 0; i--) {
    const f = capturedPinFlights[i];
    const t = Math.min(1, (now - f.startTime) / f.duration);
    if (t >= 1) {
      capturedPinFlights.splice(i, 1);
      continue;
    }
    const ease = 1 - Math.pow(1 - t, 3);
    const x = f.startX + (f.endX - f.startX) * ease;
    const y = f.startY + (f.endY - f.startY) * ease;
    const arc = Math.sin(t * Math.PI);
    const lift = arc * 36;
    const cos = Math.cos(-currentRotationAngle);
    const sin = Math.sin(-currentRotationAngle);
    drawPiece(x + sin * lift, y - cos * lift, f.color, f.tokenIndex + 1, false, 1 + 0.25 * arc, now);
  }
}

// ─── Board Drawing ──────────────────────────────────────────
function drawBoard() {
  const th = THEMES[currentTheme] || THEMES.classic;
  ctx.fillStyle = th.boardBg;
  ctx.fillRect(0, 0, boardPx, boardPx);

  drawPlayerBase(0, 0, 6, 6, 'red');
  drawPlayerBase(9, 0, 6, 6, 'green');
  drawPlayerBase(9, 9, 6, 6, 'yellow');
  drawPlayerBase(0, 9, 6, 6, 'blue');

  for (let i = 0; i < 52; i++) {
    const [c, r] = TRACK[i];
    drawTrackTile(c, r, i);
  }

  for (const clr of COLOR_ORDER) {
    HOME_PATHS[clr].forEach(([c, r], idx) => drawHomePathTile(c, r, clr, idx));
  }

  drawCenterTriangles();

  // Crisp subtle outer border
  ctx.strokeStyle = th.outerStroke;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, boardPx - 2, boardPx - 2);
}

function drawPlayerBase(col, row, w, h, clr) {
  const cs = cellSize;
  const x = col * cs, y = row * cs, bw = w * cs, bh = h * cs;
  const ci = COLORS[clr];
  const th = THEMES[currentTheme] || THEMES.classic;

  ctx.fillStyle = ci.hex;
  ctx.fillRect(x, y, bw, bh);

  // Clean themed rounded inner tray
  const pad = cs * 0.88;
  const plateX = x + pad, plateY = y + pad;
  const plateW = bw - pad * 2, plateH = bh - pad * 2;
  ctx.save();
  ctx.fillStyle = th.plateBg;
  ctx.beginPath();
  roundRectPath(plateX, plateY, plateW, plateH, 20);
  ctx.fill();
  ctx.restore();

  // Clean recessed piece docks (2 in Fast Mode, 4 in Classic)
  const dockList = fastMode ? [getBaseDockCoords(clr, 0), getBaseDockCoords(clr, 1)] : HOME_BASES[clr];
  dockList.forEach(([bc, br]) => {
    const bx = bc * cs, by = br * cs;
    const rad = cs * 0.43;

    ctx.beginPath();
    ctx.arc(bx, by, rad, 0, Math.PI * 2);
    ctx.fillStyle = currentTheme === 'midnight' ? ci.hex + '26' : ci.soft;
    ctx.fill();
    ctx.strokeStyle = currentTheme === 'midnight' ? ci.hex + '88' : ci.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle inner bevel ring for recessed tray feel
    ctx.beginPath();
    ctx.arc(bx, by, rad * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = th.dockInner;
    ctx.fill();
    ctx.strokeStyle = ci.hex + '28';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });

  // Upright player name badge positioned at the outer top/bottom edge in screen space
  const p = getPlayerByColor(clr);
  if (p) {
    const isMe = p.id === myId;
    const baseCx = x + bw / 2;
    const baseCy = y + bh / 2;

    // Determine if this base is on the top half or bottom half of the rotated screen
    const dx = baseCx - boardPx / 2;
    const dy = baseCy - boardPx / 2;
    const cosR = Math.cos(currentRotationAngle);
    const sinR = Math.sin(currentRotationAngle);
    const screenCx = boardPx / 2 + (dx * cosR - dy * sinR);
    const screenCy = boardPx / 2 + (dx * sinR + dy * cosR);

    const isTopHalf = screenCy < boardPx / 2;
    const targetScreenX = screenCx;
    const targetScreenY = screenCy + (isTopHalf ? -(bh / 2 - 18) : (bh / 2 - 18));

    // Convert badge center back to unrotated canvas space
    const sdx = targetScreenX - boardPx / 2;
    const sdy = targetScreenY - boardPx / 2;
    const cosInv = Math.cos(-currentRotationAngle);
    const sinInv = Math.sin(-currentRotationAngle);
    const badgeX = boardPx / 2 + (sdx * cosInv - sdy * sinInv);
    const badgeY = boardPx / 2 + (sdx * sinInv + sdy * cosInv);

    const label = `${p.avatar || '😎'} ${p.name}`;

    ctx.save();
    ctx.translate(badgeX, badgeY);
    ctx.rotate(-currentRotationAngle);

    ctx.font = '700 12.5px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.max(70, Math.min(bw - 20, textW + 22));
    const pillH = 24;

    ctx.beginPath();
    roundRectPath(-pillW / 2, -pillH / 2, pillW, pillH, 12);
    ctx.fillStyle = isMe ? '#0f172a' : 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    if (isMe) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5, pillW - 14);
    ctx.restore();
  }
}

function drawTrackTile(col, row, idx) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  const isSafe = SAFE_POSITIONS.includes(idx);
  const startColor = START_TILE_COLOR[idx];
  const th = THEMES[currentTheme] || THEMES.classic;

  if (startColor) {
    ctx.fillStyle = currentTheme === 'midnight' ? COLORS[startColor].hex + '40' : COLORS[startColor].light;
  } else if (isSafe) {
    ctx.fillStyle = th.safeTileBg;
  } else {
    ctx.fillStyle = th.tileBg;
  }
  ctx.fillRect(x, y, cs, cs);

  ctx.strokeStyle = th.tileStroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

  if (isSafe) {
    ctx.save();
    ctx.translate(x + cs / 2, y + cs / 2);
    ctx.rotate(-currentRotationAngle);
    const starColor = startColor ? COLORS[startColor].hex : th.starColor;
    drawStar(0, 0, 5, cs * 0.27, cs * 0.12, starColor);
    ctx.restore();
  }
}

function drawHomePathTile(col, row, clr) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  ctx.fillStyle = COLORS[clr].hex;
  ctx.fillRect(x, y, cs, cs);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 0.6, y + 0.6, cs - 1.2, cs - 1.2);
}

function drawCenterTriangles() {
  const cs = cellSize;
  const cx = 7.5 * cs, cy = 7.5 * cs;
  const left = 6 * cs, right = 9 * cs, top = 6 * cs, bottom = 9 * cs;

  const tris = [
    { pts: [[left, top], [cx, cy], [left, bottom]], color: COLORS.red.hex },
    { pts: [[left, top], [cx, cy], [right, top]], color: COLORS.green.hex },
    { pts: [[right, top], [cx, cy], [right, bottom]], color: COLORS.yellow.hex },
    { pts: [[left, bottom], [cx, cy], [right, bottom]], color: COLORS.blue.hex }
  ];

  tris.forEach(({ pts, color }) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // Clean center finish emblem
  const th = THEMES[currentTheme] || THEMES.classic;
  ctx.beginPath();
  ctx.arc(cx, cy, cs * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = th.centerBg;
  ctx.fill();
  ctx.strokeStyle = th.centerStroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-currentRotationAngle);
  drawStar(0, 0, 5, cs * 0.28, cs * 0.13, '#f59e0b');
  ctx.restore();
}

function drawStar(cx, cy, spikes, outerR, innerR, color) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function roundRectPath(x, y, w, h, r) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

// ─── Piece Rendering & Stacking ─────────────────────────────
function getAllPawnsAtPosition(type, trackPos, homeColor, homePos) {
  const results = [];
  for (const clr of COLOR_ORDER) {
    const toks = tokens[clr];
    if (!toks) continue;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (activePawnHop && activePawnHop.color === clr && activePawnHop.tokenIndex === i) continue;

      if (type === 'track' && t.state === 'active' && t.trackPos === trackPos) {
        results.push({ color: clr, tokenIndex: i });
      } else if (type === 'homeColumn' && t.state === 'homeColumn' && clr === homeColor && t.homePos === homePos) {
        results.push({ color: clr, tokenIndex: i });
      }
    }
  }
  return results;
}

function getStackOffsets(count, idx) {
  if (count === 2) {
    return { scale: 0.74, ox: idx === 0 ? -7 : 7, oy: 0 };
  }
  if (count === 3) {
    const pts = [[0, -6.5], [-7, 5.5], [7, 5.5]];
    return { scale: 0.66, ox: pts[idx][0], oy: pts[idx][1] };
  }
  if (count >= 4) {
    return {
      scale: 0.62,
      ox: idx % 2 === 0 ? -7 : 7,
      oy: idx < 2 ? -7 : 7
    };
  }
  return { scale: 1, ox: 0, oy: 0 };
}

function drawAllPawns(now) {
  const cs = cellSize;
  const activeColor = controlledColor || getMyPlayer()?.color;
  const drawnTrack = new Set();
  const drawnHomeCol = new Set();

  for (const clr of COLOR_ORDER) {
    const toks = tokens[clr];
    if (!toks) continue;

    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i];
      if (tok.state === 'finished') continue;
      if (activePawnHop && activePawnHop.color === clr && activePawnHop.tokenIndex === i) continue;
      // Hide home pin while it's flying back after a capture
      if (capturedPinFlights.some(f => f.color === clr && f.tokenIndex === i)) continue;

      if (tok.state === 'home') {
        const [bc, br] = getBaseDockCoords(clr, i);
        const isSel = isMyTurn && clr === activeColor && validMoves.some(m => m.tokenIndex === i);
        drawPiece(bc * cs, br * cs, clr, i + 1, isSel, 1, now);
      } else if (tok.state === 'active') {
        const key = `t_${tok.trackPos}`;
        if (drawnTrack.has(key)) continue;
        drawnTrack.add(key);

        const group = getAllPawnsAtPosition('track', tok.trackPos, null, null);
        const [c, r] = TRACK[tok.trackPos];
        const cx = c * cs + cs / 2, cy = r * cs + cs / 2;

        group.forEach((g, idx) => {
          const { scale, ox, oy } = getStackOffsets(group.length, idx);
          const isSel = isMyTurn && g.color === activeColor && validMoves.some(m => m.tokenIndex === g.tokenIndex);
          drawPiece(cx + ox, cy + oy, g.color, g.tokenIndex + 1, isSel, scale, now);
        });
      } else if (tok.state === 'homeColumn') {
        const key = `hc_${clr}_${tok.homePos}`;
        if (drawnHomeCol.has(key)) continue;
        drawnHomeCol.add(key);

        const group = getAllPawnsAtPosition('homeColumn', null, clr, tok.homePos);
        const [c, r] = HOME_PATHS[clr][tok.homePos];
        const cx = c * cs + cs / 2, cy = r * cs + cs / 2;

        group.forEach((g, idx) => {
          const { scale, ox, oy } = getStackOffsets(group.length, idx);
          const isSel = isMyTurn && g.color === activeColor && validMoves.some(m => m.tokenIndex === g.tokenIndex);
          drawPiece(cx + ox, cy + oy, g.color, g.tokenIndex + 1, isSel, scale, now);
        });
      }
    }
  }
}

function drawPiece(x, y, clr, _num, isSelectable, scale, now) {
  const cs = cellSize;
  const s = cs * 0.42 * scale;
  const ci = COLORS[clr];

  let drawX = x, drawY = y;
  if (isSelectable) {
    const bob = Math.abs(Math.sin(now / 170)) * 4.5;
    const cos = Math.cos(-currentRotationAngle);
    const sin = Math.sin(-currentRotationAngle);
    drawX += sin * bob;
    drawY -= cos * bob;
  }

  ctx.save();
  // Translate to tile position and counter-rotate so the 3D pin is always upright
  ctx.translate(drawX, drawY);
  ctx.rotate(-currentRotationAngle);

  // Subtle vertical offset so the base sits centered on the tile dot
  const baseY = s * 0.36;

  // Pulsing selectable halo ring on the board surface
  if (isSelectable) {
    const pulse = (Math.sin(now / 145) + 1) / 2;
    ctx.beginPath();
    ctx.ellipse(0, baseY + 1, s * (1.05 + pulse * 0.25), s * (0.62 + pulse * 0.16), 0, 0, Math.PI * 2);
    ctx.fillStyle = `${ci.hex}${Math.round((0.22 + pulse * 0.24) * 255).toString(16).padStart(2, '0')}`;
    ctx.fill();
    ctx.strokeStyle = ci.dark;
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.stroke();
  }

  // Soft grounded contact shadow
  ctx.beginPath();
  ctx.ellipse(s * 0.08, baseY + s * 0.18, s * 0.86, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.fill();

  // 1. 3D Base Thickness Rim (bottom cylinder edge)
  const baseRx = s * 0.8;
  const baseRy = s * 0.38;
  const rimH = s * 0.22;

  ctx.beginPath();
  ctx.ellipse(0, baseY + rimH * 0.45, baseRx, baseRy, 0, 0, Math.PI);
  ctx.lineTo(-baseRx, baseY - rimH * 0.15);
  ctx.ellipse(0, baseY - rimH * 0.15, baseRx, baseRy, 0, Math.PI, 0, true);
  ctx.closePath();
  const rimGrad = ctx.createLinearGradient(-baseRx, 0, baseRx, 0);
  rimGrad.addColorStop(0, '#e2e8f0');
  rimGrad.addColorStop(0.32, '#ffffff');
  rimGrad.addColorStop(0.75, '#cbd5e1');
  rimGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // White crisp top base collar
  ctx.beginPath();
  ctx.ellipse(0, baseY - rimH * 0.15, baseRx, baseRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = Math.max(0.8, 1 * scale);
  ctx.stroke();

  // Colored inner base seat
  ctx.beginPath();
  ctx.ellipse(0, baseY - rimH * 0.22, baseRx * 0.78, baseRy * 0.72, 0, 0, Math.PI * 2);
  const seatGrad = ctx.createRadialGradient(-baseRx * 0.22, baseY - rimH * 0.35, 0.5, 0, baseY - rimH * 0.22, baseRx * 0.8);
  seatGrad.addColorStop(0, ci.bright);
  seatGrad.addColorStop(0.55, ci.hex);
  seatGrad.addColorStop(1, ci.deep);
  ctx.fillStyle = seatGrad;
  ctx.fill();

  // 2. Sculpted Tapered Pin Body (classic glossy Ludo pawn silhouette)
  const neckY = -s * 0.42;
  const neckW = s * 0.26;
  const skirtW = baseRx * 0.72;
  const skirtY = baseY - rimH * 0.22;

  ctx.beginPath();
  ctx.moveTo(-skirtW, skirtY);
  ctx.bezierCurveTo(-skirtW * 0.82, skirtY - s * 0.35, -neckW * 1.18, neckY + s * 0.35, -neckW, neckY);
  ctx.lineTo(neckW, neckY);
  ctx.bezierCurveTo(neckW * 1.18, neckY + s * 0.35, skirtW * 0.82, skirtY - s * 0.35, skirtW, skirtY);
  ctx.ellipse(0, skirtY, skirtW, baseRy * 0.56, 0, 0, Math.PI);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(-skirtW, 0, skirtW, 0);
  bodyGrad.addColorStop(0, ci.dark);
  bodyGrad.addColorStop(0.28, ci.bright);
  bodyGrad.addColorStop(0.55, ci.hex);
  bodyGrad.addColorStop(0.85, ci.dark);
  bodyGrad.addColorStop(1, ci.deep);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Subtle vertical specular streak on left side of body
  ctx.beginPath();
  ctx.moveTo(-skirtW * 0.45, skirtY - s * 0.08);
  ctx.quadraticCurveTo(-s * 0.26, neckY + s * 0.38, -neckW * 0.45, neckY + s * 0.06);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = Math.max(1.2, s * 0.14);
  ctx.lineCap = 'round';
  ctx.stroke();

  // 3. Subtle Neck Collar Ring
  ctx.beginPath();
  ctx.ellipse(0, neckY + s * 0.04, neckW * 1.24, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fillStyle = ci.deep;
  ctx.globalAlpha = 0.26;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 4. Glossy 3D Domed Head
  const headY = -s * 0.72;
  const headR = s * 0.48;

  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  const headGrad = ctx.createRadialGradient(-headR * 0.34, headY - headR * 0.34, headR * 0.08, 0, headY, headR * 1.05);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(0.22, ci.bright);
  headGrad.addColorStop(0.62, ci.hex);
  headGrad.addColorStop(0.92, ci.dark);
  headGrad.addColorStop(1, ci.deep);
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Subtle crisp outline on head for clarity over bright white tiles
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = Math.max(0.7, 0.9 * scale);
  ctx.stroke();

  // Glossy curved specular highlight on upper-left of head
  ctx.beginPath();
  ctx.ellipse(-headR * 0.34, headY - headR * 0.34, headR * 0.28, headR * 0.16, -Math.PI / 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();

  ctx.restore();
}

// ─── Ripples & Particles ────────────────────────────────────
function addLandingRipple(x, y, color) {
  landingRipples.push({ x, y, color, startTime: Date.now(), duration: 280 });
}

function updateAndDrawLandingRipples(now) {
  for (let i = landingRipples.length - 1; i >= 0; i--) {
    const r = landingRipples[i];
    const t = (now - r.startTime) / r.duration;
    if (t >= 1) { landingRipples.splice(i, 1); continue; }
    ctx.save();
    ctx.beginPath();
    ctx.arc(r.x, r.y, cellSize * (0.18 + t * 0.42), 0, Math.PI * 2);
    ctx.strokeStyle = COLORS[r.color]?.hex || '#4f46e5';
    ctx.globalAlpha = (1 - t) * 0.65;
    ctx.lineWidth = 2.5 * (1 - t * 0.4);
    ctx.stroke();
    ctx.restore();
  }
}

function addCaptureParticles(cx, cy) {
  const palette = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e'];
  for (let i = 0; i < 20; i++) {
    const angle = (Math.PI * 2 * i) / 20 + Math.random() * 0.25;
    const speed = 2.5 + Math.random() * 4.5;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: palette[i % palette.length],
      size: 2.5 + Math.random() * 3.5,
      alpha: 1
    });
  }
}

function addCelebrationParticles(cx, cy, count = 28) {
  const palette = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 6;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color: palette[i % palette.length],
      size: 3 + Math.random() * 4,
      alpha: 1
    });
  }
}

function updateAndDrawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.96;
    p.vy *= 0.96;
    p.alpha -= 0.025;
    if (p.alpha <= 0) { particles.splice(i, 1); continue; }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.alpha;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ─── Unified Pointer Hit Detection ──────────────────────────
function handleCanvasTap(clientX, clientY) {
  if (!isMyTurn || validMoves.length === 0 || activePawnHop || !canvas) return;
  const rect = canvas.getBoundingClientRect();
  const scale = boardPx / rect.width;
  const screenX = (clientX - rect.left) * scale;
  const screenY = (clientY - rect.top) * scale;

  const cx = boardPx / 2, cy = boardPx / 2;
  const dx = screenX - cx;
  const dy = screenY - cy;
  const cos = Math.cos(-currentRotationAngle);
  const sin = Math.sin(-currentRotationAngle);
  const mx = cx + (dx * cos - dy * sin);
  const my = cy + (dx * sin + dy * cos);

  const cs = cellSize;
  const activeColor = controlledColor || getMyPlayer()?.color;
  if (!activeColor || !tokens[activeColor]) return;

  let best = -1, minDist = Infinity;
  const hit = Math.max(cs * 0.95, 38);

  // Measure distance relative to each 3D pin's visual center (slightly above base in screen space)
  const liftOffsetX = sin * 8;
  const liftOffsetY = -cos * 8;

  for (const move of validMoves) {
    const ti = move.tokenIndex;
    const tok = tokens[activeColor][ti];
    if (!tok) continue;
    let px, py;
    if (tok.state === 'home') {
      [px, py] = getBaseDockCoords(activeColor, ti).map(v => v * cs);
    } else if (tok.state === 'active') {
      const [c, r] = TRACK[tok.trackPos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else if (tok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[activeColor][tok.homePos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else continue;

    const d = Math.hypot(mx - (px + liftOffsetX), my - (py + liftOffsetY));
    if (d < hit && d < minDist) {
      minDist = d;
      best = ti;
    }
  }

  if (best >= 0) {
    initAudio();
    hapticEvent('tap');
    socket.emit('moveToken', { tokenIndex: best });
    validMoves = [];
    setMessage('');
  }
}

// ─── Boot ───────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  loadLocalPrefs();
  renderDicePips(1);

  const c = document.getElementById('boardCanvas');
  if (c) {
    c.addEventListener('pointerdown', (e) => {
      handleCanvasTap(e.clientX, e.clientY);
    });
  }

  // Keep perimeter timer ring perfectly fitted on resize/orientation change
  const dock = document.getElementById('diceDock');
  if (dock && window.ResizeObserver) {
    new ResizeObserver(() => syncTimerRingSize()).observe(dock);
  } else {
    window.addEventListener('resize', syncTimerRingSize);
  }

  // Auto-fill room code from WhatsApp invite link (?room=123)
  const params = new URLSearchParams(window.location.search);
  const room = params.get('room');
  if (room && /^\d{3}$/.test(room.trim())) {
    const inp = document.getElementById('roomCodeInput');
    const joinRow = document.getElementById('joinRow');
    if (inp) inp.value = room.trim();
    if (joinRow) joinRow.classList.add('highlight-invite');
    showToast(`Invited to room ${room.trim()}! Enter your name and tap Join.`, 3800);
    const nameInput = document.getElementById('playerName');
    if (nameInput && !nameInput.value.trim()) nameInput.focus();
  }

  // Auto-rejoin and wake socket when returning from background tab/WhatsApp or regaining signal
  function handleAppResume() {
    if (!socket.connected) {
      socket.connect();
      return;
    }
    if (!currentRoom) {
      tryAutoRejoin();
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') handleAppResume();
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) handleAppResume(); });
  window.addEventListener('online', handleAppResume);

  // Register PWA service worker for home-screen install support
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // Close theme picker when clicking outside
  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('themePickerWrap');
    if (wrap && !wrap.contains(e.target)) closeThemeMenu();
  });
});
