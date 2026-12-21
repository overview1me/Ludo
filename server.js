const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Constants ──────────────────────────────────────────────
const COLOR_ORDER = ['red', 'green', 'yellow', 'blue'];

const PLAYER_CONFIG = {
  red:    { startPos: 0,  homeEntryPos: 50 },
  green:  { startPos: 13, homeEntryPos: 11 },
  yellow: { startPos: 26, homeEntryPos: 24 },
  blue:   { startPos: 39, homeEntryPos: 37 }
};

const SAFE_POSITIONS = [0, 8, 13, 21, 26, 34, 39, 47];
const TURN_TIMEOUT_SECONDS = 15;

const BOT_NAMES = ['Bot Alex', 'Bot Maya', 'Bot Sam', 'Bot Leo'];
const BOT_AVATARS = ['🤖', '🦊', '🐼', '🐸'];

// ─── Room Management ────────────────────────────────────────
const rooms = new Map();

function sanitizePlayer(p) {
  return {
    id: p.id,
    persistentId: p.persistentId || null,
    name: p.name,
    color: p.color,
    avatar: p.avatar || '😎',
    isBot: !!p.isBot,
    disconnected: !!p.disconnected
  };
}

function sanitizePlayers(players) {
  return players.map(sanitizePlayer);
}

function generateRoomCode() {
  let code;
  do {
    code = String(Math.floor(100 + Math.random() * 900));
  } while (rooms.has(code));
  return code;
}

function createInitialTokens(colors) {
  const tokens = {};
  for (const c of colors) {
    tokens[c] = Array.from({ length: 4 }, () => ({
      state: 'home', // home | active | homeColumn | finished
      trackPos: -1,
      homePos: -1
    }));
  }
  return tokens;
}

function ensureMatchStats(room, color) {
  if (!room.matchStats) room.matchStats = {};
  if (!room.matchStats[color]) {
    room.matchStats[color] = { captures: 0, finished: 0, sixes: 0 };
  }
  return room.matchStats[color];
}

// ─── Game Logic ─────────────────────────────────────────────

function getStepsToHomeEntry(trackPos, homeEntryPos) {
  return (homeEntryPos - trackPos + 52) % 52;
}

function getValidMoves(game, playerColor, diceValue) {
  const cfg = PLAYER_CONFIG[playerColor];
  const tokens = game.tokens[playerColor];
  if (!tokens) return [];
  const moves = [];

  for (let i = 0; i < 4; i++) {
    const token = tokens[i];

    if (token.state === 'home') {
      if (diceValue === 6) {
        moves.push({ tokenIndex: i, type: 'enter', targetTrackPos: cfg.startPos });
      }
    } else if (token.state === 'active') {
      const stepsToEntry = getStepsToHomeEntry(token.trackPos, cfg.homeEntryPos);

      if (stepsToEntry === 0) {
        if (diceValue === 6) {
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (diceValue <= 5) {
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: diceValue - 1 });
        }
      } else if (diceValue <= stepsToEntry) {
        const newTrackPos = (token.trackPos + diceValue) % 52;
        moves.push({ tokenIndex: i, type: 'move', targetTrackPos: newTrackPos });
      } else {
        const rem = diceValue - stepsToEntry;
        if (rem === 6) {
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (rem <= 5) {
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: rem - 1 });
        }
      }
    } else if (token.state === 'homeColumn') {
      const newHomePos = token.homePos + diceValue;
      if (newHomePos < 5) {
        moves.push({ tokenIndex: i, type: 'homeMove', homePos: newHomePos });
      } else if (newHomePos === 5) {
        moves.push({ tokenIndex: i, type: 'finish' });
      }
    }
  }

  return moves;
}

function canCaptureAt(game, playerColor, trackPos) {
  if (SAFE_POSITIONS.includes(trackPos)) return false;
  for (const color of COLOR_ORDER) {
    if (color === playerColor) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    if (tokens.some(t => t.state === 'active' && t.trackPos === trackPos)) {
      return true;
    }
  }
  return false;
}

