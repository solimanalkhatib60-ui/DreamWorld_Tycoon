
'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DISK_DIR = process.env.RENDER_DISK_PATH && fs.existsSync(process.env.RENDER_DISK_PATH)
  ? process.env.RENDER_DISK_PATH
  : __dirname;
const SAVE_FILE = path.join(DISK_DIR, 'saved_parks.json');
const ROOM_SAVE_FILE = path.join(DISK_DIR, 'saved_rooms.json');
const IS_PERSISTENT_STORAGE = Boolean(process.env.RENDER_DISK_PATH && fs.existsSync(process.env.RENDER_DISK_PATH));

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingInterval: 15000,
  pingTimeout: 25000
});

app.use(express.json({ limit: '5mb' }));

// Security & static file serving directly from root for flat repo layout
const BLOCKED_FILES = new Set(['server.js', 'package.json', 'package-lock.json', 'render.yaml', 'saved_parks.json', 'saved_rooms.json']);
app.use((req, res, next) => {
  const base = path.basename(req.path || '');
  if (BLOCKED_FILES.has(base) || base.startsWith('.')) {
    return res.status(403).send('Forbidden');
  }
  next();
});

// Explicit root route with no-store so Render deploys always show the latest loading screen immediately
app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use(express.static(__dirname, {
  index: 'index.html',
  maxAge: 0,
  etag: true,
  setHeaders: (res, filePath) => {
    if (/\.(html|js|css)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
  }
}));

// In-memory active rooms, online players, and preserved edit permissions
// Each room holds multiple players; each player owns their own separate park.
const rooms = new Map();
const players = new Map(); // ONLY currently connected/online players
const persistentPermissions = new Map(); // ownerId -> Set<allowedPlayerId>
const persistentRooms = new Map(); // roomCode -> durable room membership

// Health endpoint for Render (reports honestly whether persistent disk storage is mounted)
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    buildVersion: '20261221r31',
    rooms: rooms.size,
    players: players.size,
    persistentStorage: IS_PERSISTENT_STORAGE,
    uptime: Math.floor(process.uptime())
  });
});

// JSON save store (NOTE: ephemeral on Render Free tier unless RENDER_DISK_PATH points to a mounted persistent disk)
let persistentParks = {};
function loadRoomsFromDisk() {
  try {
    if (!fs.existsSync(ROOM_SAVE_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(ROOM_SAVE_FILE, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [code, raw] of Object.entries(parsed)) {
      const cleanCode = String(code).toUpperCase();
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(cleanCode) || !raw || typeof raw !== 'object') continue;
      const members = Array.isArray(raw.members) ? raw.members.filter(id => typeof id === 'string').slice(0, 100) : [];
      if (!members.length) continue;
      persistentRooms.set(cleanCode, { code: cleanCode, hostId: members.includes(raw.hostId) ? raw.hostId : members[0], members: new Set(members), plotSlots: raw.plotSlots && typeof raw.plotSlots === 'object' ? raw.plotSlots : {}, createdAt: Number(raw.createdAt) || Date.now() });
    }
  } catch (err) { console.warn('Could not load saved_rooms.json:', err.message); }
}
function saveRoomsToDisk() {
  try {
    const out = {};
    for (const [code, room] of persistentRooms) out[code] = { hostId: room.hostId, members: Array.from(room.members), plotSlots: room.plotSlots || {}, createdAt: room.createdAt };
    fs.writeFileSync(ROOM_SAVE_FILE, JSON.stringify(out, null, 2), 'utf8');
  } catch (err) { console.warn('Could not write saved_rooms.json:', err.message); }
}
function persistRoom(room) { if (room) { persistentRooms.set(room.code, room); saveRoomsToDisk(); } }
function removePlayerFromOtherRooms(playerId, keepCode = null) {
  let changed = false;
  for (const [code, room] of persistentRooms) {
    if (code === keepCode || !room.members.has(playerId)) continue;
    room.members.delete(playerId);
    if (room.plotSlots) delete room.plotSlots[playerId];
    if (!room.members.size) { persistentRooms.delete(code); rooms.delete(code); }
    else { if (room.hostId === playerId) room.hostId = Array.from(room.members)[0]; rooms.set(code, room); }
    changed = true;
  }
  if (changed) saveRoomsToDisk();
}

function loadSavesFromDisk() {
  try {
    if (fs.existsSync(SAVE_FILE)) {
      const raw = fs.readFileSync(SAVE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        persistentParks = parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load saved_parks.json:', err.message);
    persistentParks = {};
  }
}

let saveTimer = null;
function scheduleDiskSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.writeFileSync(SAVE_FILE, JSON.stringify(persistentParks, null, 2), 'utf8');
    } catch (err) {
      console.warn('Could not write saved_parks.json:', err.message);
    }
  }, 1500);
}

loadSavesFromDisk();
loadRoomsFromDisk();

const EXPANSION_HALVES = [20, 28, 38, 48, 60, 72];

