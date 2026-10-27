const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error('Failed to create data directory:', err);
  }
}

// In-memory profiles map
let profiles = new Map();

function loadProfiles() {
  try {
    if (fs.existsSync(PROFILES_FILE)) {
      const data = fs.readFileSync(PROFILES_FILE, 'utf8');
      const parsed = JSON.parse(data);
      profiles = new Map(Object.entries(parsed));
      console.log(`📂 Loaded ${profiles.size} player profiles from storage.`);
    }
  } catch (err) {
    console.error('Error loading profiles from disk:', err);
    profiles = new Map();
  }
}

function saveProfiles() {
  try {
    const obj = Object.fromEntries(profiles);
    const tempFile = `${PROFILES_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(tempFile, PROFILES_FILE);
  } catch (err) {
    console.error('Error saving profiles to disk:', err);
  }
}

function calculateVipTier(coins, wins) {
  if (coins >= 10000 || wins >= 25) return '👑 Diamond High Roller';
  if (coins >= 5000 || wins >= 15) return '💎 Platinum VIP';
  if (coins >= 2500 || wins >= 5)  return '🥇 Gold VIP';
  if (coins >= 1500 || wins >= 2)  return '🥈 Silver Roller';
  return '🥉 Bronze Bettor';
}

function getProfile(playerId, defaultName = 'High Roller') {
  if (!playerId) return null;

  if (!profiles.has(playerId)) {
    const newProfile = {
      id: playerId,
      username: defaultName,
      avatar: '👑',
      vipTier: '🥉 Bronze Bettor',
      coins: 1000, // 1,000 complimentary chips
      stats: {
        gamesPlayed: 0,
        wins: 0,
        secondPlace: 0,
        thirdPlace: 0,
        captures: 0,
        tokensFinished: 0,
        sixesRolled: 0,
        totalCoinsWon: 0,
        winStreak: 0,
        bestWinStreak: 0
      },
      history: [],
      lastBonusClaim: 0,
      createdAt: new Date().toISOString()
    };
    profiles.set(playerId, newProfile);
    saveProfiles();
    return newProfile;
  }

  const p = profiles.get(playerId);
  p.vipTier = calculateVipTier(p.coins, p.stats.wins);
  return p;
}

function updateProfile(playerId, updates = {}) {
  const p = getProfile(playerId);
  if (!p) return null;

  if (updates.username && typeof updates.username === 'string') {
    p.username = updates.username.trim().slice(0, 15) || p.username;
  }
  if (updates.avatar && typeof updates.avatar === 'string') {
    p.avatar = updates.avatar;
  }

  p.vipTier = calculateVipTier(p.coins, p.stats.wins);
  saveProfiles();
  return p;
}

function addCoins(playerId, amount, reason = '') {
  const p = getProfile(playerId);
  if (!p) return 0;

  p.coins = Math.max(0, p.coins + amount);
  if (amount > 0) {
    p.stats.totalCoinsWon += amount;
  }
  p.vipTier = calculateVipTier(p.coins, p.stats.wins);
  saveProfiles();
  return p.coins;
}

function recordGameStats(playerId, { rank, playersCount, coinsEarned, captures = 0, finished = 0, sixes = 0, roomCode = '' }) {
  const p = getProfile(playerId);
  if (!p) return null;

  p.stats.gamesPlayed++;
  p.stats.captures += captures;
  p.stats.tokensFinished += finished;
  p.stats.sixesRolled += sixes;

  if (rank === 1) {
    p.stats.wins++;
    p.stats.winStreak++;
    if (p.stats.winStreak > p.stats.bestWinStreak) {
      p.stats.bestWinStreak = p.stats.winStreak;
    }
  } else {
    p.stats.winStreak = 0;
    if (rank === 2) p.stats.secondPlace++;
    else if (rank === 3) p.stats.thirdPlace++;
  }

  if (coinsEarned) {
    p.coins += coinsEarned;
    p.stats.totalCoinsWon += coinsEarned;
  }

  p.vipTier = calculateVipTier(p.coins, p.stats.wins);

  // Add to match history log (keep last 20)
  p.history.unshift({
    id: `match_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    date: new Date().toISOString(),
    roomCode,
    rank,
    playersCount,
    coinsEarned,
    captures,
    finished
  });

  if (p.history.length > 20) {
    p.history = p.history.slice(0, 20);
  }

  saveProfiles();
  return p;
}

function claimHourlyBonus(playerId) {
  const p = getProfile(playerId);
  if (!p) return { success: false, message: 'Player not found' };

  const now = Date.now();
  const COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes cooldown
  const timeSince = now - (p.lastBonusClaim || 0);

  if (timeSince < COOLDOWN_MS) {
    const remainingSec = Math.ceil((COOLDOWN_MS - timeSince) / 1000);
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    return {
      success: false,
      message: `Next bonus available in ${mins}m ${secs}s`,
      remainingSec
    };
  }

  const BONUS_AMOUNT = 250;
  p.coins += BONUS_AMOUNT;
  p.stats.totalCoinsWon += BONUS_AMOUNT;
  p.lastBonusClaim = now;
  p.vipTier = calculateVipTier(p.coins, p.stats.wins);
  saveProfiles();

  return {
    success: true,
    bonusAmount: BONUS_AMOUNT,
    newBalance: p.coins,
    profile: p
  };
}

// Initial load
loadProfiles();

module.exports = {
  getProfile,
  updateProfile,
  addCoins,
  recordGameStats,
  claimHourlyBonus
};