function checkCapture(game, playerColor, trackPos) {
  if (SAFE_POSITIONS.includes(trackPos)) return null;

  for (const color of COLOR_ORDER) {
    if (color === playerColor) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    for (let i = 0; i < 4; i++) {
      if (tokens[i].state === 'active' && tokens[i].trackPos === trackPos) {
        tokens[i].state = 'home';
        tokens[i].trackPos = -1;
        tokens[i].homePos = -1;
        return { color, tokenIndex: i };
      }
    }
  }
  return null;
}

function checkPlayerFinished(game, playerColor) {
  return Boolean(
    game.tokens[playerColor] &&
    game.tokens[playerColor].every(t => t.state === 'finished')
  );
}

function executeMove(game, playerColor, move) {
  const token = game.tokens[playerColor][move.tokenIndex];
  let captured = null;
  let tokenFinished = false;

  switch (move.type) {
    case 'enter':
      token.state = 'active';
      token.trackPos = move.targetTrackPos;
      token.homePos = -1;
      captured = checkCapture(game, playerColor, token.trackPos);
      break;

    case 'move':
      token.trackPos = move.targetTrackPos;
      captured = checkCapture(game, playerColor, token.trackPos);
      break;

    case 'enterHome':
      token.state = 'homeColumn';
      token.trackPos = -1;
      token.homePos = move.homePos;
      break;

    case 'homeMove':
      token.homePos = move.homePos;
      break;

    case 'finish':
      token.state = 'finished';
      token.trackPos = -1;
      token.homePos = -1;
      tokenFinished = true;
      break;
  }

  return {
    captured,
    tokenFinished,
    allFinished: checkPlayerFinished(game, playerColor)
  };
}

function advanceTurn(game) {
  clearRoomTimer(game);
  const numPlayers = game.players.length;
  let next = (game.currentPlayerIndex + 1) % numPlayers;
  let attempts = 0;
  while (game.winners.includes(game.players[next].color) && attempts < numPlayers) {
    next = (next + 1) % numPlayers;
    attempts++;
  }
  game.currentPlayerIndex = next;
  game.diceValue = null;
  game.diceRolled = false;
  game.consecutiveSixes = 0;
}

// ─── 10-Second Turn Timer Management ────────────────────────

function clearRoomTimer(room) {
  if (room.turnTimer) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
  }
  room.turnTimerPhase = null;
}

function clearPendingTimer(room) {
  if (room.pendingActionTimer) {
    clearTimeout(room.pendingActionTimer);
    room.pendingActionTimer = null;
  }
}

function startTurnTimer(room, phase, duration = TURN_TIMEOUT_SECONDS) {
  clearRoomTimer(room);
  if (!room.gameStarted || room.gameOver) return;

  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer) return;

  // Skip disconnected human players
  if (currentPlayer.disconnected && !currentPlayer.isBot) {
    const hasAvailable = room.players.some(
      p => (!p.disconnected || p.isBot) && !room.winners.includes(p.color)
    );
    if (!hasAvailable) return;

    advanceTurn(room);
    io.in(room.code).emit('turnChanged', {
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
    });
    clearPendingTimer(room);
    room.pendingActionTimer = setTimeout(() => {
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 200);
    return;
  }

  if (currentPlayer.isBot) {
    scheduleBotTurnIfNeeded(room);
    return;
  }

  room.turnTimerPhase = phase;
  io.in(room.code).emit('turnTimerStart', {
    duration,
    phase,
    playerColor: currentPlayer.color,
    playerId: currentPlayer.id,
    playerName: currentPlayer.name
  });

  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!room.gameStarted || room.gameOver) return;
    const activePlayer = room.players[room.currentPlayerIndex];
    if (!activePlayer || activePlayer.id !== currentPlayer.id) return;

    if (phase === 'roll' && !room.diceRolled) {
      io.in(room.code).emit('autoActionTriggered', {
        action: 'roll',
        playerColor: activePlayer.color,
        playerName: activePlayer.name,
        message: `Time's up! Auto-rolling for ${activePlayer.name}...`
      });
      handleRollDice(room, activePlayer);
    } else if (phase === 'move' && room.diceRolled) {
      const validMoves = getValidMoves(room, activePlayer.color, room.diceValue);
      if (validMoves.length > 0) {
        const bestMove = selectBestBotMove(room, activePlayer.color, validMoves);
        io.in(room.code).emit('autoActionTriggered', {
          action: 'move',
          playerColor: activePlayer.color,
          playerName: activePlayer.name,
          message: `Time's up! Auto-moving for ${activePlayer.name}...`
        });
        handleMoveToken(room, activePlayer, bestMove.tokenIndex);
      }
    }
  }, duration * 1000);
}