function sanitizeParkData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const items = Array.isArray(data.items) ? data.items.slice(0, 600) : [];
  const rawExp = Number(data.expansionLevel);
  const expLevel = Number.isFinite(rawExp)
    ? Math.max(0, Math.min(EXPANSION_HALVES.length - 1, Math.floor(rawExp)))
    : 0;
  const parkHalf = EXPANSION_HALVES[expLevel];
  const rawScore = Number(data.ratingScore);
  const ratingScore = Number.isFinite(rawScore) ? Math.max(0, Math.round(rawScore)) : 0; // Unlimited non-negative reputation score!
  const rawRating = Number(data.rating);
  const rating = Number.isFinite(rawRating) ? Math.min(5, Math.max(0, rawRating)) : 0; // Separate 0–5 star rating

  const adSlotContracts = {};
  if (data.adSlotContracts && typeof data.adSlotContracts === 'object' && !Array.isArray(data.adSlotContracts)) {
    for (const [slotId, contract] of Object.entries(data.adSlotContracts)) {
      if (!slotId || !contract || typeof contract !== 'object') continue;
      adSlotContracts[String(slotId).slice(0, 32)] = {
        slotId: String(contract.slotId || slotId).slice(0, 32),
        companyId: typeof contract.companyId === 'string' ? contract.companyId.slice(0, 32) : '',
        companyName: typeof contract.companyName === 'string' ? contract.companyName.slice(0, 40) : '',
        holderId: typeof contract.holderId === 'string' ? contract.holderId.slice(0, 64) : '',
        holderName: typeof contract.holderName === 'string' ? contract.holderName.slice(0, 40) : '',
        role: contract.role === 'agency' ? 'agency' : 'sponsor',
        tagline: typeof contract.tagline === 'string' ? contract.tagline.slice(0, 60) : '',
        color: typeof contract.color === 'string' ? contract.color.slice(0, 16) : '#0284c7',
        originalPrice: Number.isFinite(Number(contract.originalPrice)) ? Math.max(0, Math.round(Number(contract.originalPrice))) : 0,
        finalPrice: Number.isFinite(Number(contract.finalPrice)) ? Math.max(0, Math.round(Number(contract.finalPrice))) : 0,
        remainingDays: Number.isFinite(Number(contract.remainingDays)) ? Math.max(0, Math.round(Number(contract.remainingDays))) : 0,
        days: Number.isFinite(Number(contract.days)) ? Math.max(0, Math.round(Number(contract.days))) : 0,
        boost: Number.isFinite(Number(contract.boost)) ? Number(contract.boost) : 0,
        status: typeof contract.status === 'string' ? contract.status.slice(0, 20) : 'pending',
        paid: Boolean(contract.paid)
      };
    }
  }

  return {
    playerName: typeof data.playerName === 'string' ? data.playerName.slice(0, 24) : undefined,
    parkName: typeof data.parkName === 'string' ? data.parkName.slice(0, 40) : 'Grand Vista Park',
    cityName: typeof data.cityName === 'string' ? data.cityName.slice(0, 32) : 'Sunburst City',
    money: Number.isFinite(Number(data.money)) ? Number(data.money) : 10000,
    isOpen: Boolean(data.parkStatus === 'open' || data.isOpen),
    parkStatus: (data.parkStatus === 'open' || data.isOpen) ? 'open' : 'closed',
    entranceFee: Number.isFinite(Number(data.entranceFee)) ? Math.max(0, Number(data.entranceFee)) : 15,
    day: Number.isFinite(Number(data.day)) ? Math.max(1, Number(data.day)) : 1,
    dayTick: Number.isFinite(Number(data.dayTick)) ? Math.max(0, Math.round(Number(data.dayTick))) : 0,
    rating,
    ratingScore,
    visitorCount: Number.isFinite(Number(data.visitorCount)) ? Math.max(0, Math.min(500, Math.floor(Number(data.visitorCount)))) : 0,
    totalVisitors: Number.isFinite(Number(data.totalVisitors)) ? Math.max(0, Math.min(1000000, Math.floor(Number(data.totalVisitors)))) : 0,
    dailyIncomeTotal: Number.isFinite(Number(data.dailyIncomeTotal)) ? Math.max(0, Math.min(10000000, Math.round(Number(data.dailyIncomeTotal)))) : 0,
    maxCapacity: Number.isFinite(Number(data.maxCapacity)) ? Math.max(1, Math.floor(Number(data.maxCapacity))) : 50,
    isParkFull: Boolean(data.isParkFull),
    simPaused: Boolean(data.simPaused),
    visitorCyclePhase: typeof data.visitorCyclePhase === 'string' ? data.visitorCyclePhase.slice(0, 24) : 'paused_empty',
    expansionLevel: expLevel,
    parkHalf,
    mapTheme: typeof data.mapTheme === 'string' ? data.mapTheme.slice(0, 24) : 'sunny',
    items,
    employees: Array.isArray(data.employees) ? data.employees.slice(0, 120) : [],
    marketingBonus: Number.isFinite(Number(data.marketingBonus)) ? Math.max(0, Math.round(Number(data.marketingBonus))) : 0,
    marketingCampaigns: Array.isArray(data.marketingCampaigns) ? data.marketingCampaigns.slice(0, 20) : [],
    adSlotContracts,
    adTransactions: Array.isArray(data.adTransactions) ? data.adTransactions.slice(-60) : [],
    loanBalance: Number.isFinite(Number(data.loanBalance)) ? Math.max(0, Math.round(Number(data.loanBalance))) : 0,
    loanPayment: Number.isFinite(Number(data.loanPayment)) ? Math.max(0, Math.round(Number(data.loanPayment))) : 0,
    updatedAt: Date.now()
  };
}

