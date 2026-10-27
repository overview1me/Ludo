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
  red:    { startPos: 0,  homeEntryPos: 51 },
  green:  { startPos: 13, homeEntryPos: 12 },
  yellow: { startPos: 26, homeEntryPos: 25 },
  blue:   { startPos: 39, homeEntryPos: 38 }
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
      homePos: -1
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
  const moves = [];

  for (let i = 0; i < 4; i++) {
    const token = tokens[i];

    if (token.state === 'home') {
      // Can only leave home with a 6
      if (diceValue === 6) {
        // Check if own token is already on start
        const ownOnStart = tokens.some((t, idx) =>
          idx !== i && t.state === 'active' && t.trackPos === cfg.startPos
        );
        if (!ownOnStart) {
          moves.push({ tokenIndex: i, type: 'enter', targetTrackPos: cfg.startPos });
        }
      }
    } else if (token.state === 'active') {
      const stepsToEntry = getStepsToHomeEntry(token.trackPos, cfg.homeEntryPos);

      if (stepsToEntry === 0) {
        // Token is AT the home entry position
        const homePos = diceValue - 1;
        if (homePos <= 5) {
          // Check no own token at that home column pos
          const ownInWay = tokens.some((t, idx) =>
            idx !== i && t.state === 'homeColumn' && t.homePos === homePos
          );
          if (!ownInWay) {
            moves.push({ tokenIndex: i, type: 'enterHome', homePos });
          }
        }
      } else if (diceValue <= stepsToEntry) {
        // Normal move on main track
        const newTrackPos = (token.trackPos + diceValue) % 52;
        // Check no own token at destination
        const ownOnDest = tokens.some((t, idx) =>
          idx !== i && t.state === 'active' && t.trackPos === newTrackPos
        );
        if (!ownOnDest) {
          moves.push({ tokenIndex: i, type: 'move', targetTrackPos: newTrackPos });
        }
      } else {
        // Passes home entry, enters home column
        const homePos = diceValue - stepsToEntry - 1;
        if (homePos <= 5) {
          const ownInWay = tokens.some((t, idx) =>
            idx !== i && t.state === 'homeColumn' && t.homePos === homePos
          );
          if (!ownInWay) {
            moves.push({ tokenIndex: i, type: 'enterHome', homePos });
          }
        }
      }
    } else if (token.state === 'homeColumn') {
      const newHomePos = token.homePos + diceValue;
      if (newHomePos <= 5) {
        const ownInWay = tokens.some((t, idx) =>
          idx !== i && t.state === 'homeColumn' && t.homePos === newHomePos
        );
        if (!ownInWay) {
          moves.push({ tokenIndex: i, type: 'homeMove', homePos: newHomePos });
        }
      } else if (newHomePos === 6) {
        // Exact roll to finish!
        // Note: homePos 0-5 are the 6 home column cells. Position 6 = center (finished)
        // Actually, home column has positions 0-5. Reaching position 5 is the last cell.
        // To "finish", the token needs to move PAST position 5, i.e., land exactly on 6.
        // But in standard Ludo, the center is the 6th cell (index 5). Landing on it means finished.
        // Let me re-think: positions 0-5 are the 6 home column cells. The last one (5) is adjacent
        // to the center triangle. Moving to position 5 means you're in the last home column cell.
        // Some versions say you need to land EXACTLY to finish (reach the center).
        // I'll treat it as: reaching homePos 5 means finished (entering center).
        // Actually, more commonly: the home column has 5 cells (0-4), and reaching position 5 means
        // you've entered the center (finished). OR: 6 cells (0-5), reaching 5 is in the column,
        // and you need one more exact step to finish.
        // I'll go with: 6 cells (0-5) in home column. If homePos would be 6, that means finished.
        // But we already handle homePos <= 5 for normal moves. So if newHomePos === 6:
        moves.push({ tokenIndex: i, type: 'finish' });
      }
      // If newHomePos > 6, can't move (overshoot)
    }
    // finished tokens can't move
  }

  return moves;
}

function checkCapture(game, playerColor, trackPos) {
  // Check if landing on this position captures an opponent
  if (SAFE_POSITIONS.includes(trackPos)) return null;

  for (const color of COLOR_ORDER) {
    if (color === playerColor) continue;
    const tokens = game.tokens[color];
    for (let i = 0; i < 4; i++) {
      if (tokens[i].state === 'active' && tokens[i].trackPos === trackPos) {
        // Capture! Send opponent token home
        tokens[i].state = 'home';
        tokens[i].trackPos = -1;
        return { color, tokenIndex: i };
      }
    }
  }
  return null;
}

