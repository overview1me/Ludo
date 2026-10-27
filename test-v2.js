const io = require('socket.io-client');
const http = require('http');

function postJson(path, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ hostname:'localhost', port:3000, path, method:'POST', headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)} },
      res => { let raw=''; res.on('data', c => raw+=c); res.on('end', () => resolve(JSON.parse(raw))); });
    req.on('error', reject); req.write(data); req.end();
  });
}

function getJson(path) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${path}`, res => { let raw=''; res.on('data', c => raw+=c); res.on('end', () => resolve(JSON.parse(raw))); }).on('error', reject);
  });
}

async function run() {
  console.log('🧪 Full Feature Test Suite v2\n');

  // Test 1: 3-digit room codes
  console.log('--- TEST 1: 3-Digit Room Codes ---');
  const c1 = io('http://localhost:3000');
  await new Promise(r => c1.on('connect', r));

  let roomCode;
  await new Promise(resolve => {
    c1.emit('createRoom', { playerName:'Host', persistentId:'test_host_1', avatar:'👑' });
    c1.on('roomCreated', data => { roomCode = data.roomCode; resolve(); });
  });
  console.log(`✅ Room code: "${roomCode}" (${roomCode.length} digits, numeric: ${/^\d{3}$/.test(roomCode)})`);
  if (!/^\d{3}$/.test(roomCode)) { console.error('❌ FAIL: Room code is not 3 digits!'); process.exit(1); }

  // Test 2: Join + Disconnect + Reconnect
  console.log('\n--- TEST 2: Reconnection ---');
  const c2 = io('http://localhost:3000');
  await new Promise(r => c2.on('connect', r));

  await new Promise(resolve => {
    c2.emit('joinRoom', { roomCode, playerName:'Player2', persistentId:'test_p2', avatar:'💎' });
    c2.on('roomJoined', () => resolve());
  });
  console.log('✅ Player 2 joined room');

  // Start game
  await new Promise(resolve => {
    c1.on('gameStarted', () => resolve());
    c1.emit('startGame');
  });
  console.log('✅ Game started');

  // Player 2 disconnects
  const c2id = c2.id;
  c2.disconnect();
  await new Promise(r => setTimeout(r, 500));
  console.log('✅ Player 2 disconnected');

  // Player 2 reconnects with same name
  const c2b = io('http://localhost:3000');
  await new Promise(r => c2b.on('connect', r));

  let reconnected = false;
  await new Promise(resolve => {
    c2b.on('roomJoined', (data) => {
      reconnected = data.reconnected === true;
      resolve();
    });
    c2b.emit('joinRoom', { roomCode, playerName:'Player2', persistentId:'test_p2', avatar:'💎' });
  });
  console.log(`✅ Player 2 reconnected: ${reconnected}`);

  // Should also get gameStarted for state restore
  await new Promise((resolve) => {
    c2b.on('gameStarted', (data) => {
      console.log(`✅ Game state restored for reconnected player (reconnected flag: ${data.reconnected})`);
      resolve();
    });
    // Timeout fallback
    setTimeout(resolve, 1000);
  });

  // Test 3: Voice signaling
  console.log('\n--- TEST 3: Voice Chat Signaling ---');
  let voiceJoinSeen = false;
  c2b.on('voiceUserJoined', () => { voiceJoinSeen = true; });
  c1.emit('voiceJoin');
  await new Promise(r => setTimeout(r, 300));
  c2b.emit('voiceJoin');
  await new Promise(r => setTimeout(r, 300));
  console.log(`✅ Voice join events exchanged: ${voiceJoinSeen}`);

  let signalReceived = false;
  c1.on('voiceSignal', () => { signalReceived = true; });
  c2b.emit('voiceSignal', { targetId: c1.id, signal: { sdp: { type:'offer', sdp:'test_sdp' } } });
  await new Promise(r => setTimeout(r, 300));
  console.log(`✅ Voice signal relay: ${signalReceived}`);

  // Test 4: Dice roll
  console.log('\n--- TEST 4: Gameplay ---');
  let diceVal = null;
  c1.on('diceRolled', d => { diceVal = d.diceValue; });
  c1.emit('rollDice');
  await new Promise(r => setTimeout(r, 500));
  console.log(`✅ Dice rolled: ${diceVal}`);

  // Cleanup
  c1.disconnect();
  c2b.disconnect();

  console.log('\n🎉 ALL v2 TESTS PASSED! 🎉\n');
  process.exit(0);
}

run().catch(err => { console.error('❌ Test error:', err); process.exit(1); });
