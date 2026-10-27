// ═══════════════════════════════════════════════════════════
//  LUDO ROYALE – HIGH-DEFINITION 60FPS GAME ENGINE
// ═══════════════════════════════════════════════════════════

const socket = io();

// ─── Sound System (Synthesized Web Audio API) ─────────────────
let audioCtx = null;
let soundEnabled = true;

function initAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
}

function playSound(type) {
  if (!soundEnabled) return;
  try {
    initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    if (type === 'dice') {
      // Dice rattle
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.08);
      osc.frequency.exponentialRampToValueAtTime(190, t + 0.18);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.22);
      osc.start(t);
      osc.stop(t + 0.22);
    } else if (type === 'step') {
      // Token hop step
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(740, t + 0.06);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.08);
      osc.start(t);
      osc.stop(t + 0.08);
    } else if (type === 'capture') {
      // Impact crash
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(600, t);
      osc.frequency.exponentialRampToValueAtTime(90, t + 0.3);
      gain.gain.setValueAtTime(0.4, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.3);
      osc.start(t);
      osc.stop(t + 0.3);
    } else if (type === 'tick') {
      // Subtle countdown tick
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.04);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
      osc.start(t);
      osc.stop(t + 0.05);
    } else if (type === 'win') {
      // Victory fanfare
      const notes = [261.63, 329.63, 392.00, 523.25, 659.25];
      notes.forEach((freq, idx) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.connect(g);
        g.connect(audioCtx.destination);
        o.frequency.setValueAtTime(freq, t + idx * 0.1);
        g.gain.setValueAtTime(0.25, t + idx * 0.1);
        g.gain.exponentialRampToValueAtTime(0.01, t + idx * 0.1 + 0.25);
        o.start(t + idx * 0.1);
        o.stop(t + idx * 0.1 + 0.25);
      });
    }
  } catch (e) {}
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('soundToggleBtn').innerHTML = soundEnabled
    ? '<span class="btn-icon">🔊</span>'
    : '<span class="btn-icon">🔇</span>';
}

// ─── Colors & Board Coordinates ──────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#ff3344', light: '#ffe4e6', dark: '#be123c', border: '#fda4af', name: 'Ruby Red' },
  green:  { hex: '#10b981', light: '#d1fae5', dark: '#047857', border: '#6ee7b7', name: 'Emerald Green' },
  yellow: { hex: '#f59e0b', light: '#fef3c7', dark: '#b45309', border: '#fcd34d', name: 'Golden Amber' },
  blue:   { hex: '#3b82f6', light: '#dbeafe', dark: '#1d4ed8', border: '#93c5fd', name: 'Sapphire Blue' }
};

// 52-cell perimeter track on 15×15 grid [col, row]
const TRACK = [
  [1,6],[2,6],[3,6],[4,6],[5,6],                     // 0-4
  [6,5],[6,4],[6,3],[6,2],[6,1],[6,0],               // 5-10
  [7,0],[8,0],                                        // 11-12
  [8,1],[8,2],[8,3],[8,4],[8,5],                     // 13-17
  [9,6],[10,6],[11,6],[12,6],[13,6],[14,6],          // 18-23
  [14,7],[14,8],                                      // 24-25
  [13,8],[12,8],[11,8],[10,8],[9,8],                 // 26-30
  [8,9],[8,10],[8,11],[8,12],[8,13],[8,14],          // 31-36
  [7,14],[6,14],                                      // 37-38
  [6,13],[6,12],[6,11],[6,10],[6,9],                 // 39-43
  [5,8],[4,8],[3,8],[2,8],[1,8],[0,8],               // 44-49
  [0,7],[0,6]                                         // 50-51
];

// Home run paths (5 cells each, leading directly to center)
const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9]]
};

// Pedestals in home bases
const HOME_BASES = {
  red:    [[1.8, 1.8], [4.2, 1.8], [1.8, 4.2], [4.2, 4.2]],
  green:  [[10.8, 1.8], [13.2, 1.8], [10.8, 4.2], [13.2, 4.2]],
  yellow: [[10.8, 10.8], [13.2, 10.8], [10.8, 13.2], [13.2, 13.2]],
  blue:   [[1.8, 10.8], [4.2, 10.8], [1.8, 13.2], [4.2, 13.2]]
};

const SAFE_POSITIONS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const START_POSITIONS = { red: 0, green: 13, yellow: 26, blue: 39 };