// REST API Save/Load endpoints
app.post('/api/save', (req, res) => {
  const { playerId, parkData } = req.body || {};
  if (!playerId || typeof playerId !== 'string' || !parkData || typeof parkData !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid save payload' });
  }
  const safeId = playerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeId) return res.status(400).json({ ok: false, error: 'Invalid playerId' });

  const clean = sanitizeParkData(parkData);
  if (!clean) return res.status(400).json({ ok: false, error: 'Invalid parkData' });
  if (!clean.playerName && persistentParks[safeId] && persistentParks[safeId].playerName) {
    clean.playerName = persistentParks[safeId].playerName;
  }

  persistentParks[safeId] = clean;
  const onlineOwner = players.get(safeId);
  if (onlineOwner) {
    onlineOwner.parkData = clean;
    onlineOwner.parkName = clean.parkName;
  }
  scheduleDiskSave();
  return res.json({
    ok: true,
    savedAt: clean.updatedAt,
    persistentStorage: IS_PERSISTENT_STORAGE
  });
});

app.get('/api/load/:playerId', (req, res) => {
  const safeId = String(req.params.playerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeId || !persistentParks[safeId]) {
    return res.status(404).json({ ok: false, error: 'No save found' });
  }
  return res.json({
    ok: true,
    parkData: persistentParks[safeId],
    persistentStorage: IS_PERSISTENT_STORAGE
  });
});

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return (rooms.has(code) || persistentRooms.has(code)) ? generateRoomCode() : code;
}

function getPlayerPermissions(ownerId) {
  let perms = persistentPermissions.get(ownerId);
  if (!perms) {
    perms = new Set();
    persistentPermissions.set(ownerId, perms);
  }
  return perms;
}

function ensureRoomPlotSlot(room, playerId) {
  if (!room.plotSlots || typeof room.plotSlots !== 'object') room.plotSlots = {};
  if (Number.isInteger(room.plotSlots[playerId])) return room.plotSlots[playerId];
  const used = new Set(Object.values(room.plotSlots).map(Number));
  let slot = 0;
  while (used.has(slot)) slot++;
  room.plotSlots[playerId] = slot;
  return slot;
}
function plotOffsetForSlot(slot) {
  const spacing = 260; // Room for max 144m x 144m parks + outer billboards + wide connecting avenues
  const columns = 5;
  return { x: (slot % columns) * spacing, z: Math.floor(slot / columns) * spacing };
}

function getPlayerPlotOffset(player, room) {
  if (!player || !room) return { x: 0, z: 0 };
  const slot = ensureRoomPlotSlot(room, player.playerId);
  return plotOffsetForSlot(slot);
}

const LEADERBOARD_CATEGORIES = ['visitors', 'totalVisitors', 'dailyIncome', 'money', 'popularity', 'rides', 'rating', 'adRevenue'];
function computePlayerMetrics(pid, room) {
  const p = players.get(pid);
  const saved = persistentParks[pid];
  const d = (p && p.parkData) || saved || {};
  const items = Array.isArray(d.items) ? d.items : [];
  const rideItems = items.filter(i => i && typeof i.id === 'string' && !/^(path_|road_|tree_|flower_|bench_|lamp_|fence_|fountain_|statue_|park_entrance)/.test(i.id));
  const ridesCount = items.filter(i => i && typeof i.type === 'string' ? i.type === 'ride' : (typeof i.minHeightCm === 'number' || Number(i.totalGuests) > 0 || /coaster|wheel|carousel|drop|swing|train|playground|bumper|pirate|raft|boat|tower|spinner|slide/i.test(String(i.id || '')))).length;
  const totalGuestsFromItems = items.reduce((s, i) => s + (Number.isFinite(Number(i && i.totalGuests)) ? Math.max(0, Math.floor(Number(i.totalGuests))) : 0), 0);
  const totalRevenueFromItems = items.reduce((s, i) => s + (Number.isFinite(Number(i && i.revenue)) ? Math.max(0, Math.round(Number(i.revenue))) : 0), 0);
  const parkValue = Math.round(
    (Number.isFinite(Number(d.money)) ? Math.max(0, Number(d.money)) : 0) +
    items.length * 450 +
    ((Number(d.expansionLevel) || 0) * 12000) +
    totalRevenueFromItems * 0.5
  );
  const adContracts = (d.adSlotContracts && typeof d.adSlotContracts === 'object') ? Object.values(d.adSlotContracts) : [];
  const adRevenue = adContracts.reduce((s, c) => {
    if (!c || c.role !== 'sponsor' || (c.status !== 'active' && c.status !== 'paid')) return s;
    const val = Number(c.finalPrice);
    return s + (Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0);
  }, 0);
  const currentVisitors = Math.max(
    Number.isFinite(Number(d.visitorCount)) ? Math.max(0, Math.min(500, Math.floor(Number(d.visitorCount)))) : 0,
    (room && room.visitorSnapshots && Array.isArray(room.visitorSnapshots[pid])) ? room.visitorSnapshots[pid].length : 0
  );
  const totalVisitors = Math.max(Number(d.totalVisitors) || 0, totalGuestsFromItems, currentVisitors);
  const dailyIncome = Math.max(Number(d.dailyIncomeTotal) || 0, 0);
  const money = Number.isFinite(Number(d.money)) ? Math.max(0, Math.round(Number(d.money))) : 0;
  const rating = Number.isFinite(Number(d.rating)) ? Math.min(5, Math.max(0, Math.round(Number(d.rating) * 10) / 10)) : 0;
  const popularity = Number.isFinite(Number(d.ratingScore)) ? Math.max(0, Math.round(Number(d.ratingScore))) : 0;
  return {
    playerId: pid,
    name: p ? p.name : (saved && saved.playerName) || 'Friend',
    shirtColor: p ? p.shirtColor : '#2563eb',
    parkName: (d && d.parkName) || 'Friend Park',
    online: Boolean(p),
    parkHalf: Number(d.parkHalf) || 20,
    expansionLevel: Number(d.expansionLevel) || 0,
    itemsCount: items.length,
    visitors: currentVisitors,
    totalVisitors,
    dailyIncome,
    money,
    revenue: totalRevenueFromItems,
    rides: ridesCount || rideItems.length,
    popularity,
    rating,
    adRevenue,
    parkValue
  };
}

