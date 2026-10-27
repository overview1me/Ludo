const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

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

// ─── Room Management ────────────────────────────────────────
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function createInitialTokens(colors) {
  const tokens = {};
  for (const c of colors) {
    tokens[c] = Array.from({ length: 4 }, () => ({
      state: 'home',    // home | active | homeColumn | finished
      trackPos: -1,
      homePos: -1       // 0 to 4 in home column
    }));
  }
  return tokens;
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
      // Must roll 6 to bring token out to start square
      if (diceValue === 6) {
        moves.push({ tokenIndex: i, type: 'enter', targetTrackPos: cfg.startPos });
      }
    } else if (token.state === 'active') {
      const stepsToEntry = getStepsToHomeEntry(token.trackPos, cfg.homeEntryPos);

      if (stepsToEntry === 0) {
        // Token is AT the home entry position on track
        if (diceValue === 6) {
          // Exactly 6 from entry reaches center (finish)
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (diceValue <= 5) {
          // Enters home column (cells 0 to 4)
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: diceValue - 1 });
        }
      } else if (diceValue <= stepsToEntry) {
        // Moves along the main track
        const newTrackPos = (token.trackPos + diceValue) % 52;
        moves.push({ tokenIndex: i, type: 'move', targetTrackPos: newTrackPos });
      } else {
        // Steps beyond the entry position into the home column
        const rem = diceValue - stepsToEntry; // 1 to 5 steps into home
        if (rem === 6) {
          moves.push({ tokenIndex: i, type: 'finish' });
        } else if (rem <= 5) {
          moves.push({ tokenIndex: i, type: 'enterHome', homePos: rem - 1 });
        }
        // If rem > 6, overshoot (cannot move)
      }
    } else if (token.state === 'homeColumn') {
      const newHomePos = token.homePos + diceValue;
      if (newHomePos < 5) {
        // Advances along home column (indices 0..4)
        moves.push({ tokenIndex: i, type: 'homeMove', homePos: newHomePos });
      } else if (newHomePos === 5) {
        // Exact roll to finish into the center triangle!
        moves.push({ tokenIndex: i, type: 'finish' });
      }
      // If newHomePos > 5, overshoot (cannot move)
    }
  }

  return moves;
}

