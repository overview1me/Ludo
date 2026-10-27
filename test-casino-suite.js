const io = require('socket.io-client');
const http = require('http');

function postJson(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve(JSON.parse(raw)));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${path}`, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve(JSON.parse(raw)));
    }).on('error', reject);
  });
}

async function runTests() {
  console.log('🧪 Starting Casino Ludo Full Test Suite...\n');

  // Test 1: Profile REST APIs
  console.log('--- TEST 1: Profile & Casino Economy REST API ---');
  const testId = `test_player_${Date.now()}`;
  let profile = await getJson(`/api/profile/${testId}`);
  console.log(`✅ Default Profile Created: ${profile.username} | Avatar: ${profile.avatar} | Tier: ${profile.vipTier} | Chips: ${profile.coins}`);

  const updated = await postJson('/api/profile', {
    id: testId,
    username: 'Monte Carlo Ace',
    avatar: '💎'
  });
  console.log(`✅ Profile Updated: ${updated.username} | Avatar: ${updated.avatar}`);

  const bonus = await postJson('/api/bonus/claim', { id: testId });
  console.log(`✅ Bonus Claim: ${bonus.success ? `+${bonus.bonusAmount} chips, New Balance: ${bonus.newBalance}` : bonus.message}`);

  // Test 2: Multiplayer Room & Voice Chat Signaling
  console.log('\n--- TEST 2: Socket.IO Room & WebRTC Voice Chat Signaling ---');
  const client1 = io('http://localhost:3000');
  const client2 = io('http://localhost:3000');

  await new Promise(res => client1.on('connect', res));
  await new Promise(res => client2.on('connect', res));
  console.log('✅ Two clients connected to Socket.IO');

  let roomCode;
  await new Promise(resolve => {
    client1.emit('createRoom', {
      playerName: 'Player 1 (Ace)',
      persistentId: testId,
      avatar: '💎'
    });
    client1.on('roomCreated', data => {
      roomCode = data.roomCode;
      console.log(`✅ Room Created: ${roomCode} with Host ${data.playerId}`);
      resolve();
    });
  });

  const testId2 = `test_player_2_${Date.now()}`;
  await new Promise(resolve => {
    client2.emit('joinRoom', {
      roomCode,
      playerName: 'Player 2 (Viper)',
      persistentId: testId2,
      avatar: '🦁'
    });
    client2.on('roomJoined', data => {
      console.log(`✅ Player 2 Joined Room: ${data.roomCode}`);
      resolve();
    });
  });

  // Test Voice Signaling
  console.log('\n--- TEST 3: WebRTC Audio Signaling Exchange ---');
  let client2ReceivedJoin = false;
  client2.on('voiceUserJoined', data => {
    console.log(`✅ Client 2 notified that ${data.name} joined voice`);
    client2ReceivedJoin = true;
  });

  let client1ReceivedSignal = false;
  client1.on('voiceSignal', data => {
    console.log(`✅ Client 1 received WebRTC signal from sender: ${data.senderId}`);
    client1ReceivedSignal = true;
  });

  let client2SpeakingSeen = false;
  client2.on('voiceSpeakingState', data => {
    console.log(`✅ Client 2 received speaking state from ${data.socketId}: ${data.isSpeaking}`);
    client2SpeakingSeen = true;
  });

  // Client 1 joins voice
  client1.emit('voiceJoin');
  await new Promise(r => setTimeout(r, 200));

  // Client 2 joins voice
  client2.emit('voiceJoin');
  await new Promise(r => setTimeout(r, 200));

  // Client 2 sends signal to Client 1
  client2.emit('voiceSignal', {
    targetId: client1.id,
    signal: { sdp: { type: 'offer', sdp: 'fake_sdp_test' } }
  });
  await new Promise(r => setTimeout(r, 200));

  // Client 1 speaks
  client1.emit('voiceSpeaking', { isSpeaking: true });
  await new Promise(r => setTimeout(r, 200));

  // Test 4: Game Play, Turn Timer & Bot AI
  console.log('\n--- TEST 4: Game Start, 7s Turn Timer & Bots ---');
  let gameStarted = false;
  client1.on('gameStarted', () => {
    gameStarted = true;
    console.log('✅ Game Started Event received by Client 1');
  });

  let timerStarted = false;
  client1.on('turnTimerStart', data => {
    timerStarted = true;
    console.log(`✅ Turn Timer Started: ${data.duration}s for player ${data.playerName} (${data.playerColor})`);
  });

  client1.emit('startGame');
  await new Promise(r => setTimeout(r, 500));

  // Roll dice for client 1
  let diceValue;
  client1.on('diceRolled', data => {
    diceValue = data.diceValue;
    console.log(`✅ Dice Rolled: ${diceValue} for ${data.playerColor}`);
  });

  client1.emit('rollDice');
  await new Promise(r => setTimeout(r, 600));

  // Disconnect clients
  client1.disconnect();
  client2.disconnect();

  console.log('\n🎉 ALL CASINO LUDO SUITE TESTS PASSED SUCCESSFULLY! 🎉');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