function computeRoomLeaderboard(room) {
  if (!room) return { entries: [], rankings: {} };
  const seen = new Set();
  const entries = [];
  for (const pid of room.members) {
    if (seen.has(pid)) continue;
    seen.add(pid);
    entries.push(computePlayerMetrics(pid, room));
  }
  const rankings = {};
  for (const cat of LEADERBOARD_CATEGORIES) {
    rankings[cat] = [...entries]
      .sort((a, b) => (Number(b[cat]) || 0) - (Number(a[cat]) || 0) || b.popularity - a.popularity)
      .map((e, idx) => ({ playerId: e.playerId, rank: idx + 1, value: Number(e[cat]) || 0 }));
  }
  return { entries, rankings, updatedAt: Date.now() };
}

function getRoomSummary(room) {
  const members = [];
  for (const pid of room.members) {
    const p = players.get(pid);
    const saved = persistentParks[pid];
    const slot = ensureRoomPlotSlot(room, pid);
    const plotOffset = plotOffsetForSlot(slot);
    const visitOwnerId = (p && p.visitingParkOwnerId) ? p.visitingParkOwnerId : pid;
    const visitSlot = room.members.has(visitOwnerId) ? ensureRoomPlotSlot(room, visitOwnerId) : slot;
    const avatarOffset = plotOffsetForSlot(visitSlot);
    members.push({
      playerId: pid,
      name: p ? p.name : (saved && saved.playerName) || 'Friend',
      shirtColor: p ? p.shirtColor : '#2563eb',
      parkName: p ? p.parkName : (saved && saved.parkName) || 'Friend Park',
      visitingParkOwnerId: visitOwnerId,
      online: Boolean(p),
      plotSlot: slot,
      plotX: plotOffset.x,
      plotZ: plotOffset.z,
      driving: Boolean(p && p.pos && p.pos.driving),
      pos: p && p.pos ? {
        ...p.pos,
        x: (Number(p.pos.x) || 0) + avatarOffset.x,
        y: Number(p.pos.y) || 0,
        z: (Number(p.pos.z) || 0) + avatarOffset.z,
        driving: Boolean(p.pos.driving)
      } : { x: plotOffset.x, y: 0, z: plotOffset.z + 18, rotY: Math.PI, speed: 0, ridingId: null, driving: false },
      worldPosition: true,
      parkData: p ? p.parkData : (saved || null),
      visitors: (room.visitorSnapshots && Array.isArray(room.visitorSnapshots[pid])) ? room.visitorSnapshots[pid] : [],
      canEditMap: Array.from((p && p.editPermissions) || getPlayerPermissions(pid))
    });
  }
  return {
    code: room.code,
    hostId: room.hostId,
    members
  };
}

