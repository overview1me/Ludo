// ═══════════════════════════════════════════════════════════
//  Ludo – Client-side Game Engine & Renderer
// ═══════════════════════════════════════════════════════════

const socket = io();

// ─── Board Data ─────────────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const COLORS = {
  red:    { hex: '#e74c3c', light: '#fadbd8', dark: '#c0392b' },
  green:  { hex: '#27ae60', light: '#d5f5e3', dark: '#1e8449' },
  yellow: { hex: '#f39c12', light: '#fef5d4', dark: '#d68910' },
  blue:   { hex: '#2980b9', light: '#d4e6f1', dark: '#1f618d' }
};

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 51 },
  green:  { startPos: 13, homeEntryPos: 12 },
  yellow: { startPos: 26, homeEntryPos: 25 },
  blue:   { startPos: 39, homeEntryPos: 38 }
};

// 52 cells on the main clockwise track   [col, row] on 15×15 grid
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

// Home columns (6 cells each, last cell is adjacent to center)
const HOME_PATHS = {
  red:    [[1,7],[2,7],[3,7],[4,7],[5,7],[6,7]],
  green:  [[7,1],[7,2],[7,3],[7,4],[7,5],[7,6]],
  yellow: [[13,7],[12,7],[11,7],[10,7],[9,7],[8,7]],
  blue:   [[7,13],[7,12],[7,11],[7,10],[7,9],[7,8]]
};

// Positions of 4 tokens inside each home base (fractional = centred in quadrant)
const HOME_BASES = {
  red:    [[1.5,1.5],[3.5,1.5],[1.5,3.5],[3.5,3.5]],
  green:  [[10.5,1.5],[12.5,1.5],[10.5,3.5],[12.5,3.5]],
  yellow: [[10.5,10.5],[12.5,10.5],[10.5,12.5],[12.5,12.5]],
  blue:   [[1.5,10.5],[3.5,10.5],[1.5,12.5],[3.5,12.5]]
};

const SAFE_POSITIONS = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const START_POSITIONS = { red: 0, green: 13, yellow: 26, blue: 39 };

// Dice face dot patterns (positions in a 3×3 sub-grid, 0-indexed)
const DICE_DOTS = {
  1: [[1,1]],
  2: [[0,2],[2,0]],
  3: [[0,2],[1,1],[2,0]],
  4: [[0,0],[0,2],[2,0],[2,2]],
  5: [[0,0],[0,2],[1,1],[2,0],[2,2]],
  6: [[0,0],[0,1],[0,2],[2,0],[2,1],[2,2]]
};

// ─── State ──────────────────────────────────────────────
let myId = null;
let roomCode = null;
let players = [];
let tokens = {};
let currentPlayerIndex = 0;
let diceValue = null;
let validMoves = [];
let isMyTurn = false;
let gameStarted = false;
let selectedToken = -1;
let hoveredCell = null;

// Canvas
const canvas = document.getElementById('boardCanvas');
const ctx = canvas.getContext('2d');
let cellSize = 40;
let boardPx = 15 * cellSize;

// ─── Helpers ────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showError(msg) {
  document.getElementById('landingError').textContent = msg;
  setTimeout(() => document.getElementById('landingError').textContent = '', 4000);
}

function setMessage(msg) {
  document.getElementById('gameMessage').textContent = msg;
}

function getMyPlayer() {
  return players.find(p => p.id === myId);
}

// ═══════════════════════════════════════════════════════════
//  Screen Actions (called from HTML)
// ═══════════════════════════════════════════════════════════

function createRoom() {
  const name = document.getElementById('playerName').value.trim();
  if (!name) { showError('Please enter your name.'); return; }
  socket.emit('createRoom', { playerName: name });
}

function joinRoom() {
  const name = document.getElementById('playerName').value.trim();
  const code = document.getElementById('roomCodeInput').value.trim();
  if (!name) { showError('Please enter your name.'); return; }
  if (!code) { showError('Please enter a room code.'); return; }
  socket.emit('joinRoom', { roomCode: code, playerName: name });
}