// ─── Smart Bot AI ───────────────────────────────────────────

function scheduleBotTurnIfNeeded(room) {
  if (!room.gameStarted || room.gameOver) return;
  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer || !currentPlayer.isBot) return;

  clearPendingTimer(room);
  room.pendingActionTimer = setTimeout(() => {
    if (!room.gameStarted || room.gameOver) return;
    if (room.players[room.currentPlayerIndex]?.id !== currentPlayer.id) return;
    if (room.diceRolled) return;
    handleRollDice(room, currentPlayer);
  }, 850);
}

function selectBestBotMove(room, playerColor, moves) {
  if (moves.length === 1) return moves[0];
  const cfg = PLAYER_CONFIG[playerColor];
  const tokens = room.tokens[playerColor] || [];

  let bestScore = -Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    let score = Math.random() * 2;
    if (move.type === 'finish') {
      score += 120;
    } else if (move.type === 'enter') {
      score += 65;
      if (canCaptureAt(room, playerColor, move.targetTrackPos)) score += 70;
    } else if (move.type === 'enterHome') {
      score += 55 + move.homePos;
    } else if (move.type === 'homeMove') {
      score += 45 + move.homePos * 3;
    } else if (move.type === 'move') {
      if (canCaptureAt(room, playerColor, move.targetTrackPos)) score += 85;
      if (SAFE_POSITIONS.includes(move.targetTrackPos)) score += 32;
      const dist = (move.targetTrackPos - cfg.startPos + 52) % 52;
      score += dist * 0.55;
      // Slightly prefer advancing tokens already further out or escaping danger
      const tok = tokens[move.tokenIndex];
      if (tok && tok.state === 'active' && SAFE_POSITIONS.includes(tok.trackPos)) {
        score -= 8;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function areMovesEquivalent(tokens, validMoves) {
  if (validMoves.length <= 1) return true;
  const firstTok = tokens[validMoves[0].tokenIndex];
  if (!firstTok) return false;

  // All valid moves are still in home base (identical unnumbered pins)
  if (validMoves.every(m => tokens[m.tokenIndex]?.state === 'home')) {
    return true;
  }

  // All valid moves are stacked on the exact same track square
  if (
    firstTok.state === 'active' &&
    validMoves.every(m => {
      const t = tokens[m.tokenIndex];
      return t && t.state === 'active' && t.trackPos === firstTok.trackPos;
    })
  ) {
    return true;
  }

  // All valid moves are stacked on the exact same home column square
  if (
    firstTok.state === 'homeColumn' &&
    validMoves.every(m => {
      const t = tokens[m.tokenIndex];
      return t && t.state === 'homeColumn' && t.homePos === firstTok.homePos;
    })
  ) {
    return true;
  }

  return false;
}

// ─── Dice & Move Handlers ───────────────────────────────────

function handleRollDice(room, currentPlayer) {
  if (!room.gameStarted || room.gameOver || room.diceRolled) return;
  clearRoomTimer(room);
  clearPendingTimer(room);

  const diceValue = Math.floor(Math.random() * 6) + 1;
  room.diceValue = diceValue;
  room.diceRolled = true;

  const stats = ensureMatchStats(room, currentPlayer.color);

  if (diceValue === 6) {
    stats.sixes++;
    room.consecutiveSixes++;

    if (room.consecutiveSixes >= 3) {
      io.in(room.code).emit('diceRolled', {
        diceValue,
        playerId: currentPlayer.id,
        playerColor: currentPlayer.color
      });
      io.in(room.code).emit('turnLost', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        reason: 'Three 6s in a row — turn skipped!'
      });
      room.pendingActionTimer = setTimeout(() => {
        if (!room.gameStarted || room.gameOver) return;
        advanceTurn(room);
        io.in(room.code).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
        });
        startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
      }, 950);
      return;
    }
  } else {
    room.consecutiveSixes = 0;
  }

  const validMoves = getValidMoves(room, currentPlayer.color, diceValue);

  io.in(room.code).emit('diceRolled', {
    diceValue,
    playerId: currentPlayer.id,
    playerColor: currentPlayer.color
  });

  if (validMoves.length === 0) {
    room.pendingActionTimer = setTimeout(() => {
      if (!room.gameStarted || room.gameOver) return;
      io.in(room.code).emit('noMoves', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name
      });
      if (diceValue !== 6) {
        advanceTurn(room);
      } else {
        room.diceRolled = false;
        room.diceValue = null;
      }
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }, 750);
  } else if (currentPlayer.isBot) {
    room.pendingActionTimer = setTimeout(() => {
      if (!room.gameStarted || room.gameOver) return;
      const bestMove = selectBestBotMove(room, currentPlayer.color, validMoves);
      handleMoveToken(room, currentPlayer, bestMove.tokenIndex);
    }, 680);
  } else if (areMovesEquivalent(room.tokens[currentPlayer.color] || [], validMoves)) {
    const autoMoveChoice = validMoves[0];
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: [autoMoveChoice], autoMove: true });
    // Safety fallback timer in case client drops before emitting auto-move
    startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
  } else {
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: false });
    startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
  }
}

