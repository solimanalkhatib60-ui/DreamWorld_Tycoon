'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const SAVE_FILE = path.join(__dirname, 'saved_parks.json');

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
const BLOCKED_FILES = new Set(['server.js', 'package.json', 'package-lock.json', 'render.yaml', 'saved_parks.json']);
app.use((req, res, next) => {
  const base = path.basename(req.path || '');
  if (BLOCKED_FILES.has(base)) {
    return res.status(403).send('Forbidden');
  }
  next();
});

app.use(express.static(__dirname, {
  index: 'index.html',
  maxAge: '1h'
}));

// Health endpoint for Render
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: rooms.size,
    players: players.size,
    uptime: Math.floor(process.uptime())
  });
});

// Persistent disk store (JSON) for rooms and individual player parks
let persistentParks = {};
function loadSavesFromDisk() {
  try {
    if (fs.existsSync(SAVE_FILE)) {
      const raw = fs.readFileSync(SAVE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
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

// REST API Save/Load endpoints for reliable tablet persistence
app.post('/api/save', (req, res) => {
  const { playerId, parkData } = req.body || {};
  if (!playerId || typeof playerId !== 'string' || !parkData || typeof parkData !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid save payload' });
  }
  const safeId = playerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeId) return res.status(400).json({ ok: false, error: 'Invalid playerId' });

  persistentParks[safeId] = {
    ...parkData,
    updatedAt: Date.now()
  };
  scheduleDiskSave();
  return res.json({ ok: true, savedAt: persistentParks[safeId].updatedAt });
});

app.get('/api/load/:playerId', (req, res) => {
  const safeId = String(req.params.playerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeId || !persistentParks[safeId]) {
    return res.status(404).json({ ok: false, error: 'No save found' });
  }
  return res.json({ ok: true, parkData: persistentParks[safeId] });
});

// In-memory rooms and players state
// Each room holds multiple players; each player owns their own separate park.
const rooms = new Map();
const players = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function getRoomSummary(room) {
  const members = [];
  for (const pid of room.members) {
    const p = players.get(pid);
    if (p) {
      members.push({
        playerId: p.playerId,
        name: p.name,
        shirtColor: p.shirtColor,
        parkName: p.parkName,
        visitingParkOwnerId: p.visitingParkOwnerId,
        canEditMap: Array.from(p.editPermissions || [])
      });
    }
  }
  return {
    code: room.code,
    hostId: room.hostId,
    members
  };
}

function sanitizeParkData(data) {
  if (!data || typeof data !== 'object') return null;
  const items = Array.isArray(data.items) ? data.items.slice(0, 600) : [];
  const expLevel = Number.isFinite(Number(data.expansionLevel)) ? Math.max(0, Math.min(4, Math.floor(Number(data.expansionLevel)))) : 0;
  const parkHalf = 20 + expLevel * 8;
  return {
    parkName: typeof data.parkName === 'string' ? data.parkName.slice(0, 40) : 'Grand Vista Park',
    cityName: typeof data.cityName === 'string' ? data.cityName.slice(0, 32) : 'Sunburst City',
    money: Number.isFinite(Number(data.money)) ? Number(data.money) : 10000,
    isOpen: Boolean(data.parkStatus === 'open' || data.isOpen),
    parkStatus: (data.parkStatus === 'open' || data.isOpen) ? 'open' : 'closed',
    entranceFee: Number.isFinite(Number(data.entranceFee)) ? Math.max(0, Number(data.entranceFee)) : 15,
    day: Number.isFinite(Number(data.day)) ? Math.max(1, Number(data.day)) : 1,
    rating: Number.isFinite(Number(data.rating)) ? Math.min(5, Math.max(0, Number(data.rating))) : 0,
    ratingScore: Number.isFinite(Number(data.ratingScore)) ? Math.max(0, Math.min(100, Math.round(Number(data.ratingScore)))) : 0,
    visitorCount: Number.isFinite(Number(data.visitorCount)) ? Math.max(0, Math.floor(Number(data.visitorCount))) : 0,
    maxCapacity: Number.isFinite(Number(data.maxCapacity)) ? Math.max(1, Math.floor(Number(data.maxCapacity))) : 50,
    isParkFull: Boolean(data.isParkFull),
    simPaused: Boolean(data.simPaused),
    visitorCyclePhase: typeof data.visitorCyclePhase === 'string' ? data.visitorCyclePhase.slice(0, 24) : 'paused_empty',
    expansionLevel: expLevel,
    parkHalf,
    items,
    employees: Array.isArray(data.employees) ? data.employees.slice(0, 120) : [],
    updatedAt: Date.now()
  };
}

io.on('connection', (socket) => {
  let currentPlayerId = null;

  function leaveCurrentRoom() {
    if (!currentPlayerId) return;
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode) return;
    const room = rooms.get(p.roomCode);
    if (room) {
      room.members.delete(p.playerId);
      socket.leave(room.code);
      io.to(room.code).emit('room:playerLeft', {
        playerId: p.playerId,
        room: getRoomSummary(room)
      });
      if (room.members.size === 0) {
        rooms.delete(room.code);
      } else if (room.hostId === p.playerId) {
        room.hostId = Array.from(room.members)[0];
        io.to(room.code).emit('room:updated', { room: getRoomSummary(room) });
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

    const parkSnapshot = sanitizeParkData(payload.parkData) || persistentParks[playerId] || {
      parkName: `${cleanName}'s Park`,
      money: 10000,
      isOpen: false,
      parkStatus: 'closed',
      entranceFee: 15,
      day: 1,
      rating: 0,
      ratingScore: 0,
      expansionLevel: 0,
      parkHalf: 20,
      items: [],
      employees: [],
      updatedAt: Date.now()
    };

    const existing = players.get(playerId);
    const p = {
      playerId,
      socketId: socket.id,
      name: cleanName,
      shirtColor: typeof payload.shirtColor === 'string' ? payload.shirtColor : '#2563eb',
      parkName: parkSnapshot.parkName,
      parkData: parkSnapshot,
      roomCode: existing ? existing.roomCode : null,
      visitingParkOwnerId: playerId,
      pos: { x: 0, y: 0, z: 22, rotY: Math.PI, speed: 0, ridingId: null },
      editPermissions: existing ? existing.editPermissions : new Set()
    };
    players.set(playerId, p);
    persistentParks[playerId] = parkSnapshot;
    scheduleDiskSave();
    return p;
  }

  socket.on('room:create', (payload, cb) => {
    leaveCurrentRoom();
    const p = registerPlayer(payload);
    const code = generateRoomCode();
    const room = {
      code,
      hostId: p.playerId,
      members: new Set([p.playerId]),
      createdAt: Date.now()
    };
    rooms.set(code, room);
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
    const room = rooms.get(code);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Room code not found.' });
      return;
    }
    leaveCurrentRoom();
    const p = registerPlayer(payload);
    room.members.add(p.playerId);
    p.roomCode = code;
    p.visitingParkOwnerId = p.playerId;
    socket.join(code);

    const summary = getRoomSummary(room);
    if (typeof cb === 'function') {
      cb({ ok: true, room: summary, playerId: p.playerId });
    }
    socket.to(code).emit('room:playerJoined', {
      player: {
        playerId: p.playerId,
        name: p.name,
        shirtColor: p.shirtColor,
        parkName: p.parkName,
        visitingParkOwnerId: p.visitingParkOwnerId
      },
      room: summary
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
    if (!owner || owner.roomCode !== p.roomCode) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Friend park not found in this room.' });
      return;
    }

    p.visitingParkOwnerId = targetOwnerId;
    p.pos = { x: 0, y: 0, z: 22, rotY: Math.PI, speed: 0, ridingId: null };

    const isOwner = targetOwnerId === p.playerId;
    const canEdit = isOwner || (owner.editPermissions && owner.editPermissions.has(p.playerId));

    // Tell everyone in room about avatar switching parks
    io.to(p.roomCode).emit('player:parkChanged', {
      playerId: p.playerId,
      name: p.name,
      shirtColor: p.shirtColor,
      visitingParkOwnerId: targetOwnerId,
      pos: p.pos
    });

    if (typeof cb === 'function') {
      cb({
        ok: true,
        ownerId: targetOwnerId,
        ownerName: owner.name,
        canEdit,
        parkData: owner.parkData
      });
    }
  });

  // Host grants/revokes edit permission for a friend on their own park
  socket.on('park:setPermission', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p) return;
    const targetId = String((payload && payload.targetPlayerId) || '');
    const allow = Boolean(payload && payload.allow);
    if (!targetId || targetId === p.playerId) return;
    if (allow) {
      p.editPermissions.add(targetId);
    } else {
      p.editPermissions.delete(targetId);
    }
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
    const hasPermission = owner.editPermissions && owner.editPermissions.has(p.playerId);
    if (!isOwner && !hasPermission) {
      socket.emit('park:error', { error: 'Permission denied: you cannot edit another player\'s park.' });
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
    }
  });

  // Live player position / animation / ride state sync
  socket.on('player:move', (payload) => {
    const p = players.get(currentPlayerId);
    if (!p || !p.roomCode || !payload) return;
    p.pos = {
      x: Number(payload.x) || 0,
      y: Number(payload.y) || 0,
      z: Number(payload.z) || 0,
      rotY: Number(payload.rotY) || 0,
      speed: Number(payload.speed) || 0,
      ridingId: payload.ridingId || null
    };
    socket.to(p.roomCode).emit('player:moved', {
      playerId: p.playerId,
      name: p.name,
      shirtColor: p.shirtColor,
      visitingParkOwnerId: p.visitingParkOwnerId,
      pos: p.pos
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

    const price = Math.max(0, Number(ride.priceOverride ?? payload.fallbackPrice ?? 0));
    if (visitor.parkData.money < price) {
      if (typeof cb === 'function') {
        cb({ ok: false, error: `Not enough money! Ticket costs ${price}, you have ${Math.floor(visitor.parkData.money)}.` });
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
      reason: `Paid ${price} to ride at ${owner.name}'s park`
    });
    io.to(owner.socketId).emit('economy:updated', {
      playerId: owner.playerId,
      money: owner.parkData.money,
      reason: `${visitor.name} paid ${price} to ride your attraction!`,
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

  // List online players across the server for Friends / Direct Visit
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
    if (!owner) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Player is not online.' });
      return;
    }
    p.visitingParkOwnerId = targetOwnerId;
    const isOwner = targetOwnerId === p.playerId;
    const canEdit = isOwner || (owner.editPermissions && owner.editPermissions.has(p.playerId));
    if (typeof cb === 'function') {
      cb({
        ok: true,
        ownerId: targetOwnerId,
        ownerName: owner.name,
        canEdit,
        parkData: owner.parkData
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

  socket.on('disconnect', () => {
    // Pause only this disconnected player's own empty park; never affect other players' parks
    for (const room of Object.values(rooms)) {
      const p = room.players && room.players[socket.id];
      if (p && p.parkData && (p.parkData.visitorCount || 0) === 0) {
        p.parkData.simPaused = true;
        p.parkData.visitorCyclePhase = 'paused_empty';
        if (p.playerId) persistentParks[p.playerId] = p.parkData;
      }
    }
    leaveCurrentRoom();
  });
});

server.listen(PORT, () => {
  console.log(`Grand Vista Park Tycoon 3D running on http://localhost:${PORT}`);
});