function startGame() {
  socket.emit('startGame');
}

function rollDice() {
  if (!isMyTurn) return;
  socket.emit('rollDice');
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg) return;
  socket.emit('chatMessage', { message: msg });
  input.value = '';
}

// ═══════════════════════════════════════════════════════════
//  Socket Handlers
// ═══════════════════════════════════════════════════════════

socket.on('roomCreated', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  document.getElementById('btnStart').style.display = 'inline-block';
  document.getElementById('waitingMsg').style.display = 'none';
  renderLobbyPlayers();
});

socket.on('roomJoined', (data) => {
  myId = data.playerId;
  roomCode = data.roomCode;
  players = data.players;
  showScreen('lobby');
  document.getElementById('lobbyRoomCode').textContent = roomCode;
  const isHost = players[0]?.id === myId;
  document.getElementById('btnStart').style.display = isHost ? 'inline-block' : 'none';
  document.getElementById('waitingMsg').style.display = isHost ? 'none' : 'block';
  renderLobbyPlayers();
});

socket.on('playerJoined', (data) => {
  players = data.players;
  renderLobbyPlayers();
});

socket.on('playerLeft', (data) => {
  players = data.players;
  renderLobbyPlayers();
  addChat('System', '#999', `${data.leftPlayer} left the room.`);
});

socket.on('gameStarted', (data) => {
  players = data.players;
  tokens = data.tokens;
  currentPlayerIndex = data.currentPlayerIndex;
  gameStarted = true;
  diceValue = null;
  validMoves = [];

  showScreen('game');
  document.getElementById('gameRoomCode').textContent = roomCode;

  resizeCanvas();
  updateTurnUI();
  renderBoard();
});

socket.on('diceRolled', (data) => {
  diceValue = data.diceValue;
  animateDice(data.diceValue, () => {
    renderBoard();
  });
});

socket.on('validMoves', (data) => {
  validMoves = data.moves;
  if (data.autoMove && data.moves.length === 1) {
    // Auto-move the only option after a short delay
    setTimeout(() => {
      socket.emit('moveToken', { tokenIndex: data.moves[0].tokenIndex });
      validMoves = [];
    }, 600);
  } else {
    setMessage('Choose a token to move (highlighted).');
    renderBoard();
  }
});

socket.on('tokenMoved', (data) => {
  tokens = data.tokens;
  validMoves = [];
  renderBoard();
});

socket.on('tokenCaptured', (data) => {
  addChat('System', '#999',
    `${capitalize(data.byColor)} captured ${capitalize(data.capturedColor)}'s token!`);
});

socket.on('turnChanged', (data) => {
  currentPlayerIndex = data.currentPlayerIndex;
  diceValue = null;
  validMoves = [];
  updateTurnUI();
  renderBoard();
});

socket.on('extraTurn', (data) => {
  diceValue = null;
  validMoves = [];
  setMessage(data.reason);
  updateTurnUI();
  renderBoard();
});

socket.on('noMoves', (data) => {
  setMessage(`${capitalize(data.playerColor)} has no valid moves.`);
});

socket.on('turnLost', (data) => {
  setMessage(data.reason);
});

socket.on('playerFinished', (data) => {
  const medal = data.rank === 1 ? '🥇' : data.rank === 2 ? '🥈' : data.rank === 3 ? '🥉' : '🏅';
  addChat('System', '#999', `${medal} ${data.playerName} finished in rank ${data.rank}!`);
  setMessage(`${medal} ${data.playerName} finished!`);
});

socket.on('gameOver', (data) => {
  showGameOver(data);
});

socket.on('playerDisconnected', (data) => {
  players = data.players;
  addChat('System', '#999', `${data.playerName} disconnected.`);
  renderBoard();
});

socket.on('chatMessage', (data) => {
  addChat(data.playerName, COLORS[data.playerColor]?.hex || '#999', data.message);
});