function handleMoveToken(room, currentPlayer, tokenIndex) {
  if (!room.gameStarted || room.gameOver || !room.diceRolled) return;
  clearRoomTimer(room);
  clearPendingTimer(room);

  const validMoves = getValidMoves(room, currentPlayer.color, room.diceValue);
  const move = validMoves.find(m => m.tokenIndex === tokenIndex);
  if (!move) return;

  const rolledValue = room.diceValue;
  const result = executeMove(room, currentPlayer.color, move);
  const stats = ensureMatchStats(room, currentPlayer.color);

  io.in(room.code).emit('tokenMoved', {
    playerColor: currentPlayer.color,
    playerName: currentPlayer.name,
    move,
    tokens: room.tokens,
    captured: result.captured,
    tokenFinished: result.tokenFinished
  });

  // Match client box-by-box hop animation timing
  const stepCount = move.type === 'enter' ? 1 : (rolledValue || 1);
  const animDelay = Math.min(1100, Math.max(320, stepCount * 155 + 100));

  room.pendingActionTimer = setTimeout(() => {
    if (!room.gameStarted || room.gameOver) return;

    if (result.captured) {
      stats.captures++;
      const capturedPlayer = room.players.find(p => p.color === result.captured.color);
      io.in(room.code).emit('tokenCaptured', {
        capturedColor: result.captured.color,
        capturedName: capturedPlayer ? capturedPlayer.name : result.captured.color,
        capturedTokenIndex: result.captured.tokenIndex,
        byColor: currentPlayer.color,
        byName: currentPlayer.name
      });
    }

    if (result.tokenFinished) {
      stats.finished++;
    }

    if (result.allFinished) {
      if (!room.winners.includes(currentPlayer.color)) {
        room.winners.push(currentPlayer.color);
      }
      const rank = room.winners.indexOf(currentPlayer.color) + 1;

      io.in(room.code).emit('playerFinished', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        rank
      });

      const activePlayers = room.players.filter(p => !room.winners.includes(p.color));
      if (activePlayers.length <= 1) {
        if (activePlayers.length === 1) {
          room.winners.push(activePlayers[0].color);
        }
        room.gameOver = true;
        clearRoomTimer(room);
        clearPendingTimer(room);

        const summary = room.players
          .map(p => {
            const pRank = room.winners.indexOf(p.color) + 1 || room.players.length;
            const pStats = room.matchStats[p.color] || { captures: 0, finished: 0, sixes: 0 };
            return {
              color: p.color,
              name: p.name,
              avatar: p.avatar || '😎',
              rank: pRank,
              captures: pStats.captures,
              finished: pStats.finished,
              sixes: pStats.sixes
            };
          })
          .sort((a, b) => a.rank - b.rank);

        io.in(room.code).emit('gameOver', {
          winners: room.winners,
          players: sanitizePlayers(room.players),
          summary
        });
        return;
      }
    }

    const gotExtraTurn =
      (rolledValue === 6 || result.captured !== null || result.tokenFinished) &&
      !result.allFinished;

    if (gotExtraTurn) {
      room.diceRolled = false;
      room.diceValue = null;
      let reason = 'Rolled a 6! Roll again.';
      if (result.captured) reason = 'Captured a piece! Bonus roll.';
      else if (result.tokenFinished) reason = 'Piece made it home! Bonus roll.';

      io.in(room.code).emit('extraTurn', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        reason
      });
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
    } else {
      advanceTurn(room);
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
    }

    startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
  }, animDelay);
}