function checkCapture(game, playerColor, trackPos) {
  // Safe positions cannot have captures
  if (SAFE_POSITIONS.includes(trackPos)) return null;

  for (const color of COLOR_ORDER) {
    if (color === playerColor) continue;
    const tokens = game.tokens[color];
    if (!tokens) continue;
    for (let i = 0; i < 4; i++) {
      if (tokens[i].state === 'active' && tokens[i].trackPos === trackPos) {
        // Capture! Send opponent token back to their home base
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
  return game.tokens[playerColor] && game.tokens[playerColor].every(t => t.state === 'finished');
}

function executeMove(game, playerColor, move) {
  const tokens = game.tokens[playerColor];
  const token = tokens[move.tokenIndex];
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

// ─── Bot AI ─────────────────────────────────────────────────

function scheduleBotTurnIfNeeded(room) {
  if (!room.gameStarted || room.gameOver) return;
  const currentPlayer = room.players[room.currentPlayerIndex];
  if (!currentPlayer || !currentPlayer.isBot) return;

  setTimeout(() => {
    // Check if room and turn still valid
    if (!room.gameStarted || room.gameOver) return;
    if (room.players[room.currentPlayerIndex]?.id !== currentPlayer.id) return;
    if (room.diceRolled) return;

    // Roll dice for bot
    handleRollDice(room, currentPlayer);
  }, 900);
}

function selectBestBotMove(moves, tokens, cfg) {
  if (moves.length === 1) return moves[0];

  // Scoring heuristic:
  // 1. Finish token = +100
  // 2. Capture opponent = +80
  // 3. Leave home base on 6 = +50
  // 4. Enter home column = +40
  // 5. Land on safe spot = +30
  // 6. Advance token closest to home = +distance
  let bestScore = -Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    let score = 0;
    if (move.type === 'finish') {
      score += 100;
    } else if (move.type === 'enter') {
      score += 50;
    } else if (move.type === 'enterHome') {
      score += 40;
    } else if (move.type === 'homeMove') {
      score += 35 + move.homePos;
    } else if (move.type === 'move') {
      if (SAFE_POSITIONS.includes(move.targetTrackPos)) score += 30;
      // Distance moved closer to home
      const dist = (move.targetTrackPos - cfg.startPos + 52) % 52;
      score += dist * 0.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function handleRollDice(room, currentPlayer) {
  const diceValue = Math.floor(Math.random() * 6) + 1;
  room.diceValue = diceValue;
  room.diceRolled = true;

  if (diceValue === 6) {
    room.consecutiveSixes++;
    if (room.consecutiveSixes >= 3) {
      io.in(room.code).emit('diceRolled', {
        diceValue,
        playerId: currentPlayer.id,
        playerColor: currentPlayer.color
      });
      io.in(room.code).emit('turnLost', {
        playerColor: currentPlayer.color,
        reason: 'Three consecutive sixes! Turn lost.'
      });
      advanceTurn(room);
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: room.players[room.currentPlayerIndex]
      });
      scheduleBotTurnIfNeeded(room);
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
    setTimeout(() => {
      io.in(room.code).emit('noMoves', { playerColor: currentPlayer.color });
      if (diceValue !== 6) {
        advanceTurn(room);
      } else {
        // 6 with no moves still keeps the turn
        room.diceRolled = false;
        room.diceValue = null;
      }
      io.in(room.code).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: room.players[room.currentPlayerIndex]
      });
      scheduleBotTurnIfNeeded(room);
    }, 1000);
  } else if (currentPlayer.isBot) {
    // Bot decides move
    setTimeout(() => {
      const bestMove = selectBestBotMove(validMoves, room.tokens[currentPlayer.color], PLAYER_CONFIG[currentPlayer.color]);
      handleMoveToken(room, currentPlayer, bestMove.tokenIndex);
    }, 800);
  } else if (validMoves.length === 1) {
    // Only 1 valid move -> auto-move
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: true });
  } else {
    // Multiple options -> prompt player
    const sock = io.sockets.sockets.get(currentPlayer.id);
    if (sock) sock.emit('validMoves', { moves: validMoves, autoMove: false });
  }
}

function handleMoveToken(room, currentPlayer, tokenIndex) {
  const validMoves = getValidMoves(room, currentPlayer.color, room.diceValue);
  const move = validMoves.find(m => m.tokenIndex === tokenIndex);
  if (!move) return;

  const result = executeMove(room, currentPlayer.color, move);

  io.in(room.code).emit('tokenMoved', {
    playerColor: currentPlayer.color,
    move,
    tokens: room.tokens,
    captured: result.captured,
    tokenFinished: result.tokenFinished
  });

  if (result.captured) {
    io.in(room.code).emit('tokenCaptured', {
      capturedColor: result.captured.color,
      capturedTokenIndex: result.captured.tokenIndex,
      byColor: currentPlayer.color
    });
  }

  if (result.allFinished) {
    room.winners.push(currentPlayer.color);
    io.in(room.code).emit('playerFinished', {
      playerColor: currentPlayer.color,
      playerName: currentPlayer.name,
      rank: room.winners.length
    });

    const activePlayers = room.players.filter(p => !room.winners.includes(p.color));
    if (activePlayers.length <= 1) {
      if (activePlayers.length === 1) {
        room.winners.push(activePlayers[0].color);
      }
      room.gameOver = true;
      io.in(room.code).emit('gameOver', { winners: room.winners, players: room.players });
      return;
    }
  }

  // Bonus roll conditions in standard Ludo:
  // 1. Rolled a 6
  // 2. Captured an opponent token
  // 3. Reached home with a token
  const gotExtraTurn = (room.diceValue === 6 || result.captured !== null || result.tokenFinished) && !result.allFinished;

  if (gotExtraTurn) {
    room.diceRolled = false;
    room.diceValue = null;
    let reason = 'Rolled a 6! Roll again.';
    if (result.captured) reason = 'Captured an opponent! Bonus roll.';
    else if (result.tokenFinished) reason = 'Reached Home! Bonus roll.';

    io.in(room.code).emit('extraTurn', {
      playerColor: currentPlayer.color,
      reason
    });
    io.in(room.code).emit('turnChanged', {
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: room.players[room.currentPlayerIndex]
    });
  } else {
    advanceTurn(room);
    io.in(room.code).emit('turnChanged', {
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: room.players[room.currentPlayerIndex]
    });
  }

  scheduleBotTurnIfNeeded(room);
}

// ─── Socket.IO Handler ─────────────────────────────────────

io.on('connection', (socket) => {
  socket.on('createRoom', ({ playerName }) => {
    const name = (playerName || 'Player 1').trim().slice(0, 15);
    const roomCode = generateRoomCode();
    const room = {
      code: roomCode,
      hostId: socket.id,
      players: [{ id: socket.id, name, color: 'red', isBot: false }],
      tokens: {},
      currentPlayerIndex: 0,
      diceValue: null,
      diceRolled: false,
      consecutiveSixes: 0,
      gameStarted: false,
      gameOver: false,
      winners: []
    };
    rooms.set(roomCode, room);
    socket.join(roomCode);
    socket.roomCode = roomCode;

    socket.emit('roomCreated', {
      roomCode,
      playerId: socket.id,
      players: room.players
    });
  });

  socket.on('joinRoom', ({ roomCode, playerName }) => {
    const code = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(code);

    if (!room) {
      socket.emit('error', { message: 'Room not found. Check the code and try again.' });
      return;
    }
    if (room.gameStarted) {
      socket.emit('error', { message: 'Game already in progress.' });
      return;
    }
    if (room.players.length >= 4) {
      socket.emit('error', { message: 'Room is full (max 4 players).' });
      return;
    }
    if (room.players.some(p => p.id === socket.id)) {
      socket.emit('error', { message: 'You are already in this room.' });
      return;
    }

    const name = (playerName || `Player ${room.players.length + 1}`).trim().slice(0, 15);
    const color = COLOR_ORDER[room.players.length];
    room.players.push({ id: socket.id, name, color, isBot: false });
    socket.join(code);
    socket.roomCode = code;

    socket.emit('roomJoined', {
      roomCode: code,
      playerId: socket.id,
      players: room.players
    });
    io.in(code).emit('playerJoined', { players: room.players });
  });

  socket.on('addBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted || room.players.length >= 4) return;

    const botNumber = room.players.filter(p => p.isBot).length + 1;
    const color = COLOR_ORDER[room.players.length];
    const botId = `bot_${Date.now()}_${botNumber}`;
    room.players.push({
      id: botId,
      name: `Bot ${botNumber} 🤖`,
      color,
      isBot: true
    });

    io.in(room.code).emit('playerJoined', { players: room.players });
  });

  socket.on('removeBot', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id || room.gameStarted) return;

    const lastBotIdx = room.players.map(p => p.isBot).lastIndexOf(true);
    if (lastBotIdx !== -1) {
      room.players.splice(lastBotIdx, 1);
      // Re-assign colors
      room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
      io.in(room.code).emit('playerJoined', { players: room.players });
    }
  });

  socket.on('startGame', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can start the game.' });
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players (or add Bots) to start.' });
      return;
    }

    const activeColors = room.players.map(p => p.color);
    room.tokens = createInitialTokens(activeColors);
    room.gameStarted = true;
    room.gameOver = false;
    room.currentPlayerIndex = 0;
    room.diceRolled = false;
    room.winners = [];

    io.in(socket.roomCode).emit('gameStarted', {
      players: room.players,
      tokens: room.tokens,
      currentPlayerIndex: room.currentPlayerIndex
    });

    scheduleBotTurnIfNeeded(room);
  });

  socket.on('rollDice', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) {
      socket.emit('error', { message: 'Not your turn!' });
      return;
    }
    if (room.diceRolled) {
      socket.emit('error', { message: 'You already rolled. Choose a token to move.' });
      return;
    }

    handleRollDice(room, currentPlayer);
  });

  socket.on('moveToken', ({ tokenIndex }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted || room.gameOver) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) return;
    if (!room.diceRolled) return;

    handleMoveToken(room, currentPlayer, tokenIndex);
  });

  socket.on('chatMessage', ({ message }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    io.in(socket.roomCode).emit('chatMessage', {
      playerName: player.name,
      playerColor: player.color,
      message: (message || '').slice(0, 200)
    });
  });

  socket.on('disconnect', () => {
    const roomCode = socket.roomCode;
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;

    const playerIndex = room.players.findIndex(p => p.id === socket.id);
    if (playerIndex === -1) return;
    const player = room.players[playerIndex];

    if (!room.gameStarted) {
      room.players.splice(playerIndex, 1);
      if (room.players.length === 0 || room.players.every(p => p.isBot)) {
        rooms.delete(roomCode);
      } else {
        if (room.hostId === socket.id) {
          const firstHuman = room.players.find(p => !p.isBot);
          room.hostId = firstHuman ? firstHuman.id : room.players[0].id;
        }
        // Re-assign colors
        room.players.forEach((p, idx) => { p.color = COLOR_ORDER[idx]; });
        io.in(roomCode).emit('playerLeft', {
          players: room.players,
          leftPlayer: player.name
        });
      }
    } else {
      player.disconnected = true;
      io.in(roomCode).emit('playerDisconnected', {
        playerName: player.name,
        playerColor: player.color,
        players: room.players
      });

      if (room.players[room.currentPlayerIndex]?.id === socket.id) {
        advanceTurn(room);
        io.in(roomCode).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: room.players[room.currentPlayerIndex]
        });
        scheduleBotTurnIfNeeded(room);
      }

      if (room.players.every(p => p.disconnected || p.isBot)) {
        rooms.delete(roomCode);
      }
    }
  });
});

// ─── Health check for cloud deployment ─────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

// ─── Start Server ───────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 Ludo server running at http://localhost:${PORT}`);
});