socket.on('error', (data) => {
  if (gameStarted) {
    setMessage(data.message);
  } else {
    showError(data.message);
  }
});

// ─── Chat helper ────────────────────────────────────────
function addChat(name, color, msg) {
  const box = document.getElementById('chatMessages');
  const p = document.createElement('p');
  p.innerHTML = `<span class="chat-name" style="color:${color}">${escapeHtml(name)}:</span> ${escapeHtml(msg)}`;
  box.appendChild(p);
  box.scrollTop = box.scrollHeight;
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

// ─── Lobby Players ──────────────────────────────────────
function renderLobbyPlayers() {
  const list = document.getElementById('playerList');
  list.innerHTML = players.map((p, i) => `
    <div class="player-item">
      <div class="player-dot" style="background:${COLORS[p.color].hex}"></div>
      <span class="player-name">${escapeHtml(p.name)} ${p.id === myId ? '(You)' : ''}</span>
      <span class="player-tag">${capitalize(p.color)}</span>
      ${i === 0 ? '<span class="player-tag">Host</span>' : ''}
    </div>
  `).join('');
}

// ─── Turn UI ────────────────────────────────────────────
function updateTurnUI() {
  const cp = players[currentPlayerIndex];
  if (!cp) return;
  isMyTurn = cp.id === myId;

  const indicator = document.getElementById('turnIndicator');
  indicator.innerHTML = isMyTurn
    ? `<span style="color:${COLORS[cp.color].hex}">🎯 Your turn!</span>`
    : `<span style="color:${COLORS[cp.color].hex}">⏳ ${escapeHtml(cp.name)}'s turn</span>`;

  const rollBtn = document.getElementById('btnRoll');
  rollBtn.disabled = !isMyTurn;
  rollBtn.textContent = isMyTurn ? 'Roll Dice 🎲' : 'Waiting...';

  if (isMyTurn && !diceValue) {
    setMessage('Click "Roll Dice" to begin your turn.');
  }

  // Highlight current player in list
  renderGamePlayers();
}

function renderGamePlayers() {
  const list = document.getElementById('gamePlayerList');
  list.innerHTML = players.map((p, i) => {
    const isCurrent = i === currentPlayerIndex;
    const finished = tokens[p.color]?.filter(t => t.state === 'finished').length || 0;
    const dc = p.disconnected ? ' (DC)' : '';
    return `
      <div class="game-player-item ${isCurrent ? 'current-turn' : ''}">
        <div class="player-dot" style="background:${COLORS[p.color].hex}"></div>
        <span>${escapeHtml(p.name)}${dc} ${p.id === myId ? '(You)' : ''}</span>
        <span class="tokens-info">${finished}/4 🏠</span>
      </div>
    `;
  }).join('');
}

// ─── Dice Animation ─────────────────────────────────────
function animateDice(finalValue, cb) {
  const diceEl = document.getElementById('diceDisplay');
  diceEl.classList.add('rolling');
  let count = 0;
  const interval = setInterval(() => {
    diceEl.textContent = Math.floor(Math.random() * 6) + 1;
    count++;
    if (count >= 10) {
      clearInterval(interval);
      diceEl.classList.remove('rolling');
      diceEl.textContent = finalValue;
      if (cb) cb();
    }
  }, 60);
}

// ─── Game Over ──────────────────────────────────────────
function showGameOver(data) {
  const medals = ['🥇', '🥈', '🥉', '🏅'];
  const results = document.getElementById('gameOverResults');
  results.innerHTML = data.winners.map((color, i) => {
    const p = data.players.find(pp => pp.color === color);
    return `
      <div class="rank-item">
        <span class="rank-medal">${medals[i] || '🏅'}</span>
        <span style="color:${COLORS[color].hex}; font-weight:600">${escapeHtml(p?.name || color)}</span>
        <span style="color:#999; margin-left:auto">${capitalize(color)}</span>
      </div>
    `;
  }).join('');
  document.getElementById('gameOverOverlay').style.display = 'flex';
}

// ═══════════════════════════════════════════════════════════
//  Canvas Rendering
// ═══════════════════════════════════════════════════════════

function resizeCanvas() {
  const wrapper = document.querySelector('.board-wrapper');
  const maxSize = Math.min(wrapper.clientWidth - 20, wrapper.clientHeight - 20, 660);
  cellSize = Math.floor(maxSize / 15);
  boardPx = 15 * cellSize;
  canvas.width = boardPx;
  canvas.height = boardPx;
  renderBoard();
}

window.addEventListener('resize', () => { if (gameStarted) resizeCanvas(); });

function renderBoard() {
  if (!gameStarted) return;
  const cs = cellSize;
  ctx.clearRect(0, 0, boardPx, boardPx);

  // Board background
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(0, 0, boardPx, boardPx);

  // Draw home bases (four corner 6×6 areas)
  drawHomeBase('red',    0, 0);
  drawHomeBase('green',  9, 0);
  drawHomeBase('blue',   0, 9);
  drawHomeBase('yellow', 9, 9);

  // Draw path cells (the 52-cell track)
  for (let i = 0; i < TRACK.length; i++) {
    const [c, r] = TRACK[i];
    const isStart = Object.values(START_POSITIONS).includes(i);
    const isSafe = SAFE_POSITIONS.has(i) && !isStart;

    // Determine cell color
    let fill = '#ffffff';
    if (isStart) {
      // Color matches the player whose start this is
      for (const clr of COLOR_ORDER) {
        if (START_POSITIONS[clr] === i) { fill = COLORS[clr].light; break; }
      }
    }

    drawCell(c, r, fill);

    // Draw star on safe positions
    if (isSafe) drawStar(c * cs + cs / 2, r * cs + cs / 2, cs * 0.3, '#bbb');
    if (isStart) drawArrow(c, r, i);
  }

  // Draw home columns
  for (const color of COLOR_ORDER) {
    if (!tokens[color]) continue;
    const path = HOME_PATHS[color];
    for (let i = 0; i < path.length; i++) {
      const [c, r] = path[i];
      drawCell(c, r, COLORS[color].light);
      // Last cell gets a special marker
      if (i === path.length - 1) {
        drawStar(c * cs + cs / 2, r * cs + cs / 2, cs * 0.25, COLORS[color].hex);
      }
    }
  }

  // Draw center (3×3 area with triangles)
  drawCenter();

  // Draw valid move highlights
  if (validMoves.length > 0 && isMyTurn) {
    for (const move of validMoves) {
      const pos = getMoveTargetPixel(move, getMyPlayer().color);
      if (pos) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, cs * 0.45, 0, Math.PI * 2);
        ctx.strokeStyle = '#e94560';
        ctx.lineWidth = 3;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // Draw tokens
  for (const color of COLOR_ORDER) {
    if (!tokens[color]) continue;
    drawTokensForColor(color);
  }
}

function drawCell(col, row, fill) {
  const cs = cellSize;
  const x = col * cs, y = row * cs;
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
  ctx.strokeStyle = '#bdc3c7';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
}

function drawHomeBase(color, startCol, startRow) {
  const cs = cellSize;
  const x = startCol * cs, y = startRow * cs;
  const size = 6 * cs;

  // Colored background
  ctx.fillStyle = COLORS[color].hex;
  ctx.fillRect(x, y, size, size);

  // White inner area for tokens
  const inset = cs * 0.8;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 12);
  ctx.fill();

  // Border
  ctx.strokeStyle = COLORS[color].dark;
  ctx.lineWidth = 2;
  roundRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, 12);
  ctx.stroke();

  // Draw home base tokens
  if (tokens[color]) {
    const bases = HOME_BASES[color];
    for (let i = 0; i < 4; i++) {
      if (tokens[color][i].state === 'home') {
        const tx = bases[i][0] * cs;
        const ty = bases[i][1] * cs;
        drawToken(tx, ty, color, i, false);
      }
    }
  }
}