// ─── Leave Room Helper ──────────────────────────────────────

function handleLeaveSocket(socket) {
  const roomCode = socket.roomCode;
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  socket.leave(roomCode);
  socket.roomCode = null;
  if (!room) return;

  const playerIndex = room.players.findIndex(p => p.id === socket.id);
  if (playerIndex === -1) return;
  const player = room.players[playerIndex];

  if (!room.gameStarted) {
    room.players.splice(playerIndex, 1);
    if (room.players.length === 0 || room.players.every(p => p.isBot)) {
      clearRoomTimer(room);
      clearPendingTimer(room);
      rooms.delete(roomCode);
    } else {
      if (room.hostId === socket.id) {
        const firstHuman = room.players.find(p => !p.isBot);
        room.hostId = firstHuman ? firstHuman.id : room.players[0].id;
      }
      room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
      io.in(roomCode).emit('playerLeft', {
        players: sanitizePlayers(room.players),
        leftPlayer: player.name,
        hostId: room.hostId
      });
    }
  } else {
    player.disconnected = true;
    io.in(roomCode).emit('playerDisconnected', {
      playerName: player.name,
      playerColor: player.color,
      players: sanitizePlayers(room.players)
    });

    if (room.players[room.currentPlayerIndex]?.id === socket.id && !room.gameOver) {
      advanceTurn(room);
      io.in(roomCode).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: sanitizePlayer(room.players[room.currentPlayerIndex])
      });
      startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
    }

    const allHumansGone = room.players.every(p => p.isBot || p.disconnected);
    if (allHumansGone && !room.cleanupTimer) {
      room.cleanupTimer = setTimeout(() => {
        const stillAllGone = room.players.every(p => p.isBot || p.disconnected);
        if (stillAllGone) {
          clearRoomTimer(room);
          clearPendingTimer(room);
          rooms.delete(roomCode);
        }
      }, 10 * 60 * 1000);
    }
  }
}

// ─── Socket.IO Handlers ─────────────────────────────────────