function checkPlayerFinished(game, playerColor) {
  return game.tokens[playerColor].every(t => t.state === 'finished');
}

function executeMove(game, playerColor, move) {
  const tokens = game.tokens[playerColor];
  const token = tokens[move.tokenIndex];
  let captured = null;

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
      break;
  }

  return { captured, finished: checkPlayerFinished(game, playerColor) };
}

function advanceTurn(game) {
  // Move to next active player
  const numPlayers = game.players.length;
  let next = (game.currentPlayerIndex + 1) % numPlayers;
  // Skip finished players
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

// ─── Socket.IO Handler ─────────────────────────────────────

io.on('connection', (socket) => {
  console.log(`Connected: ${socket.id}`);

  socket.on('createRoom', ({ playerName }) => {
    const roomCode = generateRoomCode();
    const room = {
      code: roomCode,
      hostId: socket.id,
      players: [{ id: socket.id, name: playerName, color: 'red' }],
      tokens: {},
      currentPlayerIndex: 0,
      diceValue: null,
      diceRolled: false,
      consecutiveSixes: 0,
      gameStarted: false,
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
    console.log(`Room ${roomCode} created by ${playerName}`);
  });

  socket.on('joinRoom', ({ roomCode, playerName }) => {
    const code = roomCode.toUpperCase().trim();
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

    const color = COLOR_ORDER[room.players.length];
    room.players.push({ id: socket.id, name: playerName, color });
    socket.join(code);
    socket.roomCode = code;

    socket.emit('roomJoined', {
      roomCode: code,
      playerId: socket.id,
      players: room.players
    });
    socket.to(code).emit('playerJoined', { players: room.players });
    console.log(`${playerName} joined room ${code} as ${color}`);
  });

  socket.on('startGame', () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    if (room.hostId !== socket.id) {
      socket.emit('error', { message: 'Only the host can start the game.' });
      return;
    }
    if (room.players.length < 2) {
      socket.emit('error', { message: 'Need at least 2 players to start.' });
      return;
    }

    const activeColors = room.players.map(p => p.color);
    room.tokens = createInitialTokens(activeColors);
    room.gameStarted = true;
    room.currentPlayerIndex = 0;
    room.diceRolled = false;
    room.winners = [];

    io.in(socket.roomCode).emit('gameStarted', {
      players: room.players,
      tokens: room.tokens,
      currentPlayerIndex: room.currentPlayerIndex
    });
    console.log(`Game started in room ${socket.roomCode}`);
  });

  socket.on('rollDice', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) {
      socket.emit('error', { message: 'Not your turn!' });
      return;
    }
    if (room.diceRolled) {
      socket.emit('error', { message: 'You already rolled. Choose a token to move.' });
      return;
    }

    const diceValue = Math.floor(Math.random() * 6) + 1;
    room.diceValue = diceValue;
    room.diceRolled = true;

    // Check for 3 consecutive sixes
    if (diceValue === 6) {
      room.consecutiveSixes++;
      if (room.consecutiveSixes >= 3) {
        // Three sixes in a row - turn is lost
        io.in(socket.roomCode).emit('diceRolled', {
          diceValue,
          playerId: socket.id,
          playerColor: currentPlayer.color
        });
        io.in(socket.roomCode).emit('turnLost', {
          playerColor: currentPlayer.color,
          reason: 'Three consecutive sixes! Turn lost.'
        });
        advanceTurn(room);
        io.in(socket.roomCode).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: room.players[room.currentPlayerIndex]
        });
        return;
      }
    } else {
      room.consecutiveSixes = 0;
    }

    // Get valid moves
    const validMoves = getValidMoves(room, currentPlayer.color, diceValue);

    io.in(socket.roomCode).emit('diceRolled', {
      diceValue,
      playerId: socket.id,
      playerColor: currentPlayer.color
    });

    if (validMoves.length === 0) {
      // No valid moves, pass turn
      setTimeout(() => {
        io.in(socket.roomCode).emit('noMoves', { playerColor: currentPlayer.color });
        if (diceValue !== 6) {
          advanceTurn(room);
        } else {
          // Got a 6 but no moves, still gets another roll
          room.diceRolled = false;
          room.diceValue = null;
        }
        io.in(socket.roomCode).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: room.players[room.currentPlayerIndex]
        });
      }, 1000);
    } else if (validMoves.length === 1) {
      // Auto-move if only one option
      socket.emit('validMoves', { moves: validMoves, autoMove: true });
    } else {
      // Let player choose
      socket.emit('validMoves', { moves: validMoves, autoMove: false });
    }
  });

  socket.on('moveToken', ({ tokenIndex }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.gameStarted) return;

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (currentPlayer.id !== socket.id) return;
    if (!room.diceRolled) return;

    const validMoves = getValidMoves(room, currentPlayer.color, room.diceValue);
    const move = validMoves.find(m => m.tokenIndex === tokenIndex);
    if (!move) {
      socket.emit('error', { message: 'Invalid move.' });
      return;
    }

    const result = executeMove(room, currentPlayer.color, move);

    io.in(socket.roomCode).emit('tokenMoved', {
      playerColor: currentPlayer.color,
      move,
      tokens: room.tokens,
      captured: result.captured
    });

    if (result.captured) {
      io.in(socket.roomCode).emit('tokenCaptured', {
        capturedColor: result.captured.color,
        capturedTokenIndex: result.captured.tokenIndex,
        byColor: currentPlayer.color
      });
    }

    if (result.finished) {
      room.winners.push(currentPlayer.color);
      io.in(socket.roomCode).emit('playerFinished', {
        playerColor: currentPlayer.color,
        playerName: currentPlayer.name,
        rank: room.winners.length
      });

      // Check if game is over (only 1 player left)
      const activePlayers = room.players.filter(p => !room.winners.includes(p.color));
      if (activePlayers.length <= 1) {
        if (activePlayers.length === 1) {
          room.winners.push(activePlayers[0].color);
        }
        io.in(socket.roomCode).emit('gameOver', { winners: room.winners, players: room.players });
        return;
      }
    }

    // Determine next turn
    const gotExtraTurn = room.diceValue === 6 || result.captured !== null;
    if (gotExtraTurn && !result.finished) {
      // Extra turn for rolling 6 or capturing
      room.diceRolled = false;
      room.diceValue = null;
      io.in(socket.roomCode).emit('extraTurn', {
        playerColor: currentPlayer.color,
        reason: result.captured ? 'Captured opponent! Roll again.' : 'Rolled a 6! Roll again.'
      });
      io.in(socket.roomCode).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: room.players[room.currentPlayerIndex]
      });
    } else {
      advanceTurn(room);
      io.in(socket.roomCode).emit('turnChanged', {
        currentPlayerIndex: room.currentPlayerIndex,
        currentPlayer: room.players[room.currentPlayerIndex]
      });
    }
  });

  socket.on('chatMessage', ({ message }) => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    io.in(socket.roomCode).emit('chatMessage', {
      playerName: player.name,
      playerColor: player.color,
      message: message.slice(0, 200)
    });
  });

  socket.on('disconnect', () => {
    console.log(`Disconnected: ${socket.id}`);
    const roomCode = socket.roomCode;
    if (!roomCode) return;
    const room = rooms.get(roomCode);
    if (!room) return;

    const playerIndex = room.players.findIndex(p => p.id === socket.id);
    if (playerIndex === -1) return;

    const player = room.players[playerIndex];

    if (!room.gameStarted) {
      // Remove player from lobby
      room.players.splice(playerIndex, 1);
      if (room.players.length === 0) {
        rooms.delete(roomCode);
        console.log(`Room ${roomCode} deleted (empty)`);
      } else {
        // Reassign host if needed
        if (room.hostId === socket.id) {
          room.hostId = room.players[0].id;
        }
        io.in(roomCode).emit('playerLeft', {
          players: room.players,
          leftPlayer: player.name
        });
      }
    } else {
      // During game: mark as disconnected but keep in game
      player.disconnected = true;
      io.in(roomCode).emit('playerDisconnected', {
        playerName: player.name,
        playerColor: player.color,
        players: room.players
      });

      // If it was their turn, skip to next
      if (room.players[room.currentPlayerIndex]?.id === socket.id) {
        advanceTurn(room);
        io.in(roomCode).emit('turnChanged', {
          currentPlayerIndex: room.currentPlayerIndex,
          currentPlayer: room.players[room.currentPlayerIndex]
        });
      }

      // Clean up if all disconnected
      if (room.players.every(p => p.disconnected)) {
        rooms.delete(roomCode);
        console.log(`Room ${roomCode} deleted (all disconnected)`);
      }
    }
  });
});

// ─── Start Server ───────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🎲 Ludo server running at http://localhost:${PORT}`);
});