// ─── Game State ──────────────────────────────────────────────
let myId = null;
let roomCode = null;
let players = [];
let tokens = {};
let currentPlayerIndex = 0;
let diceValue = null;
let validMoves = [];
let isMyTurn = false;
let gameStarted = false;

// Visual Effects & Particle Systems
let particles = [];
let confetti = [];
let animatedTokens = {}; // tokenKey -> { x, y, targetX, targetY, hopT }

// High-DPI Canvas
const canvas = document.getElementById('boardCanvas');
const ctx = canvas.getContext('2d');
let cellSize = 42;
let boardPx = 630;
let globalTime = 0;

// ─── 7-Second Turn Timer Controller ──────────────────────────
let clientTimerInterval = null;
let currentTimerDuration = 7;
let lastTickSecond = -1;

function stopClientTurnTimer() {
  if (clientTimerInterval) {
    clearInterval(clientTimerInterval);
    clientTimerInterval = null;
  }
  const fill = document.getElementById('timeBarFill');
  const sec = document.getElementById('timerSeconds');
  const badge = document.getElementById('diceTimerBadge');
  const container = document.getElementById('turnTimerContainer');
  if (fill) fill.style.width = '0%';
  if (sec) {
    sec.textContent = '-';
    sec.classList.remove('danger');
  }
  if (badge) {
    badge.textContent = '-';
    badge.classList.remove('danger');
  }
  if (container) {
    container.classList.remove('active-timer', 'danger-timer');
  }
}

function startClientTurnTimer({ duration, phase, playerColor, playerId, playerName }) {
  stopClientTurnTimer();
  currentTimerDuration = duration || 7;
  lastTickSecond = -1;

  const fill = document.getElementById('timeBarFill');
  const sec = document.getElementById('timerSeconds');
  const badge = document.getElementById('diceTimerBadge');
  const label = document.getElementById('timerLabel');
  const container = document.getElementById('turnTimerContainer');

  const isMe = playerId === myId;
  const phaseText = phase === 'roll' ? 'ROLL DICE' : 'CHOOSE PAWN';
  if (label) {
    label.innerHTML = `⏱️ ${phaseText} (${escapeHtml(playerName)})`;
    label.style.color = COLORS[playerColor]?.hex || '#fff';
  }

  if (container) {
    container.classList.add('active-timer');
    container.classList.remove('danger-timer');
  }

  const startTime = Date.now();
  const totalMs = currentTimerDuration * 1000;

  function update() {
    const elapsed = Date.now() - startTime;
    const remainingMs = Math.max(0, totalMs - elapsed);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const pct = Math.max(0, (remainingMs / totalMs) * 100);

    if (fill) {
      fill.style.width = `${pct}%`;
      fill.classList.remove('warning', 'danger');
      if (remainingSec <= 2) fill.classList.add('danger');
      else if (remainingSec <= 4) fill.classList.add('warning');
    }

    if (sec) {
      sec.textContent = `${remainingSec}s`;
      sec.classList.toggle('danger', remainingSec <= 2);
    }
    if (badge) {
      badge.textContent = `${remainingSec}s`;
      badge.classList.toggle('danger', remainingSec <= 2);
    }
    if (container) {
      container.classList.toggle('danger-timer', remainingSec <= 2);
    }

    // Play alert tick on remaining 3, 2, 1 seconds if it's the player's turn
    if (isMe && remainingSec <= 3 && remainingSec > 0 && remainingSec !== lastTickSecond) {
      lastTickSecond = remainingSec;
      playSound('tick');
    }

    if (remainingMs <= 0) {
      stopClientTurnTimer();
    }
  }

  update();
  clientTimerInterval = setInterval(update, 50);
}

// ─── Screen Switcher & Helpers ──────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showError(msg) {
  const el = document.getElementById('landingError');
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 4500);
}

function setMessage(msg) {
  document.getElementById('gameMessage').textContent = msg;
}

function getMyPlayer() {
  return players.find(p => p.id === myId);
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// ─── Screen Actions ──────────────────────────────────────────
function createRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim();
  socket.emit('createRoom', { playerName: name || 'Host' });
}

function joinRoom() {
  initAudio();
  const name = document.getElementById('playerName').value.trim();
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!code) { showError('Please enter a 5-letter room code.'); return; }
  socket.emit('joinRoom', { roomCode: code, playerName: name || 'Warrior' });
}

function addBot() {
  socket.emit('addBot');
}

function removeBot() {
  socket.emit('removeBot');
}

function startGame() {
  socket.emit('startGame');
}