io.on('connection', (socket) => {
  let currentPlayerId = null;

  function leaveCurrentRoom(playerIdOverride) {
    const pid = playerIdOverride || currentPlayerId;
    if (!pid) return;
    const p = players.get(pid);
    if (!p || !p.roomCode) return;
    const roomCode = p.roomCode;
    const room = rooms.get(roomCode);
    if (room) {
      room.members.delete(p.playerId);
      if (room.plotSlots) delete room.plotSlots[p.playerId];
      socket.leave(room.code);
      if (room.members.size === 0) {
        rooms.delete(room.code);
        persistentRooms.delete(room.code);
        saveRoomsToDisk();
      } else {
        if (room.hostId === p.playerId) {
          room.hostId = Array.from(room.members)[0];
        }
        persistRoom(room);
        const summary = getRoomSummary(room);
        io.to(room.code).emit('room:playerLeft', {
          playerId: p.playerId,
          room: summary
        });
        io.to(room.code).emit('room:updated', { room: summary });
      }
    }
    p.roomCode = null;
    p.visitingParkOwnerId = p.playerId;
  }

  function registerPlayer(payload = {}) {
    const rawId = typeof payload.playerId === 'string' ? payload.playerId : crypto.randomUUID();
    const playerId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || crypto.randomUUID();
    currentPlayerId = playerId;

    const cleanName = (typeof payload.name === 'string' && payload.name.trim())
      ? payload.name.trim().slice(0, 24)
      : 'Park Builder';

    const existing = players.get(playerId);
    const parkSnapshot = sanitizeParkData(payload.parkData) ||
      (existing && existing.parkData) ||
      persistentParks[playerId] || {
        parkName: cleanName + "'s Park",
        cityName: 'Sunburst City',
        money: 10000,
        isOpen: false,
        parkStatus: 'closed',
        entranceFee: 15,
        day: 1,
        rating: 0,
        ratingScore: 0,
        visitorCount: 0,
        maxCapacity: 50,
        isParkFull: false,
        simPaused: true,
        visitorCyclePhase: 'paused_empty',
        expansionLevel: 0,
        parkHalf: 20,
        items: [],
        employees: [],
        updatedAt: Date.now()
      };

    // Preserve edit permissions across disconnects & reconnects
    const editPermissions = getPlayerPermissions(playerId);
    if (existing && existing.editPermissions) {
      existing.editPermissions.forEach(id => editPermissions.add(id));
    }

    const p = {
      playerId,
      socketId: socket.id,
      name: cleanName,
      shirtColor: typeof payload.shirtColor === 'string' ? payload.shirtColor.slice(0, 24) : '#2563eb',
      parkName: parkSnapshot.parkName,
      parkData: parkSnapshot,
      roomCode: existing && existing.roomCode ? existing.roomCode : Array.from(persistentRooms.values()).find(r => r.members.has(playerId))?.code || null,
      visitingParkOwnerId: playerId,
      pos: (existing && existing.pos) ? { ...existing.pos, driving: Boolean(existing.pos.driving) } : { x: 0, y: 0, z: 22, rotY: Math.PI, speed: 0, ridingId: null, driving: false },
      editPermissions
    };
    parkSnapshot.playerName = cleanName;
    players.set(playerId, p);
    persistentParks[playerId] = parkSnapshot;
    scheduleDiskSave();
    return p;
  }

  socket.on('room:create', (payload, cb) => {
    leaveCurrentRoom();
    if (payload && typeof payload.playerId === 'string') removePlayerFromOtherRooms(payload.playerId);
    const p = registerPlayer(payload);
    const code = generateRoomCode();
    const room = {
      code,
      hostId: p.playerId,
      members: new Set([p.playerId]),
      plotSlots: {},
      createdAt: Date.now()
    };
    ensureRoomPlotSlot(room, p.playerId);
    rooms.set(code, room);
    persistRoom(room);
    p.roomCode = code;
    p.visitingParkOwnerId = p.playerId;
    socket.join(code);

    const summary = getRoomSummary(room);
    if (typeof cb === 'function') {
      cb({ ok: true, room: summary, playerId: p.playerId });
    }
    io.to(code).emit('room:updated', { room: summary });
  });

  socket.on('room:join', (payload, cb) => {
    const code = String((payload && payload.code) || '').trim().toUpperCase();
    let room = rooms.get(code);
    if (!room && persistentRooms.has(code)) {
      const savedRoom = persistentRooms.get(code);
      room = { code, hostId: savedRoom.hostId, members: new Set(savedRoom.members), plotSlots: savedRoom.plotSlots || {}, createdAt: savedRoom.createdAt };
      rooms.set(code, room);
    }
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Room code not found.' });
      return;
    }
    leaveCurrentRoom();
    if (payload && typeof payload.playerId === 'string') removePlayerFromOtherRooms(payload.playerId, code);
    const p = registerPlayer(payload);
    room.members.add(p.playerId);
    ensureRoomPlotSlot(room, p.playerId);
    p.roomCode = code;
    persistRoom(room);
    p.visitingParkOwnerId = p.playerId;
    socket.join(code);

    const summary = getRoomSummary(room);
    if (typeof cb === 'function') {
      cb({ ok: true, room: summary, playerId: p.playerId });
    }
    const joinOffset = getPlayerPlotOffset(p, room);
    const joinWorldPos = {
      ...p.pos,
      x: (Number(p.pos.x) || 0) + joinOffset.x,
      z: (Number(p.pos.z) || 0) + joinOffset.z,
      driving: Boolean(p.pos.driving)
    };
    for (const memberId of room.members) {
      if (memberId === p.playerId) continue;
      const online = players.get(memberId);
      if (online) {
        const onlineOffset = getPlayerPlotOffset(online, room);
        socket.emit('player:moved', {
          playerId: online.playerId,
          name: online.name,
          shirtColor: online.shirtColor,
          visitingParkOwnerId: online.visitingParkOwnerId,
          worldPosition: true,
          driving: Boolean(online.pos.driving),
          pos: {
            ...online.pos,
            x: (Number(online.pos.x) || 0) + onlineOffset.x,
            z: (Number(online.pos.z) || 0) + onlineOffset.z,
            driving: Boolean(online.pos.driving)
          }
        });
      }
    }
    socket.to(code).emit('room:playerJoined', {
      player: {
        playerId: p.playerId,
        name: p.name,
        shirtColor: p.shirtColor,
        parkName: p.parkName,
        visitingParkOwnerId: p.visitingParkOwnerId,
        plotX: joinOffset.x,
        plotZ: joinOffset.z,
        worldPosition: true,
        driving: Boolean(p.pos.driving),
        pos: joinWorldPos
      },
      room: summary
    });
    // Also immediately emit player:moved so existing members spawn the joiner's full 3D character right away
    socket.to(code).emit('player:moved', {
      playerId: p.playerId,
      name: p.name,
      shirtColor: p.shirtColor,
      visitingParkOwnerId: p.visitingParkOwnerId,
      worldPosition: true,
      driving: Boolean(p.pos.driving),
      pos: joinWorldPos
    });
  });

  socket.on('room:leave', (cb) => {
    leaveCurrentRoom();
    if (typeof cb === 'function') cb({ ok: true });
  });

  // Switch which friend's park the player is currently walking inside
  socket.on('park:visit', (payload, cb) => {
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Join a room first.' });
      return;
    }
    const targetOwnerId = String((payload && payload.ownerId) || p.playerId);
    const owner = players.get(targetOwnerId);
    const savedOwnerPark = persistentParks[targetOwnerId];
    const room = rooms.get(p.roomCode);
    if (!room || !room.members.has(targetOwnerId) || (!owner && !savedOwnerPark)) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Friend park not found in this room.' });
      return;
    }

    const targetParkData = owner ? owner.parkData : savedOwnerPark;
    const targetHalf = Math.max(20, Number(targetParkData && targetParkData.parkHalf) || 20);
    const spawnZ = Math.max(8, targetHalf - 5);
    p.visitingParkOwnerId = targetOwnerId;
    p.pos = { x: 0, y: 0, z: spawnZ, rotY: Math.PI, speed: 0, ridingId: null, driving: false };

    const isOwner = targetOwnerId === p.playerId;
    const ownerPerms = getPlayerPermissions(targetOwnerId);
    const canEdit = isOwner || ownerPerms.has(p.playerId);
    const ownerSlot = ensureRoomPlotSlot(room, targetOwnerId);
    const ownerOffset = plotOffsetForSlot(ownerSlot);

    io.to(p.roomCode).emit('player:parkChanged', {
      playerId: p.playerId,
      name: p.name,
      shirtColor: p.shirtColor,
      visitingParkOwnerId: targetOwnerId,
      plotX: ownerOffset.x,
      plotZ: ownerOffset.z,
      worldPosition: true,
      driving: false,
      pos: { ...p.pos, x: p.pos.x + ownerOffset.x, z: p.pos.z + ownerOffset.z }
    });

    if (typeof cb === 'function') {
      cb({
        ok: true,
        ownerId: targetOwnerId,
        ownerName: owner ? owner.name : ((savedOwnerPark && savedOwnerPark.playerName) || 'Friend'),
        canEdit,
        parkData: targetParkData
      });
    }
  });

  // Host grants/revokes edit permission for a friend on their own park
  socket.on('park:setPermission', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p) return;
    const targetId = String((payload && payload.targetPlayerId) || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const allow = Boolean(payload && payload.allow);
    if (!targetId || targetId === p.playerId) return;
    const perms = getPlayerPermissions(p.playerId);
    if (allow) {
      perms.add(targetId);
    } else {
      perms.delete(targetId);
    }
    p.editPermissions = perms;
    const target = players.get(targetId);
    if (target) {
      io.to(target.socketId).emit('park:permissionUpdated', {
        ownerId: p.playerId,
        canEdit: allow
      });
    }
    if (p.roomCode) {
      const room = rooms.get(p.roomCode);
      if (room) io.to(p.roomCode).emit('room:updated', { room: getRoomSummary(room) });
    }
  });

  // Sync park edits (STRICT server-side ownership/permission check!)
  socket.on('park:sync', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p) return;
    const ownerId = String((payload && payload.ownerId) || p.playerId);
    const owner = players.get(ownerId);
    if (!owner) return;

    const isOwner = ownerId === p.playerId;
    const ownerPerms = getPlayerPermissions(ownerId);
    const hasPermission = ownerPerms.has(p.playerId);
    if (!isOwner && !hasPermission) {
      socket.emit('park:error', { error: "Permission denied: you cannot edit another player's park." });
      return;
    }

    const clean = sanitizeParkData(payload && payload.parkData);
    if (!clean) return;
    owner.parkData = clean;
    owner.parkName = clean.parkName;
    persistentParks[ownerId] = clean;
    scheduleDiskSave();

    if (p.roomCode) {
      socket.to(p.roomCode).emit('park:updated', {
        ownerId,
        parkData: clean
      });
      const room = rooms.get(p.roomCode);
      if (room) {
        io.to(p.roomCode).emit('room:updated', { room: getRoomSummary(room) });
        io.to(p.roomCode).emit('leaderboard:updated', computeRoomLeaderboard(room));
      }
    }
  });

  // Live player position / animation / ride state sync
  socket.on('player:move', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode || !payload || typeof payload !== 'object') return;
    p.pos = {
      x: Number.isFinite(Number(payload.x)) ? Number(payload.x) : 0,
      y: Number.isFinite(Number(payload.y)) ? Number(payload.y) : 0,
      z: Number.isFinite(Number(payload.z)) ? Number(payload.z) : 0,
      rotY: Number.isFinite(Number(payload.rotY)) ? Number(payload.rotY) : 0,
      speed: Number.isFinite(Number(payload.speed)) ? Number(payload.speed) : 0,
      ridingId: payload.ridingId ? String(payload.ridingId).slice(0, 64) : null,
      driving: Boolean(payload.driving)
    };
    const activeRoom = rooms.get(p.roomCode);
    const visitOwnerId = p.visitingParkOwnerId || p.playerId;
    const plotOffset = (activeRoom && activeRoom.members.has(visitOwnerId))
      ? plotOffsetForSlot(ensureRoomPlotSlot(activeRoom, visitOwnerId))
      : getPlayerPlotOffset(p, activeRoom);
    socket.to(p.roomCode).emit('player:moved', {
      playerId: p.playerId,
      name: p.name,
      shirtColor: p.shirtColor,
      visitingParkOwnerId: visitOwnerId,
      plotX: plotOffset.x,
      plotZ: plotOffset.z,
      worldPosition: true,
      driving: Boolean(p.pos.driving),
      pos: { ...p.pos, x: p.pos.x + plotOffset.x, z: p.pos.z + plotOffset.z }
    });
  });

  // Authoritative Online Ride Payment System (Owners Ride for FREE!)
  socket.on('ride:pay', (payload, cb) => {
    const visitor = players.get(currentPlayerId);
    if (!visitor) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Not registered.' });
      return;
    }
    const ownerId = String((payload && payload.ownerId) || visitor.playerId);
    const rideUid = String((payload && payload.rideUid) || '');
    const owner = players.get(ownerId);
    if (!owner || !owner.parkData) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Park owner not found.' });
      return;
    }
    const ride = (owner.parkData.items || []).find(i => i.uid === rideUid);
    if (!ride) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Ride not found.' });
      return;
    }
    if (ride.broken || ride.status === 'maintenance' || ride.isOpen === false || ride.status === 'closed') {
      if (typeof cb === 'function') cb({ ok: false, error: 'This ride is currently closed or under maintenance.' });
      return;
    }

    // OWNER RIDES FOR FREE — ZERO DEDUCTION
    if (ownerId === visitor.playerId) {
      if (typeof cb === 'function') {
        cb({
          ok: true,
          free: true,
          paid: 0,
          visitorMoney: visitor.parkData.money,
          ownerMoney: owner.parkData.money
        });
      }
      return;
    }

    const price = Math.max(0, Number(ride.priceOverride ?? (payload && payload.fallbackPrice) ?? 0));
    if (visitor.parkData.money < price) {
      if (typeof cb === 'function') {
        cb({ ok: false, error: 'Not enough money! Ticket costs ' + price + ', you have ' + Math.floor(visitor.parkData.money) + '.' });
      }
      return;
    }

    // Atomic balance transfer: Visitor -> Owner
    visitor.parkData.money -= price;
    owner.parkData.money += price;
    ride.revenue = (ride.revenue || 0) + price;
    ride.totalGuests = (ride.totalGuests || 0) + 1;

    persistentParks[visitor.playerId] = visitor.parkData;
    persistentParks[owner.playerId] = owner.parkData;
    scheduleDiskSave();

    // Notify both players in real time
    io.to(visitor.socketId).emit('economy:updated', {
      playerId: visitor.playerId,
      money: visitor.parkData.money,
      reason: 'Paid ' + price + ' to ride at ' + owner.name + "'s park"
    });
    io.to(owner.socketId).emit('economy:updated', {
      playerId: owner.playerId,
      money: owner.parkData.money,
      reason: visitor.name + ' paid ' + price + ' to ride your attraction!',
      rideUid,
      revenue: ride.revenue,
      totalGuests: ride.totalGuests
    });

    if (typeof cb === 'function') {
      cb({
        ok: true,
        free: false,
        paid: price,
        visitorMoney: visitor.parkData.money,
        ownerMoney: owner.parkData.money
      });
    }
  });

  // List currently online players across the server for Friends / Direct Visit
  socket.on('friends:online', (cb) => {
    const list = [];
    players.forEach(p => {
      if (p.playerId !== currentPlayerId) {
        list.push({
          playerId: p.playerId,
          name: p.name,
          parkName: p.parkName,
          roomCode: p.roomCode,
          expansionLevel: p.parkData?.expansionLevel || 0
        });
      }
    });
    if (typeof cb === 'function') cb({ ok: true, players: list });
  });

  // Send a live room invite to another online player
  socket.on('friend:invite', (payload) => {
    const from = players.get(currentPlayerId);
    if (!from || !from.roomCode) return;
    const target = players.get(String((payload && payload.targetPlayerId) || ''));
    if (!target) return;
    io.to(target.socketId).emit('friend:invited', {
      fromName: from.name,
      roomCode: from.roomCode
    });
  });

  // Allow visiting any online player's park directly by ownerId even if not yet in same room
  socket.on('park:visitByOwner', (payload, cb) => {
    const p = players.get(currentPlayerId);
    if (!p) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Join or create a room first.' });
      return;
    }
    const targetOwnerId = String((payload && payload.ownerId) || p.playerId);
    const owner = players.get(targetOwnerId);
    const savedOwnerPark = persistentParks[targetOwnerId];
    if (!owner && !savedOwnerPark) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Friend park save not found.' });
      return;
    }
    const targetParkData = owner ? owner.parkData : savedOwnerPark;
    const targetHalf = Math.max(20, Number(targetParkData && targetParkData.parkHalf) || 20);
    p.visitingParkOwnerId = targetOwnerId;
    p.pos = { x: 0, y: 0, z: Math.max(8, targetHalf - 5), rotY: Math.PI, speed: 0, ridingId: null, driving: false };
    const isOwner = targetOwnerId === p.playerId;
    const ownerPerms = getPlayerPermissions(targetOwnerId);
    const canEdit = isOwner || ownerPerms.has(p.playerId);
    if (p.roomCode) {
      const room = rooms.get(p.roomCode);
      const ownerOffset = (room && room.members.has(targetOwnerId))
        ? plotOffsetForSlot(ensureRoomPlotSlot(room, targetOwnerId))
        : { x: 0, z: 0 };
      io.to(p.roomCode).emit('player:parkChanged', {
        playerId: p.playerId,
        name: p.name,
        shirtColor: p.shirtColor,
        visitingParkOwnerId: targetOwnerId,
        plotX: ownerOffset.x,
        plotZ: ownerOffset.z,
        worldPosition: true,
        driving: false,
        pos: { ...p.pos, x: p.pos.x + ownerOffset.x, z: p.pos.z + ownerOffset.z }
      });
    }
    if (typeof cb === 'function') {
      cb({
        ok: true,
        ownerId: targetOwnerId,
        ownerName: owner ? owner.name : ((savedOwnerPark && savedOwnerPark.playerName) || 'Friend'),
        canEdit,
        parkData: targetParkData
      });
    }
  });

  // Chat / quick reactions in multiplayer room
  socket.on('room:chat', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode || !payload || typeof payload.message !== 'string') return;
    const text = payload.message.trim().slice(0, 140);
    if (!text) return;
    io.to(p.roomCode).emit('room:chat', {
      playerId: p.playerId,
      name: p.name,
      message: text,
      ts: Date.now()
    });
  });

  // Compact live visitor sync across the shared multiplayer world (throttled ~1.5s from client)
  socket.on('visitors:sync', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode || !payload || !Array.isArray(payload.visitors)) return;
    const room = rooms.get(p.roomCode);
    if (!room) return;
    if (!room.visitorSnapshots) room.visitorSnapshots = {};
    const clean = [];
    for (let i = 0; i < Math.min(20, payload.visitors.length); i++) {
      const v = payload.visitors[i];
      if (!Array.isArray(v) || v.length < 4) continue;
      const x = Math.round((Number(v[0]) || 0) * 10) / 10;
      const z = Math.round((Number(v[1]) || 0) * 10) / 10;
      const ry = Math.round((Number(v[2]) || 0) * 100) / 100;
      const col = typeof v[3] === 'string' ? v[3].slice(0, 10) : '#38bdf8';
      const st = typeof v[4] === 'string' ? v[4].slice(0, 16) : 'walk';
      clean.push([x, z, ry, col, st]);
    }
    room.visitorSnapshots[p.playerId] = clean;
    if (p.parkData) p.parkData.visitorCount = Number.isFinite(Number(payload.totalCount)) ? Math.max(0, Math.min(500, Math.floor(Number(payload.totalCount)))) : clean.length;
    const plotOffset = getPlayerPlotOffset(p, room);
    socket.to(p.roomCode).emit('visitors:updated', {
      ownerId: p.playerId,
      plotX: plotOffset.x,
      plotZ: plotOffset.z,
      totalCount: p.parkData ? p.parkData.visitorCount : clean.length,
      visitors: clean
    });
    io.to(p.roomCode).emit('leaderboard:updated', computeRoomLeaderboard(room));
  });

  // Authoritative live leaderboard fetch
  socket.on('leaderboard:get', (cb) => {
    const p = players.get(currentPlayerId);
    const room = p && p.roomCode ? rooms.get(p.roomCode) : null;
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Join a multiplayer room first.' });
      return;
    }
    if (typeof cb === 'function') cb({ ok: true, leaderboard: computeRoomLeaderboard(room) });
  });

  // Competitive advertising bidding relay between players in the same room
  socket.on('ad:bid', ({ slotId, bidAmount, companyName, holderName, holderId, tagline, color, days } = {}, cb) => {
    const bidder = players.get(currentPlayerId);
    const code = bidder && bidder.roomCode;
    if (!code) return cb && cb({ ok: false, error: 'Not in a room.' });
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: 'Room not found.' });
    if (!room.adContracts) room.adContracts = {};
    const cur = room.adContracts[slotId];
    const bid = Math.max(0, Math.round(Number(bidAmount) || 0));
    const minRequired = cur ? Math.max(cur.finalPrice + 200, Math.round(cur.finalPrice * 1.1)) : 200;
    if (bid < minRequired) {
      return cb && cb({ ok: false, error: `Bid must be at least $${minRequired.toLocaleString()}.`, minRequired });
    }
    const prevHolder = cur ? { holderId: cur.holderId, holderName: cur.holderName, prevPrice: cur.finalPrice } : null;
    room.adContracts[slotId] = {
      slotId,
      finalPrice: bid,
      companyName: String(companyName || (cur && cur.companyName) || 'Sponsor').slice(0, 40),
      holderName: String(holderName || 'Rival Park').slice(0, 40),
      holderId: String(holderId || socket.id),
      tagline: String(tagline || (cur && cur.tagline) || 'OFFICIAL SPONSOR').slice(0, 48),
      color: String(color || (cur && cur.color) || '#0284c7').slice(0, 16),
      remainingDays: Math.max(1, Math.round(Number(days) || 5)),
      status: 'active',
      updatedAt: Date.now()
    };
    io.to(code).emit('ad:outbid', { slotId, contract: room.adContracts[slotId], prevHolder });
    if (cb) cb({ ok: true, contract: room.adContracts[slotId], prevHolder });
  });

  socket.on('disconnect', () => {
    if (!currentPlayerId) return;
    const p = players.get(currentPlayerId);
    // Ignore stale disconnect if player already reconnected on a newer socket
    if (!p || p.socketId !== socket.id) return;

    // 1. Preserve this player's park data & pause only their own empty park (never affect others!)
    if (p.parkData) {
      if ((p.parkData.visitorCount || 0) === 0) {
        p.parkData.simPaused = true;
        p.parkData.visitorCyclePhase = 'paused_empty';
      }
      p.parkData.updatedAt = Date.now();
      persistentParks[p.playerId] = p.parkData;
      scheduleDiskSave();
    }

    // Keep membership and the six-character room alive while everyone is offline.
    // Rejoining with the same player identity restores this player's place in the room.
    const savedRoom = p.roomCode && rooms.get(p.roomCode);
    if (savedRoom) persistRoom(savedRoom);

    // Remove only the live socket; park and room membership remain saved.
    players.delete(p.playerId);
    if (savedRoom) {
      const updatedSummary = getRoomSummary(savedRoom);
      io.to(savedRoom.code).emit('room:playerLeft', { playerId: p.playerId, room: updatedSummary });
      io.to(savedRoom.code).emit('room:updated', { room: updatedSummary });
    }
  });
});

server.listen(PORT, () => {
  console.log('Grand Vista Park Tycoon 3D running on port ' + PORT + ' (persistentStorage=' + IS_PERSISTENT_STORAGE + ')');
});