function drawCenter() {
  const cs = cellSize;
  const cx = 7.5 * cs, cy = 7.5 * cs;
  const half = 1.5 * cs;

  // Draw 4 triangles
  const triColors = ['red', 'green', 'yellow', 'blue'];
  const angles = [Math.PI, -Math.PI / 2, 0, Math.PI / 2]; // left, up, right, down

  for (let i = 0; i < 4; i++) {
    const clr = triColors[i];
    if (!tokens[clr]) continue;
    const angle = angles[i];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-half, -half);
    ctx.lineTo(half, -half);
    ctx.closePath();
    ctx.fillStyle = COLORS[clr].hex;
    ctx.fill();
    ctx.strokeStyle = COLORS[clr].dark;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  // Center circle
  ctx.beginPath();
  ctx.arc(cx, cy, cs * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ecf0f1';
  ctx.fill();
  ctx.strokeStyle = '#bdc3c7';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw finished tokens in center
  for (const color of COLOR_ORDER) {
    if (!tokens[color]) continue;
    const finished = tokens[color].filter(t => t.state === 'finished');
    if (finished.length > 0) {
      // Small indicator
      const baseAngle = COLOR_ORDER.indexOf(color) * (Math.PI / 2);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(baseAngle) * cs * 0.3, cy + Math.sin(baseAngle) * cs * 0.3,
              cs * 0.15, 0, Math.PI * 2);
      ctx.fillStyle = COLORS[color].hex;
      ctx.fill();
      // Number
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${cs * 0.18}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(finished.length.toString(),
                   cx + Math.cos(baseAngle) * cs * 0.3,
                   cy + Math.sin(baseAngle) * cs * 0.3);
    }
  }
}