function rollDice() {
  if (!isMyTurn) return;
  initAudio();
  socket.emit('rollDice');
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg) return;
  socket.emit('chatMessage', { message: msg });
  input.value = '';
}

function copyInviteLink() {
  const url = `${window.location.origin}/?room=${roomCode}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => {
      const btn = document.getElementById('btnCopyLink');
      const orig = btn.innerHTML;
      btn.innerHTML = '<span class="btn-content">✅ Link Copied!</span>';
      setTimeout(() => { btn.innerHTML = orig; }, 2500);
    });
  } else if (navigator.share) {
    navigator.share({
      title: 'Ludo Royale Battle Invite',
      text: `Join room ${roomCode} to play Ludo with me!`,
      url
    }).catch(() => {});
  }
}

// ─── Dice Pip Renderer (1-6) ─────────────────────────────────
function renderDiceFace(value) {
  const container = document.getElementById('dicePips');
  container.innerHTML = '';

  const pipPatterns = {
    1: [[2, 2]],
    2: [[1, 3], [3, 1]],
    3: [[1, 3], [2, 2], [3, 1]],
    4: [[1, 1], [1, 3], [3, 1], [3, 3]],
    5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
    6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]]
  };

  const coords = pipPatterns[value] || [[2, 2]];
  coords.forEach(([r, c]) => {
    const pip = document.createElement('span');
    pip.className = 'pip';
    pip.style.gridRow = r;
    pip.style.gridColumn = c;
    container.appendChild(pip);
  });
}

function animateDiceRoll(finalValue, cb) {
  playSound('dice');
  const diceEl = document.getElementById('diceDisplay');
  diceEl.classList.add('rolling');

  let ticks = 0;
  const interval = setInterval(() => {
    const randomVal = Math.floor(Math.random() * 6) + 1;
    renderDiceFace(randomVal);
    ticks++;
    if (ticks >= 10) {
      clearInterval(interval);
      diceEl.classList.remove('rolling');
      renderDiceFace(finalValue);
      if (cb) cb();
    }
  }, 50);
}

// ─── Socket Events ───────────────────────────────────────────
socket.on('roomCreated', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  document.getElementById('hostControls').style.display = 'flex';
  document.getElementById('waitingMsg').style.display = 'none';
  renderLobby();
});

socket.on('roomJoined', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  const isHost = players[0]?.id === myId;
  document.getElementById('hostControls').style.display = isHost ? 'flex' : 'none';
  document.getElementById('waitingMsg').style.display = isHost ? 'none' : 'block';
  renderLobby();
});

socket.on('playerJoined', (data) => {
  players = data.players;
  renderLobby();
  const isHost = players[0]?.id === myId;
  document.getElementById('hostControls').style.display = isHost ? 'flex' : 'none';
  document.getElementById('waitingMsg').style.display = isHost ? 'none' : 'block';
});

socket.on('playerLeft', (data) => {
  players = data.players;
  renderLobby();
  addChat('System', '#94a3b8', `${data.leftPlayer} left the lobby.`);
});

socket.on('gameStarted', (data) => {
  players = data.players;
  tokens = data.tokens;
  currentPlayerIndex = data.currentPlayerIndex;
  gameStarted = true;
  diceValue = null;
  validMoves = [];
  animatedTokens = {};

  showScreen('game');
  document.getElementById('gameRoomCode').textContent = roomCode;

  resizeCanvas();
  updateTurnUI();
  renderDiceFace(1);
});

socket.on('diceRolled', (data) => {
  stopClientTurnTimer();
  diceValue = data.diceValue;
  animateDiceRoll(data.diceValue, () => {
    // Dice animation completed
  });
});

socket.on('turnTimerStart', (data) => {
  startClientTurnTimer(data);
});

socket.on('autoActionTriggered', (data) => {
  stopClientTurnTimer();
  addChat('System', '#ff3344', data.message);
  setMessage(data.message);
});

socket.on('validMoves', (data) => {
  validMoves = data.moves;
  if (data.autoMove && data.moves.length === 1) {
    setTimeout(() => {
      socket.emit('moveToken', { tokenIndex: data.moves[0].tokenIndex });
      validMoves = [];
    }, 550);
  } else {
    setMessage('🎯 Tap a glowing token to move!');
  }
});

socket.on('tokenMoved', (data) => {
  stopClientTurnTimer();
  tokens = data.tokens;
  validMoves = [];
  playSound('step');
  renderGamePlayerList();

  // Create subtle dust/hop particles at landing
  const targetPx = getMoveTargetPixel(data.move, data.playerColor);
  if (targetPx) {
    createDustParticles(targetPx.x, targetPx.y, COLORS[data.playerColor].hex);
  }
});

socket.on('tokenCaptured', (data) => {
  playSound('capture');
  addChat('System', '#ff3344', `⚔️ ${capitalize(data.byColor)} captured ${capitalize(data.capturedColor)}!`);
  // Impact shockwave
  createShockwave(data.capturedColor);
});

socket.on('turnChanged', (data) => {
  stopClientTurnTimer();
  currentPlayerIndex = data.currentPlayerIndex;
  diceValue = null;
  validMoves = [];
  updateTurnUI();
});

socket.on('extraTurn', (data) => {
  diceValue = null;
  validMoves = [];
  setMessage(`🔥 ${data.reason}`);
  updateTurnUI();
});

socket.on('noMoves', (data) => {
  setMessage(`⚠️ ${capitalize(data.playerColor)} has no valid moves.`);
});

socket.on('turnLost', (data) => {
  setMessage(`❌ ${data.reason}`);
});

socket.on('playerFinished', (data) => {
  playSound('win');
  const medals = ['🥇', '🥈', '🥉', '🏅'];
  const medal = medals[data.rank - 1] || '🏅';
  addChat('System', '#10b981', `${medal} ${data.playerName} reached Home (${data.rank} place)!`);
  setMessage(`${medal} ${data.playerName} reached Home!`);
  createConfettiBurst(50);
});

socket.on('gameOver', (data) => {
  playSound('win');
  showGameOver(data);
  createConfettiBurst(120);
});

socket.on('playerDisconnected', (data) => {
  players = data.players;
  addChat('System', '#f59e0b', `${data.playerName} disconnected.`);
  renderGamePlayerList();
});

socket.on('chatMessage', (data) => {
  addChat(data.playerName, COLORS[data.playerColor]?.hex || '#fff', data.message);
});

socket.on('error', (data) => {
  if (gameStarted) setMessage(`⚠️ ${data.message}`);
  else showError(data.message);
});

// ─── UI Renderers ────────────────────────────────────────────
function renderLobby() {
  document.getElementById('playerCount').textContent = players.length;
  const list = document.getElementById('playerList');
  list.innerHTML = players.map((p, idx) => `
    <div class="player-item">
      <div class="player-dot" style="background:${COLORS[p.color].hex}; color:${COLORS[p.color].hex}"></div>
      <span class="player-name">
        ${escapeHtml(p.name)} ${p.id === myId ? '(You)' : ''}
      </span>
      <span class="player-tag" style="background:${COLORS[p.color].hex}25; color:${COLORS[p.color].hex}; border: 1px solid ${COLORS[p.color].hex}50">
        ${COLORS[p.color].name}
      </span>
      ${idx === 0 ? '<span class="player-tag" style="background:rgba(251,191,36,0.15); color:#fbbf24">👑 Host</span>' : ''}
    </div>
  `).join('');

  const addBotBtn = document.getElementById('btnAddBot');
  const startBtn = document.getElementById('btnStart');
  if (addBotBtn) addBotBtn.disabled = players.length >= 4;
  if (startBtn) startBtn.disabled = players.length < 2;
}

function updateTurnUI() {
  const cp = players[currentPlayerIndex];
  if (!cp) return;
  isMyTurn = cp.id === myId;

  const banner = document.getElementById('turnBanner');
  banner.innerHTML = isMyTurn
    ? `<span style="color:${COLORS[cp.color].hex}">🎯 YOUR TURN (${COLORS[cp.color].name.toUpperCase()})</span>`
    : `<span style="color:${COLORS[cp.color].hex}">⏳ ${escapeHtml(cp.name)}'S TURN</span>`;

  const btnRoll = document.getElementById('btnRoll');
  btnRoll.disabled = !isMyTurn;
  btnRoll.innerHTML = isMyTurn
    ? '<span class="btn-shine"></span><span class="btn-content">🎲 ROLL DICE</span>'
    : '<span class="btn-content">WAITING...</span>';

  if (isMyTurn && !diceValue) {
    setMessage('Roll the dice to move!');
  }

  renderGamePlayerList();
}