io.on('connection', (socket) => {

  socket.on('createRoom', ({ playerName, persistentId, avatar }) => {
    if (socket.roomCode) handleLeaveSocket(socket);

    const name = (playerName || 'Player 1').trim().slice(0, 15) || 'Player 1';
    const roomCode = generateRoomCode();
    const pid = persistentId || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const userAvatar = avatar || '😎';

    const room = {
      code: roomCode,
      hostId: socket.id,
      players: [{
        id: socket.id,
        persistentId: pid,
        name,
        color: 'red',
        avatar: userAvatar,
        isBot: false,
        disconnected: false
      }],
      tokens: {},
      currentPlayerIndex: 0,
      diceValue: null,
      diceRolled: false,
      consecutiveSixes: 0,
      gameStarted: false,
      gameOver: false,
      winners: [],
      turnTimer: null,
      turnTimerPhase: null,
      pendingActionTimer: null,
      cleanupTimer: null,
      matchStats: {}
    };

    rooms.set(roomCode, room);
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.persistentId = pid;

    socket.emit('roomCreated', {
      roomCode,
      playerId: socket.id,
      hostId: room.hostId,
      players: sanitizePlayers(room.players)
    });
  });

  socket.on('joinRoom', ({ roomCode, playerName, persistentId, avatar, autoRejoin }) => {
    const code = (roomCode || '').trim();
    const room = rooms.get(code);

    if (!room) {
      if (autoRejoin) {
        socket.emit('rejoinFailed', { roomCode: code });
      } else {
        socket.emit('error', { message: 'Room not found. Double-check the 3-digit code.' });
      }
      return;
    }

    const name = (playerName || `Player ${room.players.length + 1}`).trim().slice(0, 15) || `Player ${room.players.length + 1}`;
    const pid = persistentId || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // Reconnection check
    const existingPlayer = room.players.find(p =>
      !p.isBot && p.disconnected && (
        (p.persistentId && p.persistentId === pid) ||
        p.name.toLowerCase() === name.toLowerCase()
      )
    );

    if (existingPlayer) {
      if (room.cleanupTimer) {
        clearTimeout(room.cleanupTimer);
        room.cleanupTimer = null;
      }

      if (room.hostId === existingPlayer.id) {
        room.hostId = socket.id;
      }
      existingPlayer.id = socket.id;
      existingPlayer.persistentId = pid;
      existingPlayer.disconnected = false;
      existingPlayer.name = name;
      if (avatar) existingPlayer.avatar = avatar;

      socket.join(code);
      socket.roomCode = code;
      socket.persistentId = pid;

      socket.emit('roomJoined', {
        roomCode: code,
        playerId: socket.id,
        hostId: room.hostId,
        players: sanitizePlayers(room.players),
        reconnected: true
      });

      if (room.gameStarted && !room.gameOver) {
        socket.emit('gameStarted', {
          players: sanitizePlayers(room.players),
          tokens: room.tokens,
          currentPlayerIndex: room.currentPlayerIndex,
          diceValue: room.diceValue,
          diceRolled: room.diceRolled,
          reconnected: true
        });
      }

      io.in(code).emit('playerReconnected', {
        playerName: name,
        playerColor: existingPlayer.color,
        players: sanitizePlayers(room.players)
      });

      if (room.gameStarted && !room.gameOver && room.players[room.currentPlayerIndex]?.id === socket.id) {
        if (room.diceRolled && room.diceValue) {
          const validMoves = getValidMoves(room, existingPlayer.color, room.diceValue);
          if (validMoves.length > 0) {
            const isAuto = areMovesEquivalent(room.tokens[existingPlayer.color] || [], validMoves);
            socket.emit('validMoves', {
              moves: isAuto ? [validMoves[0]] : validMoves,
              autoMove: isAuto
            });
          }
          startTurnTimer(room, 'move', TURN_TIMEOUT_SECONDS);
        } else {
          startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
        }
      }
      return;
    }

    if (autoRejoin) {
      socket.emit('rejoinFailed', { roomCode: code });
      return;
    }

    if (room.gameStarted) {
      socket.emit('error', { message: 'Game already started. Use your previous name to rejoin.' });
      return;
    }
    if (room.players.length >= 4) {
      socket.emit('error', { message: 'This room is full (4/4 players).' });
      return;
    }
    if (room.players.some(p => p.id === socket.id)) {
      socket.emit('error', { message: 'You are already in this room.' });
      return;
    }

    const color = COLOR_ORDER[room.players.length];
    room.players.push({
      id: socket.id,
      persistentId: pid,
      name,
      color,
      avatar: avatar || '😎',
      isBot: false,
      disconnected: false
    });

    socket.join(code);
    socket.roomCode = code;
    socket.persistentId = pid;

    socket.emit('roomJoined', {
      roomCode: code,
      playerId: socket.id,
      hostId: room.hostId,
      players: sanitizePlayers(room.players)
    });
    io.in(code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

  socket.on('addBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted || room.players.length >= 4) return;

    const botNumber = room.players.filter(p => p.isBot).length + 1;
    const color = COLOR_ORDER[room.players.length];

    room.players.push({
      id: `bot_${Date.now()}_${botNumber}`,
      persistentId: null,
      name: BOT_NAMES[botNumber - 1] || `Bot ${botNumber}`,
      avatar: BOT_AVATARS[botNumber - 1] || '🤖',
      color,
      isBot: true,
      disconnected: false
    });

    io.in(room.code).emit('playerJoined', { players: sanitizePlayers(room.players) });
  });

  socket.on('removeBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted) return;

    const lastBotIdx = room.players.map(p => p.isBot).lastIndexOf(true);
    if (lastBotIdx !== -1) {
      room.players.splice(lastBotIdx, 1);
      room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
      io.in(room.code).emit('playerJoined', { players: sanitizePlayers(room.players) });
    }
  });

  socket.on('startGame', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can start the game.' });
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players (or add a bot) to start.' });
      return;
    }

    const activeColors = room.players.map(p => p.color);
    room.tokens = createInitialTokens(activeColors);
    room.gameStarted = true;
    room.gameOver = false;
    room.currentPlayerIndex = 0;
    room.diceRolled = false;
    room.diceValue = null;
    room.consecutiveSixes = 0;
    room.winners = [];
    room.matchStats = {};
    activeColors.forEach(c => { room.matchStats[c] = { captures: 0, finished: 0, sixes: 0 }; });

    io.in(socket.roomCode).emit('gameStarted', {
      players: sanitizePlayers(room.players),
      tokens: room.tokens,
      currentPlayerIndex: room.currentPlayerIndex
    });

    startTurnTimer(room, 'roll', TURN_TIMEOUT_SECONDS);
  });

  socket.on('rollDice', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) {
      socket.emit('error', { message: 'Not your turn!' });
      return;
    }
    if (room.diceRolled) return;

    handleRollDice(room, currentPlayer);
  });

  socket.on('moveToken', ({ tokenIndex }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) return;
    if (!room.diceRolled) return;

    handleMoveToken(room, currentPlayer, tokenIndex);
  });

  socket.on('chatMessage', ({ message }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    const text = String(message || '').trim().slice(0, 200);
    if (!text) return;

    io.in(socket.roomCode).emit('chatMessage', {
      playerName: player.name,
      playerColor: player.color,
      avatar: player.avatar || '😎',
      message: text
    });
  });

  socket.on('leaveRoom', () => handleLeaveSocket(socket));
  socket.on('disconnect', () => handleLeaveSocket(socket));
});

// ─── Health check ───────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'ok', rooms: rooms.size, time: new Date() });
});

// ─── Start Server ───────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 Ludo server running at http://localhost:${PORT}`);
});