function drawToken(px, py, color, index, highlight) {
  const cs = cellSize;
  const r = cs * 0.35;

  // Shadow
  ctx.beginPath();
  ctx.arc(px, py + 2, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r);
  grad.addColorStop(0, lighten(COLORS[color].hex, 30));
  grad.addColorStop(1, COLORS[color].hex);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = COLORS[color].dark;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Number
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${cs * 0.28}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((index + 1).toString(), px, py);

  // Highlight ring
  if (highlight) {
    ctx.beginPath();
    ctx.arc(px, py, r + 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#e94560';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function drawTokensForColor(color) {
  const cs = cellSize;
  const toks = tokens[color];
  if (!toks) return;

  // Group tokens by position for stacking
  const posGroups = {};

  for (let i = 0; i < 4; i++) {
    const t = toks[i];
    if (t.state === 'home' || t.state === 'finished') continue;

    let key;
    if (t.state === 'active') {
      key = `track_${t.trackPos}`;
    } else if (t.state === 'homeColumn') {
      key = `home_${color}_${t.homePos}`;
    }
    if (!posGroups[key]) posGroups[key] = [];
    posGroups[key].push(i);
  }

  for (const [key, indices] of Object.entries(posGroups)) {
    let basePx, basePy;
    if (key.startsWith('track_')) {
      const pos = parseInt(key.split('_')[1]);
      const [c, r] = TRACK[pos];
      basePx = c * cs + cs / 2;
      basePy = r * cs + cs / 2;
    } else {
      const parts = key.split('_');
      const clr = parts[1];
      const hpos = parseInt(parts[2]);
      const [c, r] = HOME_PATHS[clr][hpos];
      basePx = c * cs + cs / 2;
      basePy = r * cs + cs / 2;
    }

    const isHighlighted = isMyTurn && validMoves.some(m => indices.includes(m.tokenIndex));

    if (indices.length === 1) {
      drawToken(basePx, basePy, color, indices[0], isHighlighted);
    } else {
      // Stack tokens with slight offset
      const offsets = [[-6, -6], [6, -6], [-6, 6], [6, 6]];
      indices.forEach((idx, j) => {
        drawToken(basePx + offsets[j][0], basePy + offsets[j][1], color, idx, isHighlighted);
      });
    }
  }

  // Home base tokens with highlights
  if (isMyTurn) {
    const bases = HOME_BASES[color];
    for (let i = 0; i < 4; i++) {
      if (toks[i].state === 'home' && validMoves.some(m => m.tokenIndex === i)) {
        const px = bases[i][0] * cs;
        const py = bases[i][1] * cs;
        // Draw highlight ring around home base token
        ctx.beginPath();
        ctx.arc(px, py, cs * 0.35 + 4, 0, Math.PI * 2);
        ctx.strokeStyle = '#e94560';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }
}

function getMoveTargetPixel(move, myColor) {
  const cs = cellSize;
  if (move.type === 'enter') {
    const [c, r] = TRACK[move.targetTrackPos];
    return { x: c * cs + cs / 2, y: r * cs + cs / 2 };
  } else if (move.type === 'move') {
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

// ─── Drawing Utilities ──────────────────────────────────

function drawStar(cx, cy, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawArrow(col, row, trackIndex) {
  // Small colored arrow indicating entry direction
  const cs = cellSize;
  const cx = col * cs + cs / 2;
  const cy = row * cs + cs / 2;

  let clr = null;
  for (const c of COLOR_ORDER) {
    if (START_POSITIONS[c] === trackIndex) { clr = c; break; }
  }
  if (!clr) return;

  ctx.fillStyle = COLORS[clr].dark;
  ctx.font = `bold ${cs * 0.3}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('▶', cx, cy);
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

function lighten(hex, percent) {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, (num >> 16) + percent);
  const g = Math.min(255, ((num >> 8) & 0x00FF) + percent);
  const b = Math.min(255, (num & 0x0000FF) + percent);
  return `rgb(${r},${g},${b})`;
}

// ═══════════════════════════════════════════════════════════
//  Canvas Click Handling
// ═══════════════════════════════════════════════════════════

canvas.addEventListener('click', (e) => {
  if (!isMyTurn || validMoves.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (e.clientX - rect.left) * scaleX;
  const my = (e.clientY - rect.top) * scaleY;
  const cs = cellSize;

  const myColor = getMyPlayer()?.color;
  if (!myColor || !tokens[myColor]) return;

  // Check if clicked on a token that has a valid move
  let clickedTokenIndex = -1;
  let minDist = Infinity;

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
    if (dist < cs * 0.5 && dist < minDist) {
      minDist = dist;
      clickedTokenIndex = ti;
    }
  }

  if (clickedTokenIndex >= 0) {
    socket.emit('moveToken', { tokenIndex: clickedTokenIndex });
    validMoves = [];
    setMessage('');
  }
});

// Hover effect
canvas.addEventListener('mousemove', (e) => {
  if (!isMyTurn || validMoves.length === 0) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (e.clientX - rect.left) * scaleX;
  const my = (e.clientY - rect.top) * scaleY;
  const cs = cellSize;
  const myColor = getMyPlayer()?.color;
  if (!myColor || !tokens[myColor]) return;

  let hovering = false;
  for (const move of validMoves) {
    const ti = move.tokenIndex;
    const tok = tokens[myColor][ti];
    let px, py;
    if (tok.state === 'home') {
      const base = HOME_BASES[myColor][ti];
      px = base[0] * cs; py = base[1] * cs;
    } else if (tok.state === 'active') {
      const [c, r] = TRACK[tok.trackPos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else if (tok.state === 'homeColumn') {
      const [c, r] = HOME_PATHS[myColor][tok.homePos];
      px = c * cs + cs / 2; py = r * cs + cs / 2;
    } else continue;
    if (Math.hypot(mx - px, my - py) < cs * 0.5) { hovering = true; break; }
  }
  canvas.style.cursor = hovering ? 'pointer' : 'default';
});

// ─── Init ───────────────────────────────────────────────
document.getElementById('playerName').focus();