function renderGamePlayerList() {
  const container = document.getElementById('gamePlayerList');
  container.innerHTML = players.map((p, idx) => {
    const isCurrent = idx === currentPlayerIndex;
    const finishedTokens = tokens[p.color]?.filter(t => t.state === 'finished').length || 0;
    const dcText = p.disconnected ? ' (DC)' : '';
    
    // 4 mini token chips
    const chipsHtml = Array.from({ length: 4 }).map((_, i) => `
      <span class="token-chip ${i < finishedTokens ? 'finished' : ''}"></span>
    `).join('');

    return `
      <div class="game-player-item ${isCurrent ? 'current-turn' : ''}">
        <div class="player-dot" style="background:${COLORS[p.color].hex}; color:${COLORS[p.color].hex}"></div>
        <span class="player-name">${escapeHtml(p.name)}${dcText}</span>
        <div class="tokens-progress" title="${finishedTokens}/4 tokens finished">
          ${chipsHtml}
        </div>
      </div>
    `;
  }).join('');
}

function addChat(sender, color, msg) {
  const box = document.getElementById('chatMessages');
  const p = document.createElement('p');
  p.innerHTML = `<strong style="color:${color}">${escapeHtml(sender)}:</strong> ${escapeHtml(msg)}`;
  box.appendChild(p);
  box.scrollTop = box.scrollHeight;
}

function showGameOver(data) {
  const medals = ['🥇', '🥈', '🥉', '🏅'];
  const list = document.getElementById('gameOverResults');
  list.innerHTML = data.winners.map((color, idx) => {
    const p = data.players.find(x => x.color === color);
    return `
      <div class="rank-item">
        <span class="rank-medal">${medals[idx] || '🏅'}</span>
        <strong style="color:${COLORS[color].hex}">${escapeHtml(p?.name || color)}</strong>
        <span style="color:var(--text-secondary); margin-left:auto">${COLORS[color].name}</span>
      </div>
    `;
  }).join('');
  document.getElementById('gameOverOverlay').style.display = 'flex';
}

// ─── Particle & Visual Effects ───────────────────────────────
function createDustParticles(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 2 + 1;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: Math.random() * 4 + 2,
      color,
      alpha: 1,
      life: 0.8
    });
  }
}

function createShockwave(capturedColor) {
  // Star blast
  const cx = 7.5 * cellSize;
  const cy = 7.5 * cellSize;
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * 4,
      vy: Math.sin(angle) * 4,
      size: 5,
      color: COLORS[capturedColor]?.hex || '#fff',
      alpha: 1,
      life: 1.2
    });
  }
}

function createConfettiBurst(count) {
  for (let i = 0; i < count; i++) {
    confetti.push({
      x: Math.random() * boardPx,
      y: -20 - Math.random() * 50,
      vx: (Math.random() - 0.5) * 3,
      vy: Math.random() * 3 + 2,
      rot: Math.random() * 360,
      vrot: (Math.random() - 0.5) * 10,
      size: Math.random() * 8 + 4,
      color: ['#ff3344', '#10b981', '#f59e0b', '#3b82f6', '#fbbf24', '#a855f7'][Math.floor(Math.random() * 6)]
    });
  }
}

// ═══════════════════════════════════════════════════════════
//  CRISP CANVAS RENDERING & 60FPS ANIMATION LOOP
// ═══════════════════════════════════════════════════════════

function resizeCanvas() {
  const wrapper = document.querySelector('.board-wrapper');
  if (!wrapper) return;
  const availWidth = wrapper.clientWidth - 16;
  const availHeight = window.innerHeight * 0.72;
  const maxPx = Math.min(availWidth, availHeight, 680);

  cellSize = Math.floor(Math.max(maxPx, 300) / 15);
  boardPx = 15 * cellSize;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = boardPx * dpr;
  canvas.height = boardPx * dpr;
  canvas.style.width = boardPx + 'px';
  canvas.style.height = boardPx + 'px';

  ctx.resetTransform?.();
  ctx.scale(dpr, dpr);
}

window.addEventListener('resize', () => { if (gameStarted) resizeCanvas(); });

// Continuous 60fps render loop
function gameLoop(timestamp) {
  globalTime = timestamp * 0.001; // in seconds
  if (gameStarted) {
    renderCrispBoard();
    updateAndDrawParticles();
  }
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);

function renderCrispBoard() {
  const cs = cellSize;

  // 1. Board Acrylic Base with Outer Shadow
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, boardPx, boardPx);

  // Subtle wood/acrylic border inlay
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, boardPx - 2, boardPx - 2);

  // 2. Draw 4 Home Base Quadrants
  drawQuadrantBase('red',    0, 0);
  drawQuadrantBase('green',  9, 0);
  drawQuadrantBase('blue',   0, 9);
  drawQuadrantBase('yellow', 9, 9);

  // 3. Draw 52 Perimeter Track Cells
  for (let i = 0; i < TRACK.length; i++) {
    const [c, r] = TRACK[i];
    const isSafe = SAFE_POSITIONS.has(i);

    let fill = '#ffffff';
    let borderColor = '#94a3b8';

    // Color starting square of each color
    for (const clr of COLOR_ORDER) {
      if (START_POSITIONS[clr] === i) {
        fill = COLORS[clr].light;
        borderColor = COLORS[clr].hex;
      }
    }

    drawTrackCell(c, r, fill, borderColor);

    // Stars on safe cells
    if (isSafe && !Object.values(START_POSITIONS).includes(i)) {
      drawGoldenShieldStar(c * cs + cs / 2, r * cs + cs / 2, cs * 0.32);
    }

    // Direction arrows on start squares
    for (const clr of COLOR_ORDER) {
      if (START_POSITIONS[clr] === i) {
        drawDirectionArrow(c, r, clr);
      }
    }
  }

  // 4. Draw Home Run Columns (5 colored cells each)
  for (const clr of COLOR_ORDER) {
    const path = HOME_PATHS[clr];
    for (let i = 0; i < path.length; i++) {
      const [c, r] = path[i];
      drawTrackCell(c, r, COLORS[clr].hex, COLORS[clr].dark);

      // Inner jewel glossy gradient
      const gx = c * cs, gy = r * cs;
      const grad = ctx.createLinearGradient(gx, gy, gx, gy + cs);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(1, 'rgba(0,0,0,0.15)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx + 2, gy + 2, cs - 4, cs - 4);
    }
  }

  // 5. Draw Center Arena (4 Triangles + Victory Crown)
  drawCenterArena();

  // 6. Draw Selectable Tokens Pulse Glow & Highlights
  if (validMoves.length > 0 && isMyTurn) {
    const myColor = getMyPlayer()?.color;
    for (const move of validMoves) {
      const targetPos = getMoveTargetPixel(move, myColor);
      if (targetPos) {
        const pulse = Math.sin(globalTime * 6) * 3;
        ctx.beginPath();
        ctx.arc(targetPos.x, targetPos.y, cs * 0.44 + pulse, 0, Math.PI * 2);
        ctx.strokeStyle = '#ff3344';
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // 7. Draw All 3D Game Pawns / Tokens
  for (const clr of COLOR_ORDER) {
    if (tokens[clr]) drawTokensForColor(clr);
  }
}

function drawTrackCell(col, row, fill, border) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;

  // Background Tile
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);

  // Beveled Inner Border
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
}

function drawQuadrantBase(color, startCol, startRow) {
  const cs = cellSize;
  const x = startCol * cs, y = startRow * cs;
  const size = 6 * cs;

  // Outer Colored Box with Rich Gradient
  const bgGrad = ctx.createLinearGradient(x, y, x + size, y + size);
  bgGrad.addColorStop(0, COLORS[color].hex);
  bgGrad.addColorStop(1, COLORS[color].dark);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(x, y, size, size);

  // Beveled Inner Pad (White Acrylic)
  const inset = cs * 0.75;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 10;
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 16);
  ctx.fill();
  ctx.shadowBlur = 0; // reset

  // Pad Border
  ctx.strokeStyle = COLORS[color].border;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 16);
  ctx.stroke();

  // 4 Token Pedestals (Circular 3D docking docks)
  const pedestals = HOME_BASES[color];
  pedestals.forEach(([pc, pr]) => {
    const px = pc * cs, py = pr * cs;
    const r = cs * 0.48;

    // Outer subtle metallic ring
    ctx.beginPath();
    ctx.arc(px, py + 1.5, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = COLORS[color].light;
    ctx.fill();
    ctx.strokeStyle = COLORS[color].hex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Inner dock ring
    ctx.beginPath();
    ctx.arc(px, py, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = COLORS[color].dark;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
}

function drawCenterArena() {
  const cs = cellSize;
  const cx = 7.5 * cs, cy = 7.5 * cs;
  const half = 1.5 * cs;

  // 4 Jewel Colored Triangles
  const triOrder = ['red', 'green', 'yellow', 'blue'];
  const angles = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];

  for (let i = 0; i < 4; i++) {
    const clr = triOrder[i];
    const angle = angles[i];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-half, -half);
    ctx.lineTo(half, -half);
    ctx.closePath();

    const triGrad = ctx.createLinearGradient(0, 0, 0, -half);
    triGrad.addColorStop(0, COLORS[clr].hex);
    triGrad.addColorStop(1, COLORS[clr].dark);
    ctx.fillStyle = triGrad;
    ctx.fill();

    // Metallic gold edge border
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  // Golden Victory Disc in Center
  ctx.beginPath();
  ctx.arc(cx, cy, cs * 0.6, 0, Math.PI * 2);
  const goldGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, cs * 0.6);
  goldGrad.addColorStop(0, '#fef08a');
  goldGrad.addColorStop(0.5, '#f59e0b');
  goldGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Floating Trophy with shimmer
  ctx.font = `${Math.floor(cs * 0.55)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🏆', cx, cy + 1.5);
}

// ─── 3D Tactile Pawn Rendering ───────────────────────────────
function draw3DPawn(px, py, color, index, isSelectable) {
  const cs = cellSize;
  let bounceY = 0;

  // If selectable, give an energetic hover-bounce
  if (isSelectable) {
    bounceY = Math.sin(globalTime * 8) * (cs * 0.12);

    // Glowing Neon Aura Ring
    const pulseR = cs * 0.48 + Math.sin(globalTime * 8) * 3;
    ctx.beginPath();
    ctx.arc(px, py, pulseR, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff3344';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = '#ff3344';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0; // reset
  }

  const pY = py - bounceY;
  const r = cs * 0.38;

  // 1. Cast Drop Shadow
  ctx.beginPath();
  ctx.ellipse(px, py + r * 0.6, r * 0.9, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();

  // 2. Pawn Disc Base
  ctx.beginPath();
  ctx.arc(px, pY + r * 0.25, r * 0.88, 0, Math.PI * 2);
  ctx.fillStyle = COLORS[color].dark;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 3. Pawn 3D Body Dome
  ctx.beginPath();
  ctx.arc(px, pY - r * 0.1, r * 0.75, 0, Math.PI * 2);
  const bodyGrad = ctx.createRadialGradient(
    px - r * 0.25, pY - r * 0.35, r * 0.1,
    px, pY, r * 0.75
  );
  bodyGrad.addColorStop(0, '#ffffff');
  bodyGrad.addColorStop(0.25, COLORS[color].light);
  bodyGrad.addColorStop(0.7, COLORS[color].hex);
  bodyGrad.addColorStop(1, COLORS[color].dark);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = COLORS[color].dark;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Glossy Specular Reflection Arch
  ctx.beginPath();
  ctx.ellipse(px - r * 0.2, pY - r * 0.35, r * 0.35, r * 0.18, -Math.PI / 5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fill();

  // 5. Embossed Pawn Number
  ctx.fillStyle = color === 'yellow' ? '#1e293b' : '#ffffff';
  ctx.font = `900 ${Math.floor(cs * 0.32)}px var(--font-display), sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((index + 1).toString(), px, pY - r * 0.05);
}

function drawTokensForColor(color) {
  const cs = cellSize;
  const toks = tokens[color];
  if (!toks) return;

  const myColor = getMyPlayer()?.color;
  const isMine = isMyTurn && myColor === color;

  // 1. Home Base Tokens
  const bases = HOME_BASES[color];
  for (let i = 0; i < 4; i++) {
    if (toks[i].state === 'home') {
      const px = bases[i][0] * cs;
      const py = bases[i][1] * cs;
      const canMove = isMine && validMoves.some(m => m.tokenIndex === i);
      draw3DPawn(px, py, color, i, canMove);
    }
  }

  // 2. Active & Home-Column Tokens (with Stacking Support)
  const posGroups = {};
  for (let i = 0; i < 4; i++) {
    const t = toks[i];
    if (t.state === 'active') {
      const key = `track_${t.trackPos}`;
      if (!posGroups[key]) posGroups[key] = [];
      posGroups[key].push(i);
    } else if (t.state === 'homeColumn') {
      const key = `home_${color}_${t.homePos}`;
      if (!posGroups[key]) posGroups[key] = [];
      posGroups[key].push(i);
    }
  }

  for (const [key, indices] of Object.entries(posGroups)) {
    let bx, by;
    if (key.startsWith('track_')) {
      const pos = parseInt(key.split('_')[1]);
      const [c, r] = TRACK[pos];
      bx = c * cs + cs / 2;
      by = r * cs + cs / 2;
    } else {
      const parts = key.split('_');
      const clr = parts[1];
      const hpos = parseInt(parts[2]);
      const [c, r] = HOME_PATHS[clr][hpos];
      bx = c * cs + cs / 2;
      by = r * cs + cs / 2;
    }

    if (indices.length === 1) {
      const ti = indices[0];
      const canMove = isMine && validMoves.some(m => m.tokenIndex === ti);
      draw3DPawn(bx, by, color, ti, canMove);
    } else {
      // Multiple tokens stacked together
      const offsets = [[-6, -6], [6, -6], [-6, 6], [6, 6]];
      indices.forEach((ti, j) => {
        const canMove = isMine && validMoves.some(m => m.tokenIndex === ti);
        const ox = offsets[j % 4][0];
        const oy = offsets[j % 4][1];
        draw3DPawn(bx + ox, by + oy, color, ti, canMove);
      });
    }
  }
}

function drawGoldenShieldStar(cx, cy, r) {
  // Golden star with subtle glow
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.shadowColor = 'rgba(245, 158, 11, 0.6)';
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.shadowBlur = 0; // reset
}

function drawDirectionArrow(col, row, clr) {
  const cs = cellSize;
  const cx = col * cs + cs / 2;
  const cy = row * cs + cs / 2;
  ctx.fillStyle = COLORS[clr].dark;
  ctx.font = `900 ${Math.floor(cs * 0.36)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const symbols = { red: '▶', green: '▼', yellow: '◀', blue: '▲' };
  ctx.fillText(symbols[clr] || '▶', cx, cy);
}

function getMoveTargetPixel(move, myColor) {
  const cs = cellSize;
  if (move.type === 'enter' || move.type === 'move') {
    const [c, r] = TRACK[move.targetTrackPos];
    return { x: c * cs + cs / 2, y: r * cs + cs / 2 };
  } else if (move.type === 'enterHome' || move.type === 'homeMove') {
    const [c, r] = HOME_PATHS[myColor][move.homePos];
    return { x: c * cs + cs / 2, y: r * cs + cs / 2 };
  } else if (move.type === 'finish') {
    return { x: 7.5 * cs, y: 7.5 * cs };
  }
  return null;
}

function updateAndDrawParticles() {
  // Dust & shockwave particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.alpha -= 0.03;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = p.alpha;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Victory Confetti
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i];
    c.x += c.vx;
    c.y += c.vy;
    c.rot += c.vrot;
    if (c.y > boardPx + 20) {
      confetti.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate((c.rot * Math.PI) / 180);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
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

// ═══════════════════════════════════════════════════════════
//  Touch & Click Handling
// ═══════════════════════════════════════════════════════════

function handleCanvasTap(clientX, clientY) {
  if (!isMyTurn || validMoves.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const scale = boardPx / rect.width;
  const mx = (clientX - rect.left) * scale;
  const my = (clientY - rect.top) * scale;
  const cs = cellSize;

  const myColor = getMyPlayer()?.color;
  if (!myColor || !tokens[myColor]) return;

  let clickedTokenIndex = -1;
  let minDist = Infinity;
  const hitRadius = Math.max(cs * 0.7, 28); // Generous touch target

  for (const move of validMoves) {
    const ti = move.tokenIndex;
    const tok = tokens[myColor][ti];
    let px, py;

    if (tok.state === 'home') {
      const base = HOME_BASES[myColor][ti];
      px = base[0] * cs;
      py = base[1] * cs;
    } else if (tok.state === 'active') {
      const [c, r] = TRACK[tok.trackPos];
      px = c * cs + cs / 2;
      py = r * cs + cs / 2;
    } else if (tok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[myColor][tok.homePos];
      px = c * cs + cs / 2;
      py = r * cs + cs / 2;
    } else {
      continue;
    }

    const dist = Math.hypot(mx - px, my - py);
    if (dist < hitRadius && dist < minDist) {
      minDist = dist;
      clickedTokenIndex = ti;
    }
  }

  if (clickedTokenIndex >= 0) {
    socket.emit('moveToken', { tokenIndex: clickedTokenIndex });
    validMoves = [];
    setMessage('');
  }
}

canvas.addEventListener('click', (e) => {
  handleCanvasTap(e.clientX, e.clientY);
});

canvas.addEventListener('touchstart', (e) => {
  if (e.touches.length > 0) {
    handleCanvasTap(e.touches[0].clientX, e.touches[0].clientY);
  }
}, { passive: true });

// ─── Query Param Room Code Pre-fill ──────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const roomParam = params.get('room');
  if (roomParam) {
    const input = document.getElementById('roomCodeInput');
    if (input) {
      input.value = roomParam.toUpperCase().trim();
      document.getElementById('playerName').focus();
    }
  }
});
