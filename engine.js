'use strict';

(function () {
  const Cat = window.ParkCatalog;
  const Tex = window.ParkTextures;
  const Mod = window.ParkModels;

  const LAND_EXPANSIONS = [
    { level: 0, half: 20, sizeLabel: '40m × 40m',   price: 0,     unlockRating: 10 },
    { level: 1, half: 28, sizeLabel: '56m × 56m',   price: 5000,  unlockRating: 45 },
    { level: 2, half: 38, sizeLabel: '76m × 76m',   price: 12000, unlockRating: 90 },
    { level: 3, half: 48, sizeLabel: '96m × 96m',   price: 25000, unlockRating: 145 },
    { level: 4, half: 60, sizeLabel: '120m × 120m', price: 45000, unlockRating: 200 },
    { level: 5, half: 72, sizeLabel: '144m × 144m', price: 75000, unlockRating: 260 }
  ];
  const BILLING_INTERVAL_SEC = 300; // 5 minutes between salary & upkeep charges
  const CITY_AVENUE_Z = 86;
  const CITY_SIDEWALK_Z = 78;
  let PARK_HALF = 20; // Starts at 40m x 40m — expand up to 144m x 144m!
  const STORAGE_KEY = 'grand_vista_park_save_v1';

  // ---------- HEIGHT RESTRICTION SYSTEM ----------
  let lastHeightToastAt = 0;
  function getDefaultMinHeightCm(def) {
    if (!def || def.type !== 'ride') return 0;
    if (def.cat === 'childrens_rides' || def.id === 'playground' || def.id === 'kiddie_train' || def.id === 'mini_ferris' || def.id === 'mini_drop') return 0;
    if (def.cat === 'family_rides' || def.id === 'water_playground') return 95;
    if (def.cat === 'ferris_wheels' || def.cat === 'water_rides') return 110;
    if (def.cat === 'thrill_rides') return 125;
    if (def.cat === 'roller_coasters') return 135;
    return 100;
  }

  function getRideMinHeightCm(item, def) {
    if (!def || def.type !== 'ride') return 0;
    if (item && Number.isFinite(Number(item.minHeightCm))) {
      return Math.max(0, Math.min(180, Math.round(Number(item.minHeightCm))));
    }
    return getDefaultMinHeightCm(def);
  }

  const heightTexCache = new Map();
  let _stanchionMats = null;
  function getHeightSignTexture(minCm) {
    if (heightTexCache.has(minCm)) return heightTexCache.get(minCm);
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fef9c3'; ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 120, 248);
    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('MIN HEIGHT', 64, 34);
    ctx.fillStyle = '#dc2626'; ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`${minCm} cm`, 64, 68);
    ctx.fillStyle = '#334155'; ctx.font = 'bold 14px sans-serif';
    [160, 140, 120, 100].forEach((mark, i) => {
      const yy = 100 + i * 36;
      ctx.fillRect(14, yy, 24, 3);
      ctx.fillText(`${mark} cm`, 78, yy + 5);
    });
    const tex = new THREE.CanvasTexture(cv);
    heightTexCache.set(minCm, tex);
    return tex;
  }
  function createHeightCheckStanchion(minCm) {
    if (!_stanchionMats) {
      _stanchionMats = {
        pole: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.3 }),
        base: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 }),
        arm: new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }),
        baseGeo: new THREE.CylinderGeometry(0.24, 0.28, 0.12, 8),
        postGeo: new THREE.CylinderGeometry(0.06, 0.07, 1.9, 6),
        armGeo: new THREE.BoxGeometry(0.65, 0.08, 0.08),
        signGeo: new THREE.PlaneGeometry(0.52, 0.96)
      };
    }
    const grp = new THREE.Group();
    grp.userData.isHeightStanchion = true;
    const base = new THREE.Mesh(_stanchionMats.baseGeo, _stanchionMats.base);
    base.position.y = 0.06;
    const post = new THREE.Mesh(_stanchionMats.postGeo, _stanchionMats.pole);
    post.position.y = 0.95;
    const barY = Math.max(0.75, Math.min(1.75, (minCm / 100)));
    const arm = new THREE.Mesh(_stanchionMats.armGeo, _stanchionMats.arm);
    arm.position.set(0.32, barY, 0);
    const sign = new THREE.Mesh(_stanchionMats.signGeo, new THREE.MeshBasicMaterial({ map: getHeightSignTexture(minCm), side: THREE.DoubleSide }));
    sign.position.set(0, 1.38, 0.09);
    grp.add(base, post, arm, sign);
    return grp;
  }

  function updateRideHeightStanchion(item) {
    const mesh = itemMeshes.get(item.uid);
    const def = Cat.getItem(item.id);
    if (!mesh || !def || def.type !== 'ride') return;
    const old = mesh.children.find(c => c.userData && c.userData.isHeightStanchion);
    if (old) mesh.remove(old);
    const minCm = getRideMinHeightCm(item, def);
    if (minCm > 0) {
      const st = createHeightCheckStanchion(minCm);
      st.position.set(-Math.max(1.8, (def.size[0] || 6) * 0.38), 0, Math.max(1.8, (def.size[1] || 6) * 0.52));
      mesh.add(st);
    }
  }

  // Progressive build pricing: new rides, shops & decorations get more expensive as the park grows
  function getEffectiveItemPrice(itemDef) {
    if (!itemDef) return 0;
    const base = Number(itemDef.price ?? itemDef.cost ?? 0);
    if (base <= 0) return 0;
    const items = (typeof state !== 'undefined' && Array.isArray(state.items)) ? state.items : [];
    const sameIdCount = items.filter(i => i.id === itemDef.id && !i.isOwnedMainGate).length;
    const isMajor = (itemDef.type === 'ride' || itemDef.type === 'shop' || itemDef.type === 'restaurant' || itemDef.type === 'cafe');
    if (isMajor) {
      const majorBuilt = Math.max(0, items.filter(i => {
        const d = Cat.getItem(i.id);
        return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
      }).length - 3); // First 3 starter items don't penalize early building
      const mult = Math.min(3.0, 1 + sameIdCount * 0.18 + majorBuilt * 0.06);
      return Math.round(base * mult);
    }
    const mult = Math.min(2.2, 1 + sameIdCount * 0.12);
    return Math.round(base * mult);
  }

  // ---------- PERSISTENT PLAYER IDENTITY ----------
  function safeGet(k) {
    try { return window.localStorage ? localStorage.getItem(k) : null; } catch (_e) { return null; }
  }
  function safeSet(k, v) {
    try { if (window.localStorage) localStorage.setItem(k, v); } catch (_e) {}
  }

  function getOrCreatePlayerId() {
    let id = safeGet('gv_player_id');
    if (!id) {
      id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      safeSet('gv_player_id', id);
    }
    return id;
  }

  const state = {
    playerId: getOrCreatePlayerId(),
    playerName: safeGet('gv_player_name') || 'Builder',
    shirtColor: '#2563eb',
    parkName: 'Grand Vista Park',
    cityName: 'Sunburst City',
    money: Cat.STARTING_MONEY, // EXACTLY 10,000
    isOpen: false,
    parkStatus: 'closed',
    entranceFee: 15,
    day: 1,
    dayTime: 0.34, // 0..1 (0.25 morning, 0.5 noon, 0.75 sunset, 0.9 night)
    timeMode: 'auto', // 'auto' | 'day' | 'night'
    cleanliness: 100,
    safety: 90,
    rating: 0.5,
    ratingScore: 10,
    lastMilestone: 0,
    demandTier: 'Very Low (0-24)',
    targetVisitorCap: 0,
    maxCapacity: 50,
    isParkFull: false,
    ratingBreakdown: {},
    expansionLevel: 0,
    parkHalf: 20,
    dailyIncome: { tickets: 0, rides: 0, food: 0, shops: 0 },
    dailyExpenses: { upkeep: 0, salaries: 0, electricity: 0, cleaning: 0 },
    items: [], // { uid, id, x, z, rotY, level, priceOverride, isOpen, broken, wear, rating, ratingCount, revenue, totalGuests }
    employees: [], // { uid, type, x, z }
    visitingOwnerId: null, // null or own playerId when home
    canEditCurrentPark: true,
    mapTheme: 'sunny', // 'sunny' | 'coastal' | 'desert' | 'alpine'
    selectedVehicle: 'cruiser',
    vehicleColor: '#0f766e',
    unlockedVehicles: ['cruiser'],
    persuadedCount: 0,
    achievements: [],
    aiCompetitors: null,
    lastWeeklyRewardDay: 0,
    seasonEvent: 'regular', // 'regular' | 'summer' | 'halloween' | 'christmas' | 'newyear'
    weather: 'clear',       // 'clear' | 'rain'
    loanBalance: 0,
    loanPayment: 0,
    marketingBonus: 0,
    marketingCampaigns: [],
    adSlotContracts: {},
    adTransactions: []
  };

  // ---------- THREE.JS SCENE SETUP ----------
  if (typeof THREE === 'undefined') {
    const t = document.getElementById('toast');
    if (t) {
      t.textContent = 'Error: 3D engine (Three.js) failed to load. Check your internet connection and reload.';
      t.classList.add('show');
    }
    return;
  }

  const canvas = document.getElementById('game-canvas');
  let renderer;
  const isTouchLite = /Android|iPhone|iPad|Mobile|Tablet/i.test(navigator.userAgent || '') || ('ontouchstart' in window);
  const _devMem = Number(navigator.deviceMemory) || 0;
  const _cpuCores = Number(navigator.hardwareConcurrency) || 0;
  const _isOldAndroid = /Android\s+([5-9]|10)\b/i.test(navigator.userAgent || '');
  const isLowEndDevice = isTouchLite && ((_devMem > 0 && _devMem <= 3) || (_cpuCores > 0 && _cpuCores <= 4) || _isOldAndroid);
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isTouchLite,
      powerPreference: isLowEndDevice ? 'low-power' : 'high-performance',
      alpha: false,
      stencil: false,
      preserveDrawingBuffer: false
    });
  } catch (err) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    } catch (err2) {
      const t = document.getElementById('toast');
      if (t) {
        t.textContent = 'WebGL is unavailable in this browser. Please enable hardware acceleration or use Chrome.';
        t.classList.add('show');
      }
      return;
    }
  }
  const initW = Math.max(window.innerWidth || 1280, 320);
  const initH = Math.max(window.innerHeight || 720, 240);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLowEndDevice ? 0.85 : (isTouchLite ? 1.0 : 1.5))); // smooth FPS on older phones & Galaxy Tab A8
  renderer.setSize(initW, initH, false);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  renderer.shadowMap.enabled = !isLowEndDevice; // skip expensive shadow passes on older phones/low-RAM devices
  renderer.shadowMap.type = isTouchLite ? (THREE.BasicShadowMap || THREE.PCFShadowMap) : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x7cc4f5);
  scene.fog = new THREE.FogExp2(0xc4e5f7, 0.0011);

  const camera = new THREE.PerspectiveCamera(54, initW / initH, 0.5, isLowEndDevice ? 900 : 1800);

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.78);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
  sunLight.position.set(45, 70, 35);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(isTouchLite ? 512 : 1024, isTouchLite ? 512 : 1024);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 210;
  const sc = 86;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);

  // ---------- EMPTY PARK LAND & SURROUNDING SCENERY ----------
  const plotGroup = new THREE.Group();
  scene.add(plotGroup);

  const buildGroup = new THREE.Group();
  scene.add(buildGroup);

  function ensureOwnedParkGate() {
    let gate = state.items.find(i => i.id === 'park_entrance' && i.isOwnedMainGate);
    if (!gate) {
      gate = state.items.find(i => i.id === 'park_entrance');
    }
    const targetZ = PARK_HALF - 2.4;
    if (!gate) {
      gate = {
        uid: 'main_gate_owner',
        id: 'park_entrance',
        x: 0,
        z: targetZ,
        rotY: 0,
        level: 1,
        status: 'open',
        isOpen: true,
        broken: false,
        isOwnedMainGate: true
      };
      state.items.unshift(gate);
      spawnItemMesh(gate);
    } else if (gate.isOwnedMainGate) {
      // Keep the owner's main gate aligned directly on the south edge of their property when land expands
      gate.x = 0;
      gate.z = targetZ;
      gate.rotY = 0;
      const m = itemMeshes.get(gate.uid);
      if (m) {
        m.position.set(0, 0, targetZ);
        m.rotation.y = 0;
      }
    }
    updateWorldSigns();
    return gate;
  }

  function rebuildPlotGeometry(half) {
    PARK_HALF = half;
    while (plotGroup.children.length > 0) plotGroup.remove(plotGroup.children[0]);

    // Buildable green lawn sized exactly to current expansion level
    const landMat = new THREE.MeshStandardMaterial({ map: Tex.grass(Math.max(8, Math.round(half * 0.5))), roughness: 0.94, metalness: 0.0 });
    const land = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), landMat);
    land.rotation.x = -Math.PI / 2;
    land.receiveShadow = true;
    land.name = 'ground';
    plotGroup.add(land);

    // Clear white park boundary fence WITH A REAL OPEN PASSAGE at the south main entrance gate!
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
    const gateGapHalf = 5.3; // wide 10.6m real opening matching the entrance gate plaza & ticket booths
    const segLen = 5;
    for (let p = -half; p <= half; p += segLen) {
      const coords = [[p, -half], [-half, p], [half, p]];
      // Skip south boundary fence posts directly across the main entrance gate opening!
      if (Math.abs(p) >= gateGapHalf) coords.push([p, half]);
      coords.forEach(([x, z]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.35, 0.32), postMat);
        post.position.set(x, 0.675, z);
        post.castShadow = true;
        plotGroup.add(post);
      });
    }
    const southSideLen = Math.max(0, half - gateGapHalf);
    const edges = [
      { x: 0, z: -half, w: half * 2, d: 0.16 }, // North (intact)
      { x: -half, z: 0, w: 0.16, d: half * 2 }, // West (intact)
      { x: half, z: 0, w: 0.16, d: half * 2 },  // East (intact)
      // South split into LEFT and RIGHT sections with genuine open passage at center!
      { x: -(gateGapHalf + southSideLen / 2), z: half, w: southSideLen, d: 0.16 },
      { x: (gateGapHalf + southSideLen / 2), z: half, w: southSideLen, d: 0.16 }
    ];
    edges.forEach(e => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(e.w, 0.14, e.d), railMat);
      rail.position.set(e.x, 1.05, e.z);
      plotGroup.add(rail);
    });

    // Subtle buildable grid matching current plot
    const divisions = Math.max(8, Math.round(half / 2));
    const grid = new THREE.GridHelper(half * 2, divisions, 0xffffff, 0xe2f5d6);
    grid.position.y = 0.025;
    if (grid.material) { grid.material.opacity = 0.18; grid.material.transparent = true; }
    plotGroup.add(grid);

    // Entrance apron road right outside south fence
    const roadMat = new THREE.MeshStandardMaterial({ map: Tex.asphalt(), roughness: 0.9 });
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(14, 16), roadMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.012, half + 8);
    plotGroup.add(apron);
    if (typeof state !== 'undefined' && Array.isArray(state.items)) {
      const g = state.items.find(i => i.id === 'park_entrance' && i.isOwnedMainGate);
      if (g) {
        g.x = 0; g.z = half - 2.4; g.rotY = 0;
        const m = itemMeshes.get(g.uid);
        if (m) { m.position.set(0, 0, half - 2.4); m.rotation.y = 0; }
      }
    }
  }

  const visitorGroup = new THREE.Group();
  scene.add(visitorGroup);

  const staffGroup = new THREE.Group();
  scene.add(staffGroup);

  const remoteGroup = new THREE.Group();
  scene.add(remoteGroup);

  // Shared room map: each member's park is rendered in its own permanent plot.
  const sharedWorldGroup = new THREE.Group();
  scene.add(sharedWorldGroup);
  let sharedWorldSignature = '';
  const sharedWorldAnimatedRides = []; // { mesh, worldX, worldZ, isOpen, broken }
  const sharedWorldVisitorGroup = new THREE.Group();
  sharedWorldGroup.add(sharedWorldVisitorGroup);
  const sharedWorldVisitorPools = new Map(); // ownerId -> [{ mesh, tx, tz, rotY, color }]
  function getLocalPlotOffset() {
    const me = roomInfo && roomInfo.members ? roomInfo.members.find(m => m.playerId === state.playerId) : null;
    return { x: me ? Number(me.plotX) || 0 : 0, z: me ? Number(me.plotZ) || 0 : 0 };
  }
  function getActiveViewPlotOffset() {
    const viewOwnerId = state.visitingOwnerId || state.playerId;
    const ownerMember = roomInfo && roomInfo.members ? roomInfo.members.find(m => m.playerId === viewOwnerId) : null;
    if (ownerMember) return { x: Number(ownerMember.plotX) || 0, z: Number(ownerMember.plotZ) || 0 };
    return getLocalPlotOffset();
  }
  function rebuildSharedWorld() {
    while (sharedWorldGroup.children.length) sharedWorldGroup.remove(sharedWorldGroup.children[0]);
    sharedWorldAnimatedRides.length = 0;
    sharedWorldGroup.add(sharedWorldVisitorGroup);
    const localOffset = getLocalPlotOffset();
    const members = roomInfo && Array.isArray(roomInfo.members) ? roomInfo.members : [];
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });
    members.forEach(member => {
      if (member.playerId === state.playerId) return;
      const dx = (Number(member.plotX) || 0) - localOffset.x;
      const dz = (Number(member.plotZ) || 0) - localOffset.z;
      const data = member.parkData || {};
      const half = Math.max(20, Math.min(76, Number(data.parkHalf) || 26));
      const plot = new THREE.Group();
      plot.position.set(dx, 0, dz);
      const grass = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.MeshStandardMaterial({ color: 0x68a84f, roughness: 1 }));
      grass.rotation.x = -Math.PI / 2; grass.position.y = -0.035; grass.receiveShadow = true;
      grass.userData.sharedOwnerId = member.playerId;
      grass.userData.sharedOwnerName = member.name || 'Friend';
      plot.add(grass);
      // Entrance plaza road connecting neighbor park cleanly to the shared avenue
      const nApron = new THREE.Mesh(new THREE.PlaneGeometry(16, 22), new THREE.MeshStandardMaterial({ color: 0x3f4b59, roughness: 0.96 }));
      nApron.rotation.x = -Math.PI / 2;
      nApron.position.set(0, -0.025, half + 11);
      plot.add(nApron);
      const borderParts = [
        [0, 0.42, -half, half * 2 + 1, 0.18, 0.35],
        [0, 0.42, half, half * 2 + 1, 0.18, 0.35],
        [-half, 0.42, 0, 0.35, 0.18, half * 2 + 1],
        [half, 0.42, 0, 0.35, 0.18, half * 2 + 1]
      ];
      borderParts.forEach(([x, y, z, w, h, d]) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), edgeMat);
        rail.position.set(x, y, z); plot.add(rail);
      });
      const title = Mod.createNameTag(member.parkName || member.name || 'Friend Park', 'rgba(15,23,42,0.82)');
      title.position.set(0, 5.2, -half - 5); plot.add(title);
      (Array.isArray(data.items) ? data.items : []).forEach(item => {
        const def = Cat.getItem(item.id);
        if (!def) return;
        try {
          const model = Mod.buildModel(def.model);
          model.position.set(Number(item.x) || 0, 0, Number(item.z) || 0);
          model.rotation.y = Number(item.rotY) || 0;
          if (item.level > 1) model.scale.setScalar(1 + (item.level - 1) * 0.08);
          model.userData.sharedOwnerId = member.playerId;
          model.userData.sharedOwnerName = member.name || 'Friend';
          model.userData.sharedItemUid = item.uid;
          model.userData.sharedItemId = item.id;
          plot.add(model);
          if (def.type === 'ride') {
            sharedWorldAnimatedRides.push({
              mesh: model,
              worldX: dx + (Number(item.x) || 0),
              worldZ: dz + (Number(item.z) || 0),
              isOpen: Boolean(data.isOpen) && item.isOpen !== false,
              broken: Boolean(item.broken)
            });
          }
        } catch (_e) {}
      });
      // Render neighbor park employees so staff are visible across the shared world
      (Array.isArray(data.employees) ? data.employees.slice(0, 12) : []).forEach((emp, idx) => {
        try {
          const eColor = emp.type === 'security' ? '#1e3a8a' : (emp.type === 'mechanic' ? '#f59e0b' : (emp.type === 'cleaner' ? '#10b981' : '#8b5cf6'));
          const sm = Mod.createHuman({ shirtColor: eColor });
          const sx = Number.isFinite(Number(emp.x)) ? Number(emp.x) : ((idx % 4) - 1.5) * 4;
          const sz = Number.isFinite(Number(emp.z)) ? Number(emp.z) : Math.max(4, half - 8);
          sm.position.set(sx, 0, sz);
          plot.add(sm);
        } catch (_e) {}
      });
      // Sync initial visitor snapshot for this neighbor plot
      if (Array.isArray(member.visitors) && member.visitors.length > 0) {
        updateSharedWorldVisitors(member.playerId, member.plotX, member.plotZ, member.visitors);
      }
      if (data.adSlotContracts && typeof data.adSlotContracts === 'object') {
        const slotGoals = {
          fence_west:    { x: -Math.max(11, Math.round(half * 0.44)), z: half + 1.0, ry: 0, isBanner: true },
          fence_east:    { x:  Math.max(11, Math.round(half * 0.44)), z: half + 1.0, ry: 0, isBanner: true },
          entrance_west: { x: -Math.max(14, Math.round(half * 0.46)), z: Math.max(half + 11, 72), ry: 0.25, isBanner: false },
          entrance_east: { x:  Math.max(14, Math.round(half * 0.46)), z: Math.max(half + 11, 72), ry: -0.25, isBanner: false },
          roadside_west: { x: -Math.max(30, Math.round(half * 0.85)), z: Math.max(half + 18, 82), ry: 0.12, isBanner: false },
          roadside_east: { x:  Math.max(30, Math.round(half * 0.85)), z: Math.max(half + 18, 82), ry: -0.12, isBanner: false },
          highway_west:  { x: -Math.max(56, Math.round(half * 1.15)), z: Math.max(half + 22, 84), ry: 0.18, isBanner: false },
          highway_east:  { x:  Math.max(56, Math.round(half * 1.15)), z: Math.max(half + 22, 84), ry: -0.18, isBanner: false }
        };
        Object.entries(data.adSlotContracts).forEach(([slotId, c]) => {
          if (!c || (c.status !== 'active' && c.status !== 'paid')) return;
          const g = slotGoals[slotId];
          if (!g) return;
          try {
            const grp = new THREE.Group();
            grp.position.set(g.x, 0, g.z);
            grp.rotation.y = g.ry;
            const mat = new THREE.MeshBasicMaterial({ map: createBillboardTexture(c.companyName || 'SPONSOR', c.tagline || 'OFFICIAL PARTNER', true, c.color || '#0284c7') });
            const frame = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
            const board = new THREE.Mesh(new THREE.BoxGeometry(g.isBanner ? 6.8 : 9.6, g.isBanner ? 2.2 : 4.9, 0.3), frame);
            board.position.y = g.isBanner ? 2.3 : 7.6;
            const face = new THREE.Mesh(new THREE.PlaneGeometry(g.isBanner ? 6.4 : 9.0, g.isBanner ? 1.9 : 4.4), mat);
            face.position.set(0, g.isBanner ? 2.3 : 7.6, 0.2);
            grp.add(board, face);
            plot.add(grp);
          } catch (_e) {}
        });
      }
      sharedWorldGroup.add(plot);
    });

    // Build a connected street grid between adjacent member plots.
    // Park building coordinates stay local to each owner; this layer uses
    // stable room-wide plot coordinates for the roads between properties.
    const membersBySlot = new Map(members.map(m => [Number(m.plotSlot), m]));
    const plotHalf = member => Math.max(20, Math.min(76, Number(member && member.parkData && member.parkData.parkHalf) || 26));
    const roadSurfaceMat = new THREE.MeshStandardMaterial({ color: 0x3f4b59, roughness: 0.98 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.9 });
    const laneMat = new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.8 });
    function addStreetBetween(a, b, horizontal) {
      const ax = (Number(a.plotX) || 0) - localOffset.x;
      const az = (Number(a.plotZ) || 0) - localOffset.z;
      const bx = (Number(b.plotX) || 0) - localOffset.x;
      const bz = (Number(b.plotZ) || 0) - localOffset.z;
      const gap = Math.max(12, Math.hypot(bx - ax, bz - az) - plotHalf(a) - plotHalf(b));
      const midX = (ax + bx) / 2;
      const midZ = (az + bz) / 2;
      const road = new THREE.Mesh(
        new THREE.BoxGeometry(horizontal ? gap : 11, 0.06, horizontal ? 11 : gap),
        roadSurfaceMat
      );
      road.position.set(midX, -0.02, midZ);
      sharedWorldGroup.add(road);
      for (const side of [-1, 1]) {
        const sidewalk = new THREE.Mesh(
          new THREE.BoxGeometry(horizontal ? gap : 2.2, 0.075, horizontal ? 2.2 : gap),
          sidewalkMat
        );
        sidewalk.position.set(midX + (horizontal ? 0 : side * 6.6), 0.005, midZ + (horizontal ? side * 6.6 : 0));
        sharedWorldGroup.add(sidewalk);
      }
      const dash = new THREE.Mesh(
        new THREE.BoxGeometry(horizontal ? Math.min(5, gap * 0.35) : 0.22, 0.025, horizontal ? 0.22 : Math.min(5, gap * 0.35)),
        laneMat
      );
      dash.position.set(midX, 0.018, midZ);
      sharedWorldGroup.add(dash);
    }
    members.forEach(member => {
      const slot = Number(member.plotSlot);
      const right = membersBySlot.get(slot + 1);
      const below = membersBySlot.get(slot + 5);
      if (right && slot % 5 !== 4) addStreetBetween(member, right, true);
      if (below) addStreetBetween(member, below, false);
    });

    sharedWorldSignature = members.map(m => `${m.playerId}:${m.plotSlot}:${m.plotX}:${m.plotZ}:${m.parkData && m.parkData.updatedAt || 0}`).join('|');
    if (!state.visitingOwnerId) sharedWorldGroup.visible = true;
    // Reposition remote players using the same plot offsets as the shared map.
    remoteAvatars.forEach((entry, pid) => {
      const m = members.find(x => x.playerId === pid);
      if (m && !entry.worldPosition) entry.offset = { x: (Number(m.plotX) || 0) - localOffset.x, z: (Number(m.plotZ) || 0) - localOffset.z };
    });
  }

  function updateSharedWorldVisitors(ownerId, plotX, plotZ, list) {
    if (!ownerId || ownerId === state.playerId || !Array.isArray(list)) return;
    const localOffset = getLocalPlotOffset();
    const dx = (Number(plotX) || 0) - localOffset.x;
    const dz = (Number(plotZ) || 0) - localOffset.z;
    let pool = sharedWorldVisitorPools.get(ownerId);
    if (!pool) { pool = []; sharedWorldVisitorPools.set(ownerId, pool); }
    const count = Math.min(20, list.length);
    for (let i = 0; i < count; i++) {
      const [vx, vz, vry, vcol] = list[i];
      const wx = dx + (Number(vx) || 0);
      const wz = dz + (Number(vz) || 0);
      let entry = pool[i];
      if (!entry) {
        const mesh = Mod.createHuman({ shirtColor: vcol || '#38bdf8' });
        mesh.position.set(wx, 0, wz);
        mesh.rotation.y = Number(vry) || 0;
        sharedWorldVisitorGroup.add(mesh);
        entry = { mesh, tx: wx, tz: wz, rotY: Number(vry) || 0 };
        pool.push(entry);
      } else {
        entry.mesh.visible = true;
        entry.tx = wx;
        entry.tz = wz;
        entry.rotY = Number(vry) || 0;
      }
    }
    for (let i = count; i < pool.length; i++) {
      pool[i].mesh.visible = false;
    }
  }

  const cityHouses = [];
  const worldHills = []; // { id, x, z, insideX, insideZ, doorX, doorZ, doorPivot, doorOpenTimer, sidewalkX, sidewalkZ, nextDepartAt, departCooldown }
  let simClock = 0;
  let tabHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
  let playerActiveTimer = 0;
  let visitorCyclePhase = 'paused_empty'; // 'paused_empty' | 'spawning_group' | 'active_visit'
  let cycleGroupRemaining = 0;
  let cycleGroupNumber = 0;
  let pauseWaitTimer = 1.5; // brief pause before first group enters when OPEN
  let simPaused = false;
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      tabHidden = Boolean(document.hidden);
      if (!tabHidden && state.isOpen && visitors.length === 0) {
        pauseWaitTimer = Math.min(pauseWaitTimer, 1.5);
      }
    });
  }
  function markPlayerActive(secs = 6) {
    playerActiveTimer = Math.max(playerActiveTimer, secs);
  }
  function getCycleGroupSize(demand, maxCap) {
    const eff = Math.min(demand.targetCap, maxCap);
    if (eff <= 0) return 0;
    const score = Number(demand && demand.total) || Number(state.ratingScore) || 10;
    const base = score >= 200 ? 12 : score >= 150 ? 9 : score >= 100 ? 7 : score >= 50 ? 5 : 3;
    return Math.max(1, Math.min(base, eff));
  }
  function setSimPaused(paused, reasonToast) {
    const next = Boolean(paused);
    if (simPaused !== next) {
      simPaused = next;
      state.simPaused = simPaused;
      state.visitorCyclePhase = visitorCyclePhase;
      if (reasonToast) showToast(reasonToast);
      syncParkToServer();
    } else {
      state.simPaused = simPaused;
      state.visitorCyclePhase = visitorCyclePhase;
    }
  }
  let cityWelcomeSignMesh = null;

  function updateWorldSigns() {
    if (cityWelcomeSignMesh && cityWelcomeSignMesh.material) {
      cityWelcomeSignMesh.material.map = Tex.signTexture(`WELCOME TO ${state.cityName.toUpperCase()}`, '#0f172a', '#fde047');
      cityWelcomeSignMesh.material.needsUpdate = true;
    }
    itemMeshes.forEach((mesh, uid) => {
      const it = state.items.find(x => x.uid === uid);
      if (it && it.id === 'park_entrance' && mesh.userData && mesh.userData.anim && mesh.userData.anim.parkSignMesh) {
        const sm = mesh.userData.anim.parkSignMesh;
        sm.material.map = Tex.signTexture(state.parkName.toUpperCase(), '#1e3a8a', '#fde047');
        sm.material.needsUpdate = true;
      }
    });
  }

  function buildEnvironment() {
    rebuildPlotGeometry(PARK_HALF);

    // Continuous textured outer world terrain extending 680m x 680m seamlessly at y = -0.04
    const outerMat = new THREE.MeshStandardMaterial({ map: Tex.grass(68), color: 0xdff2d8, roughness: 0.98, metalness: 0.0 });
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(680, 680), outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.04;
    outer.receiveShadow = true;
    scene.add(outer);

    // Outer East-West Avenue Highway & Concrete Sidewalks right outside the max park south edge
    const roadMat = new THREE.MeshStandardMaterial({ map: Tex.asphalt(), roughness: 0.92 });
    const walkMat = new THREE.MeshStandardMaterial({ map: Tex.stonePath(), roughness: 0.88 });
    const avenue = new THREE.Mesh(new THREE.PlaneGeometry(320, 12), roadMat);
    avenue.rotation.x = -Math.PI / 2;
    avenue.position.set(0, -0.01, CITY_AVENUE_Z);
    avenue.receiveShadow = true;
    scene.add(avenue);

    [CITY_AVENUE_Z - 7.8, CITY_AVENUE_Z + 7.8].forEach(zPos => {
      const sidewalk = new THREE.Mesh(new THREE.PlaneGeometry(320, 3.6), walkMat);
      sidewalk.rotation.x = -Math.PI / 2;
      sidewalk.position.set(0, -0.005, zPos);
      sidewalk.receiveShadow = true;
      scene.add(sidewalk);
    });

    // Outer connector promenade linking the park apron seamlessly to the avenue at every expansion level
    const connector = new THREE.Mesh(new THREE.PlaneGeometry(14, 62), walkMat);
    connector.rotation.x = -Math.PI / 2;
    connector.position.set(0, -0.015, 51);
    connector.receiveShadow = true;
    scene.add(connector);

    // Outer avenue street lamps (grounded firmly at y = 0)
    for (let lx = -110; lx <= 110; lx += 22) {
      if (Math.abs(lx) < 10) continue;
      const lamp = Mod.buildModel('lamp_post');
      lamp.position.set(lx, -0.02, CITY_AVENUE_Z - 8.4);
      scene.add(lamp);
    }

    // Surrounding scenic rolling hills placed safely well outside the 152m x 152m expanded park & neighborhood
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.98 });
    const hillSpots = [
      [-165, -158, 48, 22], [0, -182, 62, 26], [172, -152, 50, 23],
      [-186, 12, 44, 19], [198, 24, 46, 20], [-148, 168, 42, 16], [156, 166, 44, 17]
    ];
    hillSpots.forEach(([x, z, r, h]) => {
      worldHills.push({ x, z, r });
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hillMat);
      hill.scale.set(1.25, h / r, 1.05);
      hill.position.set(x, -0.6, z);
      hill.receiveShadow = true;
      scene.add(hill);
    });

    // Scenic distant lake with concrete shoreline bank (safely east of expanded park)
    const bank = new THREE.Mesh(
      new THREE.CircleGeometry(30.5, 36),
      new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.95 })
    );
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(132, -0.025, -30);
    scene.add(bank);
    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(28.5, 36),
      new THREE.MeshStandardMaterial({ map: Tex.water(), roughness: 0.14, metalness: 0.18 })
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(132, -0.01, -30);
    scene.add(lake);

    // Distant grounded neighborhood buildings / resort cottages beyond the avenue
    // City Welcome Arch Sign spanning the promenade south of the avenue
    const archGrp = new THREE.Group();
    archGrp.position.set(0, 0, 74.2);
    [-6.2, 6.2].forEach(px => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), new THREE.MeshStandardMaterial({ map: Tex.brick('#9a3412'), roughness: 0.7 }));
      col.position.set(px, 3.1, 0);
      col.castShadow = true;
      archGrp.add(col);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.5, 1.0), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 }));
    beam.position.set(0, 6.3, 0);
    archGrp.add(beam);
    cityWelcomeSignMesh = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 1.18, 0.16),
      new THREE.MeshStandardMaterial({ map: Tex.signTexture(`WELCOME TO ${state.cityName.toUpperCase()}`, '#0f172a', '#fde047'), emissive: 0x1e293b, emissiveIntensity: 0.25 })
    );
    cityWelcomeSignMesh.position.set(0, 6.3, -0.56);
    archGrp.add(cityWelcomeSignMesh);
    const signBack = cityWelcomeSignMesh.clone();
    signBack.position.set(0, 6.3, 0.56);
    signBack.rotation.y = Math.PI;
    archGrp.add(signBack);
    scene.add(archGrp);

    // Living Residential Neighborhood Streets & 12 Detailed Houses (with doors, windows, roofs & gardens)
    const houseDefs = [
      // South residential street (facing North toward avenue sidewalk z=93.8)
      { x: -60, z: 106, rotY: Math.PI, wall: '#fef3c7', roof: '#b91c1c' },
      { x: -40, z: 106, rotY: Math.PI, wall: '#e0f2fe', roof: '#1e3a8a' },
      { x: -20, z: 106, rotY: Math.PI, wall: '#fce7f3', roof: '#9d174d' },
      { x: 20,  z: 106, rotY: Math.PI, wall: '#ffedd5', roof: '#c2410c' },
      { x: 40,  z: 106, rotY: Math.PI, wall: '#f1f5f9', roof: '#0f766e' },
      { x: 60,  z: 106, rotY: Math.PI, wall: '#fef9c3', roof: '#78350f' },
      // West residential street (safely west of expanded 152m park)
      { x: -98, z: -24, rotY: Math.PI / 2, wall: '#f8fafc', roof: '#1e3a8a' },
      { x: -98, z: 0,   rotY: Math.PI / 2, wall: '#ffedd5', roof: '#9a3412' },
      { x: -98, z: 24,  rotY: Math.PI / 2, wall: '#dcfce7', roof: '#166534' },
      { x: -98, z: 48,  rotY: Math.PI / 2, wall: '#fef3c7', roof: '#b45309' },
      // East residential street (south of scenic lake, east of expanded park)
      { x: 98,  z: 24,  rotY: -Math.PI / 2, wall: '#e0f2fe', roof: '#0369a1' },
      { x: 98,  z: 48,  rotY: -Math.PI / 2, wall: '#fce7f3', roof: '#86198f' }
    ];

    // Neighborhood connector sidewalks linking West & East streets straight to the main boulevard
    [-86, 86].forEach(sx => {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 128), walkMat);
      sw.rotation.x = -Math.PI / 2;
      sw.position.set(sx, -0.008, 22);
      sw.receiveShadow = true;
      scene.add(sw);
    });

    houseDefs.forEach(hd => {
      const hGrp = new THREE.Group();
      hGrp.position.set(hd.x, 0, hd.z);
      hGrp.rotation.y = hd.rotY;

      // Garden lawn pad & sidewalk strip
      const garden = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.12, 10.5), new THREE.MeshStandardMaterial({ map: Tex.grass(4), color: 0xbef2a2, roughness: 0.95 }));
      garden.position.y = -0.01;
      garden.receiveShadow = true;
      hGrp.add(garden);

      // House main walls (grounded solidly)
      const body = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.2, 6.2), new THREE.MeshStandardMaterial({ map: Tex.plaster(hd.wall), roughness: 0.78 }));
      body.position.set(0, 2.1, -0.6);
      body.castShadow = true;
      body.receiveShadow = true;
      hGrp.add(body);

      // Pitched tiled roof
      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.6, 4), new THREE.MeshStandardMaterial({ map: Tex.roofTiles(hd.roof), roughness: 0.7 }));
      roof.position.set(0, 5.5, -0.6);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      hGrp.add(roof);

      // Real hinged swinging Front Entrance Door + porch overhang (faces +Z locally)
      const doorPivot = new THREE.Group();
      doorPivot.position.set(-0.575, 0.0, 2.54);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.15, 0.12), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.55 }));
      door.position.set(0.575, 1.08, 0);
      doorPivot.add(door);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 }));
      handle.position.set(1.0, 1.05, 0.09);
      doorPivot.add(handle);
      hGrp.add(doorPivot);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 1.2), new THREE.MeshStandardMaterial({ color: hd.roof, roughness: 0.6 }));
      porch.position.set(0, 2.38, 3.05);
      hGrp.add(porch);
      const stoop = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 1.6), new THREE.MeshStandardMaterial({ map: Tex.stonePath(), roughness: 0.9 }));
      stoop.position.set(0, 0.08, 3.3);
      hGrp.add(stoop);

      // Windows on front wall
      const winMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0xfef08a, emissiveIntensity: 0.22, roughness: 0.2 });
      [-2.2, 2.2].forEach(wx => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 0.12), winMat);
        w.position.set(wx, 2.25, 2.54);
        hGrp.add(w);
      });

      // Garden hedge bushes flanking the walkway
      const bushMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88 });
      [-2.4, 2.4].forEach(bx => {
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), bushMat);
        bush.scale.set(1.3, 0.8, 0.9);
        bush.position.set(bx, 0.45, 3.6);
        hGrp.add(bush);
      });

      scene.add(hGrp);

      // Record real front door world coordinates so residents physically exit their homes!
      const c = Math.cos(hd.rotY);
      const sn = Math.sin(hd.rotY);
      const insideX = hd.x + 0 * c + 1.2 * sn;
      const insideZ = hd.z - 0 * sn + 1.2 * c;
      const doorX = hd.x + 0 * c + 4.4 * sn;
      const doorZ = hd.z - 0 * sn + 4.4 * c;
      const hIdx = cityHouses.length;
      cityHouses.push({
        id: hIdx,
        x: hd.x,
        z: hd.z,
        insideX,
        insideZ,
        doorX,
        doorZ,
        doorPivot,
        doorOpenTimer: 0,
        sidewalkX: Math.abs(hd.x) > 88 ? (hd.x > 0 ? 86 : -86) : hd.x,
        sidewalkZ: CITY_SIDEWALK_Z,
        nextDepartAt: (hIdx % 4) * 2.2 + Math.random() * 1.5,
        departCooldown: 9 + (hIdx % 5) * 2.5
      });
    });

    // Outer lush forest planted FIRMLY into ground (y = -0.04 so trunk never floats!)
    const forestCoords = [];
    for (let i = 0; i < 72; i++) {
      const ang = (i / 72) * Math.PI * 2;
      const dist = 104 + (i % 4) * 10;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      if (Math.abs(tx) < 92 && Math.abs(tz) < 92) continue;
      if (tz > CITY_AVENUE_Z - 14 && tz < CITY_AVENUE_Z + 14) continue;
      if (Math.abs(tx) < 14 && tz > 65 && tz < 120) continue;
      if (Math.hypot(tx - 132, tz + 30) < 38) continue;
      if (hillSpots.some(([hx, hz, hr]) => Math.hypot(tx - hx, tz - hz) < hr * 1.15)) continue;
      forestCoords.push({ x: tx, z: tz, s: 1.0 + (i % 3) * 0.25, palm: i % 3 === 0 });
    }
    if (forestCoords.length > 0 && typeof THREE.InstancedMesh === 'function') {
      const dummy = new THREE.Object3D();
      const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 3.6, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
      const crownGeo = new THREE.SphereGeometry(2.05, 8, 6);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.88 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, forestCoords.length);
      const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, forestCoords.length);
      forestCoords.forEach((ft, idx) => {
        dummy.position.set(ft.x, 1.7 * ft.s - 0.04, ft.z);
        dummy.scale.set(ft.s, ft.s * (ft.palm ? 1.3 : 1.0), ft.s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(ft.x, (ft.palm ? 4.4 : 3.9) * ft.s, ft.z);
        dummy.scale.set(ft.s * (ft.palm ? 1.25 : 1.05), ft.s * (ft.palm ? 0.45 : 1.0), ft.s * (ft.palm ? 1.25 : 1.05));
        dummy.updateMatrix();
        crownInst.setMatrixAt(idx, dummy.matrix);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      scene.add(trunkInst);
      scene.add(crownInst);
    } else {
      forestCoords.forEach(ft => {
        const tree = Mod.buildModel(ft.palm ? 'tree_palm' : 'tree_oak');
        tree.position.set(ft.x, -0.04, ft.z);
        tree.scale.setScalar(ft.s);
        scene.add(tree);
      });
    }

    // Fluffy 3D clouds floating high above the horizon
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0, emissive: 0xe0f2fe, emissiveIntensity: 0.15 });
    const cloudCoords = [
      [-65, 42, -90, 1.3], [15, 48, -110, 1.6], [80, 40, -75, 1.2],
      [-95, 46, -15, 1.4], [92, 50, 25, 1.3], [-25, 44, -65, 1.0]
    ];
    cloudCoords.forEach(([cx, cy, cz, cs]) => {
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      cg.scale.setScalar(cs);
      const puffs = [[-4.5, 0, 0, 3.8], [0, 1.6, 0, 5.0], [4.8, 0.2, 0.4, 3.9], [1.8, -0.4, 2.2, 3.2]];
      puffs.forEach(([px, py, pz, pr]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 10, 8), cloudMat);
        puff.scale.set(1.25, 0.65, 1.0);
        puff.position.set(px, py, pz);
        cg.add(puff);
      });
      scene.add(cg);
    });
  }
  buildEnvironment();

  // ---------- SIMPLE DRIVEABLE CAR (LOCAL + REMOTE) ----------
  function createDriveCar(color = '#0f766e') {
    const car = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.28 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x172033, roughness: 0.55 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9bdcf5, roughness: 0.18, metalness: 0.12 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.62, 3.65), paint);
    body.position.y = 0.72; body.castShadow = true; car.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.68, 1.72), glass);
    cabin.position.set(0, 1.28, -0.12); cabin.castShadow = true; car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 1.78), paint);
    roof.position.set(0, 1.64, -0.12); car.add(roof);
    const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.28, 14);
    [[-1.08,0.48,1.12],[1.08,0.48,1.12],[-1.08,0.48,-1.12],[1.08,0.48,-1.12]].forEach(([x,y,z])=>{
      const w = new THREE.Mesh(wheelGeo, dark); w.rotation.z = Math.PI/2; w.position.set(x,y,z); w.castShadow = true; car.add(w);
    });
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.18,0.2,0.18), dark);
    bumper.position.set(0,0.52,1.84); car.add(bumper);
    car.userData.isDriveCar = true;
    return car;
  }

  // ---------- PLAYER CHARACTER ----------
  const playerMesh = Mod.createHuman({ gender: 'male', shirtColor: state.shirtColor, hatColor: '#f59e0b' });
  playerMesh.position.set(0, 0, 12);
  playerMesh.rotation.y = Math.PI;
  scene.add(playerMesh);
  const playerCar = createDriveCar('#0f766e');
  playerCar.visible = false;
  scene.add(playerCar);
  const playerNameTag = Mod.createNameTag(state.playerName, 'rgba(37,99,235,0.85)');
  playerNameTag.position.set(0, 2.25, 0);
  playerMesh.add(playerNameTag);

  const playerState = {
    x: 0,
    y: 0,
    vy: 0,
    grounded: true,
    z: 12,
    rotY: Math.PI,
    speed: 0,
    ridingId: null,
    driving: false
  };

  // ---------- REAL PHYSICAL RIDE ATTACHMENT (PLAYER & VISITORS) ----------
  let playerRideSession = null; // { itemUid, timer, seatNode, seatIdx, def }

  function attachHumanToRideSeat(mesh, item, preferredIdx = -1) {
    const rideMesh = itemMeshes.get(item.uid);
    const seats = rideMesh && rideMesh.userData && rideMesh.userData.anim && rideMesh.userData.anim.seats;
    if (!seats || seats.length === 0) return null;
    const idx = preferredIdx >= 0 ? (preferredIdx % seats.length) : Math.floor(Math.random() * seats.length);
    const seat = seats[idx];
    if (!seat) return null;

    // Support BOTH wrapped { node, offset, rotY } seats AND bare THREE.Group seats
    const isWrapped = Boolean(seat.node && Array.isArray(seat.offset));
    const seatNode = isWrapped ? seat.node : seat;
    if (!seatNode || typeof seatNode.add !== 'function') return null;

    const playMode = (seatNode.userData && seatNode.userData.playMode) || 'sitting';
    const isStandingPlay = (playMode === 'playing' || playMode === 'standing');
    // animateHuman(isSitting=true) puts hips at +0.54m above mesh.position.y -> -0.52m seats hips flush on the cushion!
    const offset = isWrapped
      ? seat.offset
      : (isStandingPlay ? [0, 0, 0] : [0, -0.52, 0]);
    const rotY = isWrapped ? (seat.rotY || 0) : (seat.rotation ? 0 : 0);

    if (mesh.parent) mesh.parent.remove(mesh);
    seatNode.add(mesh);
    mesh.position.set(offset[0], offset[1], offset[2]);
    mesh.rotation.set(0, rotY, 0);
    mesh.visible = true;
    if (mesh.userData) mesh.userData.playMode = playMode;
    Mod.animateHuman(mesh, isStandingPlay ? 2.6 : 0, 0.016, !isStandingPlay);
    return { seatIdx: idx, seatNode, playMode };
  }

  function detachHumanFromRide(mesh, targetParent, item) {
    if (mesh.parent) mesh.parent.remove(mesh);
    targetParent.add(mesh);
    const q = getQueueInfo(item);
    const ex = q ? q.exitPos : { x: (item ? item.x : 0) + 2, z: (item ? item.z : 0) + 3 };
    mesh.position.set(ex.x, 0, ex.z);
    mesh.rotation.set(0, 0, 0);
    mesh.visible = true;
    if (mesh.userData) mesh.userData.playMode = null;
    Mod.animateHuman(mesh, 0, 0.016, false);
    return ex;
  }

  function mountPlayerIntoRide(item, def) {
    const attached = attachHumanToRideSeat(playerMesh, item, 0);
    if (!attached) {
      playerRideSession = null;
      showToast('Could not board ride.');
      return;
    }
    playerState.ridingId = item.uid;
    playerRideSession = {
      phase: 'riding',
      rideUid: item.uid,
      item,
      def,
      timer: Math.max(7, Math.min(12, def.duration || 9)),
      seatIdx: attached.seatIdx
    };
    const _rq = rideQueues.get(item.uid);
    if (_rq) { _rq.opState = 'running'; _rq.runTimer = Math.max(_rq.runTimer || 0, playerRideSession.timer); }
    camState.fpLookYaw = 0;
    camState.fpLookPitch = -0.06;
    if (playerMesh.userData && playerMesh.userData.rig && playerMesh.userData.rig.head) {
      playerMesh.userData.rig.head.visible = false; // prevent clipping inside own face/hat
    }
    const exitBtn = document.getElementById('btn-exit-ride');
    if (exitBtn) exitBtn.style.display = 'block';
    showToast(`👁️ First-Person Ride: ${def.name}! Drag to look around.`);
  }

  function startPlayerRide(item, def) {
    if (playerRideSession) return;
    if (getItemStatus(item) !== 'open') {
      showToast('This ride is currently closed or under maintenance.');
      return;
    }
    closeInspector();
    const q = getQueueInfo(item);
    const bp = q ? q.boardingPos : { x: item.x, z: item.z + 3 };
    const dist = Math.hypot(bp.x - playerState.x, bp.z - playerState.z);
    if (dist > 3.0) {
      playerRideSession = {
        phase: 'walking_to_board',
        item,
        def,
        targetX: bp.x,
        targetZ: bp.z
      };
      showToast(`Walking to ${def.name} boarding area...`);
    } else {
      mountPlayerIntoRide(item, def);
    }
  }

  function endPlayerRide() {
    if (!playerRideSession) return;
    const { item, def } = playerRideSession;
    const ex = detachHumanFromRide(playerMesh, scene, item);
    playerState.x = ex.x + (Math.random() - 0.5) * 0.4;
    playerState.z = ex.z + (Math.random() - 0.5) * 0.4;
    playerMesh.position.set(playerState.x, 0, playerState.z);
    playerState.ridingId = null;
    playerState.speed = 0;
    playerRideSession = null;
    camState.fpLookYaw = 0;
    camState.fpLookPitch = 0;
    if (playerMesh.userData && playerMesh.userData.rig && playerMesh.userData.rig.head) {
      playerMesh.userData.rig.head.visible = camState.walkView !== '1p';
    }
    const exitBtn = document.getElementById('btn-exit-ride');
    if (exitBtn) exitBtn.style.display = 'none';
    showToast(`Exited ${def.name}!`);
  }

  // ---------- CAMERA SYSTEM (Smooth Tablet Touch Controls) ----------
  const camState = {
    yaw: 0.0,       // radians around target; 0 = camera at +Z looking toward -Z
    pitch: 0.42,    // radians above horizon (shows sky + hills + wide green park)
    dist: 26,
    mode: 'follow', // 'follow' | 'top' | 'free'
    walkView: '3p', // '3p' | '1p'
    fpLookYaw: 0,
    fpLookPitch: 0,
    target: new THREE.Vector3(0, 1.4, 12),
    sens: 1.0,
    joySens: 1.0
  };

  function updateCamera(dt) {
    // 1. TRUE FIRST-PERSON PASSENGER-EYE VIEW when riding ANY attraction (own park or friend's park!)
    if (playerRideSession && playerRideSession.phase === 'riding') {
      playerMesh.updateMatrixWorld(true);
      // Passenger eyes local offset on seated human (head at y≈1.22 while sitting, slightly forward +Z)
      const eyeWorld = new THREE.Vector3(0, 1.24, 0.16).applyMatrix4(playerMesh.matrixWorld);
      const lookLocal = new THREE.Vector3(
        Math.sin(camState.fpLookYaw) * Math.cos(camState.fpLookPitch) * 14,
        1.24 + Math.sin(camState.fpLookPitch) * 14,
        Math.cos(camState.fpLookYaw) * Math.cos(camState.fpLookPitch) * 14
      );
      const lookWorld = lookLocal.applyMatrix4(playerMesh.matrixWorld);
      camera.position.copy(eyeWorld);
      camera.lookAt(lookWorld);
      return;
    }

    // 2. OPTIONAL FIRST-PERSON WALKING VIEW around the park
    if (camState.walkView === '1p' && camState.mode !== 'top') {
      playerMesh.updateMatrixWorld(true);
      const eyeWorld = new THREE.Vector3(playerState.x, 1.56, playerState.z);
      const lookX = playerState.x - Math.sin(camState.yaw) * Math.cos(camState.pitch - 0.35) * 10;
      const lookY = 1.56 + Math.sin(-(camState.pitch - 0.42)) * 6;
      const lookZ = playerState.z - Math.cos(camState.yaw) * Math.cos(camState.pitch - 0.35) * 10;
      camera.position.copy(eyeWorld);
      camera.lookAt(lookX, lookY, lookZ);
      return;
    }

    // 3. NORMAL SMOOTH THIRD-PERSON / TOP-DOWN CAMERA
    if (camState.mode === 'follow') {
      camState.target.x += (playerState.x - camState.target.x) * Math.min(1, dt * 8);
      camState.target.z += (playerState.z - camState.target.z) * Math.min(1, dt * 8);
      camState.target.y += (1.2 - camState.target.y) * Math.min(1, dt * 8);
    }
    const pitch = camState.mode === 'top' ? 1.42 : camState.pitch;
    const dist = camState.mode === 'top' ? Math.max(camState.dist, 46) : camState.dist;

    const cx = camState.target.x + dist * Math.sin(camState.yaw) * Math.cos(pitch);
    const cy = camState.target.y + dist * Math.sin(pitch);
    const cz = camState.target.z + dist * Math.cos(camState.yaw) * Math.cos(pitch);

    camera.position.set(cx, Math.max(2.0, cy), cz);
    camera.lookAt(camState.target);
  }

  // ---------- JOYSTICK INPUT (CAMERA-RELATIVE, MULTITOUCH-SAFE, DYNAMIC SIZE) ----------
  const joy = { active: false, id: null, dx: 0, dy: 0 };

  const joyZone = document.getElementById('joystick-zone');
  const joyKnob = document.getElementById('joystick-knob');
  let customizingControls = false;

  function resetJoy() {
    const prevId = joy.id;
    joy.active = false;
    joy.id = null;
    joy.dx = 0;
    joy.dy = 0;
    if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
    if (joyZone && prevId !== null && typeof prevId === 'number') {
      try {
        if (!joyZone.hasPointerCapture || joyZone.hasPointerCapture(prevId)) {
          joyZone.releasePointerCapture(prevId);
        }
      } catch (_e) {}
    }
  }

  function updateJoyFromClient(clientX, clientY) {
    if (!joyZone || !joyKnob) return;
    const rect = joyZone.getBoundingClientRect();
    const maxR = Math.max(24, (rect.width || 140) * 0.34);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    const ndx = dx / maxR;
    const ndy = dy / maxR;
    if (!Number.isFinite(ndx) || !Number.isFinite(ndy)) return;
    joy.dx = ndx; // -1 left .. +1 right
    joy.dy = ndy; // -1 forward (up) .. +1 backward (down)
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  if (joyZone) {
    joyZone.addEventListener('pointerdown', e => {
      if (customizingControls) return;
      e.preventDefault();
      e.stopPropagation();
      // Always allow a fresh touch on the joystick zone to take control cleanly
      // so a missed pointerup/lost capture can NEVER permanently lock movement.
      if (joy.active && joy.id !== null && joy.id !== e.pointerId) resetJoy();
      joy.active = true;
      joy.id = e.pointerId;
      try { joyZone.setPointerCapture(e.pointerId); } catch (_e) {}
      updateJoyFromClient(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', e => {
      if (customizingControls || !joy.active || e.pointerId !== joy.id) return;
      e.preventDefault();
      e.stopPropagation();
      updateJoyFromClient(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointerup', e => {
      if (e.pointerId === joy.id) resetJoy();
    });
    joyZone.addEventListener('pointercancel', e => {
      if (e.pointerId === joy.id) resetJoy();
    });
    joyZone.addEventListener('lostpointercapture', e => {
      if (joy.active && e.pointerId === joy.id) resetJoy();
    });
    // Touch fallback ONLY when PointerEvent is unavailable — prevents overwriting joy.id on Android/iOS!
    if (!window.PointerEvent) {
      joyZone.addEventListener('touchstart', e => {
        if (customizingControls || !e.changedTouches || !e.changedTouches.length) return;
        const t = e.changedTouches[0];
        joy.active = true;
        joy.id = 'touch_' + t.identifier;
        updateJoyFromClient(t.clientX, t.clientY);
      }, { passive: true });
      joyZone.addEventListener('touchmove', e => {
        if (customizingControls || !joy.active || !e.changedTouches) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if ('touch_' + t.identifier === joy.id) {
            e.preventDefault();
            updateJoyFromClient(t.clientX, t.clientY);
            break;
          }
        }
      }, { passive: false });
      joyZone.addEventListener('touchend', e => {
        if (!e.changedTouches) return resetJoy();
        for (let i = 0; i < e.changedTouches.length; i++) {
          if ('touch_' + e.changedTouches[i].identifier === joy.id) return resetJoy();
        }
      }, { passive: true });
      joyZone.addEventListener('touchcancel', () => { resetJoy(); }, { passive: true });
    }
  }
  window.addEventListener('pointerup', e => {
    if (joy.active && e.pointerId === joy.id) resetJoy();
  });
  window.addEventListener('pointercancel', e => { if (joy.active && e.pointerId === joy.id) resetJoy(); });
  window.addEventListener('blur', () => { if (joy.active) resetJoy(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && joy.active) resetJoy(); });

  // Tap toast to dismiss immediately
  const toastEl = document.getElementById('toast');
  if (toastEl) toastEl.addEventListener('click', () => toastEl.classList.remove('show'));

  // ---------- BUILDING MESHES & PLACEMENT SYSTEM ----------
  const itemMeshes = new Map(); // uid -> THREE.Group
  let preview = null; // { itemDef, mesh, valid, rotY, movingUid }
  let selectedUid = null;

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function screenToGround(clientX, clientY) {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const out = new THREE.Vector3();
    return raycaster.ray.intersectPlane(groundPlane, out) ? out : null;
  }

  function isPlacementValid(def, x, z, rotY, ignoreUid = null) {
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const hw = (def.size[0] * cos + def.size[1] * sin) / 2;
    const hd = (def.size[0] * sin + def.size[1] * cos) / 2;

    if (x - hw < -PARK_HALF + 0.25 || x + hw > PARK_HALF - 0.25 || z - hd < -PARK_HALF + 0.25 || z + hd > PARK_HALF - 0.25) {
      return false;
    }

    // Allow placing rides & buildings snugly beside paths without false overlap blocking
    const isSmallProp = (d) => d.type === 'bench' || d.type === 'trash' || d.id === 'lamp_post' || d.id === 'flower_bed';
    for (const it of state.items) {
      if (it.uid === ignoreUid) continue;
      const other = Cat.getItem(it.id);
      if (!other) continue;
      if (def.type === 'path' && other.type !== 'path') continue;
      if (def.type !== 'path' && other.type === 'path') continue;

      const oc = Math.abs(Math.cos(it.rotY || 0));
      const os = Math.abs(Math.sin(it.rotY || 0));
      const ohw = (other.size[0] * oc + other.size[1] * os) / 2;
      const ohd = (other.size[0] * os + other.size[1] * oc) / 2;

      let gap = 0.08;
      if (def.type === 'path' && other.type === 'path') gap = -0.15;
      else if (isSmallProp(def) || isSmallProp(other)) gap = -0.05;
      if (Math.abs(x - it.x) < (hw + ohw + gap) && Math.abs(z - it.z) < (hd + ohd + gap)) {
        return false;
      }
    }
    return true;
  }

  function startPreview(itemDef, movingItem = null) {
    if (!state.canEditCurrentPark) {
      showToast('Read-only: Ask the park owner for build permission.');
      return;
    }
    cancelPreview();
    closeInspector();
    document.getElementById('build-drawer').classList.remove('show');

    const mesh = Mod.buildModel(itemDef.model);
    const spawnX = movingItem ? movingItem.x : Math.max(-PARK_HALF + 4, Math.min(PARK_HALF - 4, playerState.x));
    const spawnZ = movingItem ? movingItem.z : Math.max(-PARK_HALF + 4, Math.min(PARK_HALF - 4, playerState.z - 6));
    mesh.position.set(spawnX, 0.08, spawnZ);
    mesh.rotation.y = movingItem ? (movingItem.rotY || 0) : 0;

    // Flat rectangular footprint pad + ring tinted green (valid) or red (blocked)
    const footGeo = new THREE.PlaneGeometry(itemDef.size[0], itemDef.size[1]);
    const footMat = new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.32, depthWrite: false });
    const footprint = new THREE.Mesh(footGeo, footMat);
    footprint.rotation.x = -Math.PI / 2;
    footprint.position.y = 0.14;
    mesh.add(footprint);

    const ringGeo = new THREE.RingGeometry(
      Math.max(itemDef.size[0], itemDef.size[1]) * 0.46,
      Math.max(itemDef.size[0], itemDef.size[1]) * 0.55,
      32
    );
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.18;
    mesh.add(ring);

    scene.add(mesh);
    preview = {
      itemDef,
      mesh,
      ring,
      footprint,
      rotY: mesh.rotation.y,
      valid: true,
      movingUid: movingItem ? movingItem.uid : null
    };

    refreshPreviewValidation();
    document.getElementById('placement-bar').classList.add('show');
    document.getElementById('build-fab').style.display = 'none';
    document.getElementById('placement-info').textContent = movingItem
      ? `Move: ${itemDef.name}`
      : `${itemDef.name} — ${itemDef.price.toLocaleString()}`;
  }

  function refreshPreviewValidation() {
    if (!preview) return;
    const x = preview.mesh.position.x;
    const z = preview.mesh.position.z;
    const valid = isPlacementValid(preview.itemDef, x, z, preview.rotY, preview.movingUid);
    const canAfford = preview.movingUid ? true : (state.money >= preview.itemDef.price);
    preview.valid = valid && canAfford;
    const previewHex = preview.valid ? 0x10b981 : 0xef4444;
    preview.ring.material.color.setHex(previewHex);
    if (preview.footprint) preview.footprint.material.color.setHex(previewHex);
    document.getElementById('btn-place').disabled = !preview.valid;
  }

  function cancelPreview() {
    if (preview) {
      scene.remove(preview.mesh);
      preview = null;
    }
    document.getElementById('placement-bar').classList.remove('show');
    document.getElementById('build-fab').style.display = 'flex';
  }

  function confirmPlacement() {
    if (!preview || !preview.valid) return;
    const { itemDef, mesh, rotY, movingUid } = preview;
    const x = Math.round(mesh.position.x * 2) / 2;
    const z = Math.round(mesh.position.z * 2) / 2;

    if (movingUid) {
      const it = state.items.find(i => i.uid === movingUid);
      if (it) {
        it.x = x;
        it.z = z;
        it.rotY = rotY;
        const m = itemMeshes.get(movingUid);
        if (m) {
          m.position.set(x, 0, z);
          m.rotation.y = rotY;
        }
        if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(state.parkHalf);
        showToast(`Moved ${itemDef.name}.`);
      }
    } else {
      if ((itemDef.unlockRating || 0) > (state.ratingScore || 10)) {
        showToast(`🔒 ${itemDef.name} unlocks at Rating ${itemDef.unlockRating}! (Current: ${state.ratingScore || 10})`);
        return;
      }
      const effectivePrice = getEffectiveItemPrice(itemDef);
      if (state.money < effectivePrice) {
        showToast(`Not enough money! Need $${effectivePrice.toLocaleString()}`);
        return;
      }
      state.money -= effectivePrice;
      const newItem = {
        uid: 'b_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        id: itemDef.id,
        x,
        z,
        rotY,
        level: 1,
        priceOverride: itemDef.ticketPrice || 0,
        status: 'open',
        isOpen: true,
        broken: false,
        wear: 0,
        rating: itemDef.quality ? Number(((itemDef.quality / 20)).toFixed(1)) : 4.2,
        ratingCount: 0,
        revenue: 0,
        totalGuests: 0
      };
      state.items.push(newItem);
      spawnItemMesh(newItem);
      syncQueueLayout(newItem);
      if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(state.parkHalf);
      showToast(`Built ${itemDef.name}! (-$${effectivePrice.toLocaleString()})`);
      if (typeof ParkAudio !== 'undefined') ParkAudio.sfx('build');
    }

    cancelPreview();
    updateHUD();
    syncParkToServer();
    saveLocal();
  }

  function spawnItemMesh(it) {
    const def = Cat.getItem(it.id);
    if (!def) return;
    const mesh = Mod.buildModel(def.model);
    mesh.position.set(it.x, 0, it.z);
    mesh.rotation.y = it.rotY || 0;
    mesh.userData.uid = it.uid;
    const lvlScale = (it.level && it.level > 1) ? (1 + (it.level - 1) * 0.08) : 1;
    const custScale = (Number.isFinite(Number(it.customScale)) && Number(it.customScale) > 0.3) ? Number(it.customScale) : 1;
    if (lvlScale * custScale !== 1) mesh.scale.setScalar(lvlScale * custScale);
    buildGroup.add(mesh);
    itemMeshes.set(it.uid, mesh);
    if (def.type === 'ride') updateRideHeightStanchion(it);
    if (it.customColor !== undefined && it.customColor !== null && typeof applyBuildingTint === 'function') {
      applyBuildingTint(it.uid, it.customColor);
    }
    if (it.customMaterial && typeof applyBuildingMaterial === 'function') {
      applyBuildingMaterial(it.uid, it.customMaterial);
    }
    if (it.id === 'park_entrance') updateWorldSigns();
  }

  function rebuildAllItems() {
    while (buildGroup.children.length > 0) buildGroup.remove(buildGroup.children[0]);
    itemMeshes.clear();
    state.items.forEach(spawnItemMesh);
  }

  // ---------- INSPECTOR (SELECT, MOVE, UPGRADE, REPAIR, PRICE, DELETE) ----------
  function getItemStatus(it) {
    if (!it) return 'closed';
    if (it.broken || it.status === 'maintenance') return 'maintenance';
    if (it.status === 'closed' || it.isOpen === false) return 'closed';
    return 'open';
  }

  function setItemStatus(it, newStatus) {
    if (!it) return;
    it.status = newStatus;
    if (newStatus === 'open') {
      it.isOpen = true;
      it.broken = false;
      it.wear = Math.min(it.wear || 0, 50);
    } else if (newStatus === 'closed') {
      it.isOpen = false;
      releaseQueueForItem(it.uid);
    } else if (newStatus === 'maintenance') {
      it.isOpen = false;
      it.broken = true;
      releaseQueueForItem(it.uid);
    }
  }

  function openInspector(uid) {
    const it = state.items.find(i => i.uid === uid);
    if (!it) return;
    const def = Cat.getItem(it.id);
    if (!def) return;
    selectedUid = uid;
    const status = getItemStatus(it);
    const qInfo = getQueueInfo(it);

    document.getElementById('ins-title').textContent = `${def.name} ${it.level > 1 ? `(Lv.${it.level})` : ''}`;
    const stats = [];
    if (def.type === 'ride') {
      const badge = status === 'maintenance' ? '🔧 UNDER MAINTENANCE' : (status === 'open' ? '🟢 OPEN' : '🔴 CLOSED');
      stats.push(`Status: ${badge}`);
      stats.push(`Queue: ${qInfo ? qInfo.queue.length : 0}/${qInfo ? qInfo.maxQueue : 0}`);
      stats.push(`Wait: ~${qInfo ? qInfo.waitTime : 0}s`);
      stats.push(`Ticket: ${it.priceOverride}`);
      stats.push(`Rating: ⭐ ${Number(it.rating || 4.0).toFixed(1)}`);
      stats.push(`Guests: ${it.totalGuests || 0}`);
      const _minH = getRideMinHeightCm(it, def);
      stats.push(`Min Height: ${_minH > 0 ? _minH + ' cm' : 'All Ages'}`);
    } else if (def.type === 'shop' || def.type === 'restaurant' || def.type === 'cafe') {
      const badge = status === 'maintenance' ? '🔧 UNDER MAINTENANCE' : (status === 'open' ? '🟢 OPEN' : '🔴 CLOSED');
      stats.push(`Status: ${badge}`);
      stats.push(`Queue: ${qInfo ? qInfo.queue.length : 0}/${qInfo ? qInfo.maxQueue : 0}`);
      stats.push(`Price: ${it.priceOverride}`);
      stats.push(`Rating: ⭐ ${Number(it.rating || 4.0).toFixed(1)}`);
      stats.push(`Revenue: ${it.revenue || 0}`);
    } else {
      stats.push(`Size: ${def.size[0]}×${def.size[1]}m`);
    }
    document.getElementById('ins-stats').innerHTML = stats.map(st => `<span>${st}</span>`).join('');

    const actions = document.getElementById('ins-actions');
    actions.innerHTML = '';

    // RIDE button visible to BOTH owners (FREE!) and visiting friends (pays owner!)
    if (def.type === 'ride') {
      if (state.canEditCurrentPark) {
        const hMinus = document.createElement('button');
        hMinus.className = 'mini-btn';
        hMinus.textContent = '📏 -5cm';
        hMinus.onclick = () => {
          it.minHeightCm = Math.max(0, getRideMinHeightCm(it, def) - 5);
          updateRideHeightStanchion(it);
          saveLocal();
          openInspector(it.uid);
        };
        const hPlus = document.createElement('button');
        hPlus.className = 'mini-btn';
        hPlus.textContent = '📏 +5cm';
        hPlus.onclick = () => {
          it.minHeightCm = Math.min(180, getRideMinHeightCm(it, def) + 5);
          updateRideHeightStanchion(it);
          saveLocal();
          openInspector(it.uid);
        };
        actions.appendChild(hMinus);
        actions.appendChild(hPlus);
      }
      const isVisitingOther = Boolean(state.visitingOwnerId && state.visitingOwnerId !== state.playerId);
      const price = Number(it.priceOverride ?? def.ticketPrice ?? 10);
      const rBtn = document.createElement('button');
      rBtn.className = 'mini-btn green';
      rBtn.textContent = isVisitingOther ? `🎢 Ride (Pay ${price})` : '🎢 Ride (FREE — Owner)';
      rBtn.onclick = () => {
        if (getItemStatus(it) !== 'open') return showToast('This ride is currently closed or under maintenance.');
        if (!isVisitingOther) {
          // Owner ALWAYS boards & rides for FREE — zero deduction!
          startPlayerRide(it, def);
          return;
        }
        // Visiting another player's park -> pay ticket price to owner via server
        if (state.money < price) {
          return showToast(`Not enough money! Ticket costs ${price}, you have ${Math.floor(state.money)}.`);
        }
        if (socket && socket.connected) {
          socket.emit('ride:pay', {
            ownerId: state.visitingOwnerId,
            rideUid: it.uid,
            fallbackPrice: price
          }, res => {
            if (!res || !res.ok) return showToast(res?.error || 'Could not pay for ride.');
            state.money = res.visitorMoney;
            updateHUD();
            saveLocal();
            showToast(`Paid ${res.paid} to owner!`);
            startPlayerRide(it, def);
          });
        } else {
          showToast('Connect online to pay and ride in a friend\'s park.');
        }
      };
      actions.appendChild(rBtn);
    }

    if (state.canEditCurrentPark) {
      const mk = (lbl, cls, fn) => {
        const b = document.createElement('button');
        b.className = `mini-btn ${cls}`;
        b.textContent = lbl;
        b.onclick = fn;
        actions.appendChild(b);
      };
      mk('Move', 'blue', () => startPreview(def, it));
      mk('Rotate 90°', '', () => {
        it.rotY = (it.rotY || 0) + Math.PI / 2;
        const m = itemMeshes.get(it.uid);
        if (m) m.rotation.y = it.rotY;
        syncQueueLayout(it);
        syncParkToServer();
      });

      if (def.type === 'ride' || def.type === 'shop' || def.type === 'restaurant' || def.type === 'cafe') {
        if (status === 'maintenance') {
          mk('Repair & Open (120)', 'green', () => {
            if (state.money < 120) return showToast('Need 120 to repair ride.');
            state.money -= 120;
            it.wear = 0;
            setItemStatus(it, 'open');
            showToast(`${def.name} repaired & OPEN!`);
            openInspector(it.uid);
            updateHUD();
            syncParkToServer();
            saveLocal();
          });
        } else {
          mk(status === 'open' ? 'Close Attraction' : 'Open Attraction', status === 'open' ? 'orange' : 'green', () => {
            const next = status === 'open' ? 'closed' : 'open';
            setItemStatus(it, next);
            showToast(`${def.name} is now ${next.toUpperCase()}.`);
            openInspector(it.uid);
            syncParkToServer();
            saveLocal();
          });
        }

        mk('Price -2', '', () => {
          it.priceOverride = Math.max(0, (it.priceOverride || 0) - 2);
          openInspector(it.uid);
          syncParkToServer();
        });
        mk('Price +2', '', () => {
          it.priceOverride = (it.priceOverride || 0) + 2;
          openInspector(it.uid);
          syncParkToServer();
        });
        const upgCost = Math.round(def.price * 0.45 * it.level);
        if (it.level < 3) {
          mk(`Upgrade (${upgCost})`, 'green', () => {
            if (state.money < upgCost) return showToast('Not enough money to upgrade.');
            state.money -= upgCost;
            it.level += 1;
            const m = itemMeshes.get(it.uid);
            if (m) m.scale.setScalar(1 + (it.level - 1) * 0.08);
            showToast(`${def.name} upgraded to Lv.${it.level}!`);
            openInspector(it.uid);
            updateHUD();
            syncParkToServer();
          });
        }
      }

      const refund = Math.round(def.price * 0.6);
      if (!it.isOwnedMainGate) mk(`Delete (+${refund})`, 'red', () => {
        releaseQueueForItem(it.uid);
        rideQueues.delete(it.uid);
        state.items = state.items.filter(x => x.uid !== it.uid);
        const m = itemMeshes.get(it.uid);
        if (m) buildGroup.remove(m);
        itemMeshes.delete(it.uid);
        state.money += refund;
        closeInspector();
        updateHUD();
        syncParkToServer();
        showToast(`Deleted ${def.name} (+${refund})`);
      });
    }

    if (typeof appendInspectorColorSwatches === 'function') appendInspectorColorSwatches(actions, it);
    document.getElementById('inspector').classList.add('show');
  }

  function closeInspector() {
    selectedUid = null;
    document.getElementById('inspector').classList.remove('show');
  }

  // ---------- TOUCH / POINTER CAMERA ORBIT, PINCH ZOOM, TAP SELECT ----------
  const activePointers = new Map();
  let lastPinchDist = null;
  let downPos = null;
  let draggingPreview = false;

  canvas.addEventListener('pointerdown', e => {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downPos = { x: e.clientX, y: e.clientY };

    if (preview) {
      const hit = screenToGround(e.clientX, e.clientY);
      if (hit) {
        draggingPreview = true;
        preview.mesh.position.set(
          Math.max(-PARK_HALF + 2, Math.min(PARK_HALF - 2, hit.x)),
          0.08,
          Math.max(-PARK_HALF + 2, Math.min(PARK_HALF - 2, hit.z))
        );
        refreshPreviewValidation();
      }
    }
    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener('pointermove', e => {
    const prev = activePointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist !== null) {
        const delta = (lastPinchDist - dist) * 0.085;
        camState.dist = Math.max(8, Math.min(82, camState.dist + delta));
      }
      lastPinchDist = dist;
      return;
    }

    if (preview && draggingPreview) {
      const hit = screenToGround(e.clientX, e.clientY);
      if (hit) {
        preview.mesh.position.set(
          Math.max(-PARK_HALF + 2, Math.min(PARK_HALF - 2, hit.x)),
          0.08,
          Math.max(-PARK_HALF + 2, Math.min(PARK_HALF - 2, hit.z))
        );
        refreshPreviewValidation();
      }
      return;
    }

    // Smooth head-look drag in first-person ride view, orbit drag otherwise
    if (playerRideSession && playerRideSession.phase === 'riding') {
      camState.fpLookYaw = Math.max(-1.45, Math.min(1.45, camState.fpLookYaw - dx * 0.006 * camState.sens));
      camState.fpLookPitch = Math.max(-0.85, Math.min(0.85, camState.fpLookPitch - dy * 0.005 * camState.sens));
      return;
    }
    camState.yaw -= dx * 0.0068 * camState.sens;
    camState.pitch = Math.max(0.22, Math.min(1.42, camState.pitch + dy * 0.0052 * camState.sens));
    if (camState.mode === 'top' && Math.abs(dy) > 4) {
      camState.mode = 'follow';
      updateCamButtons();
    }
  });

  canvas.addEventListener('pointerup', e => {
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 10 && !preview) {
      // Tap to select building
      const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      if (typeof cityBillboards !== 'undefined' && cityBillboards.length > 0) {
        const bbGroups = cityBillboards.map(b => b.group);
        const bbHits = raycaster.intersectObjects(bbGroups, true);
        if (bbHits.length > 0) {
          let bo = bbHits[0].object;
          while (bo && (!bo.userData || !bo.userData.adSlotId)) bo = bo.parent;
          if (bo && bo.userData && bo.userData.adSlotId && typeof openAdsModal === 'function') {
            openAdsModal(bo.userData.adSlotId, 'deal');
            activePointers.delete(e.pointerId);
            if (activePointers.size < 2) lastPinchDist = null;
            draggingPreview = false;
            downPos = null;
            return;
          }
        }
      }
      const hits = raycaster.intersectObjects(buildGroup.children, true);
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj && !obj.userData.uid && obj.parent !== buildGroup) obj = obj.parent;
        if (obj && obj.userData.uid) {
          openInspector(obj.userData.uid);
        }
      } else if (sharedWorldGroup.visible && sharedWorldGroup.children.length > 0) {
        // Allow tapping any ride/building/ground on a friend's park directly in the shared world!
        const swHits = raycaster.intersectObjects(sharedWorldGroup.children, true);
        if (swHits.length > 0) {
          let so = swHits[0].object;
          while (so && !so.userData.sharedOwnerId && so.parent && so.parent !== sharedWorldGroup) so = so.parent;
          if (so && so.userData && so.userData.sharedOwnerId) {
            const targetOwnerId = so.userData.sharedOwnerId;
            const targetOwnerName = so.userData.sharedOwnerName || 'Friend';
            const targetItemUid = so.userData.sharedItemUid || null;
            if (socket && socket.connected && roomInfo) {
              socket.emit('park:visit', { ownerId: targetOwnerId }, vr => {
                if (!vr || !vr.ok) return showToast(vr?.error || 'Could not enter friend park.');
                enterVisitedPark(vr.ownerId, vr.ownerName, vr.canEdit, vr.parkData);
                if (targetItemUid) {
                  setTimeout(() => { try { openInspector(targetItemUid); } catch (_e) {} }, 120);
                }
              });
            } else {
              const m = roomInfo && roomInfo.members ? roomInfo.members.find(x => x.playerId === targetOwnerId) : null;
              if (m && m.parkData) {
                enterVisitedPark(m.playerId, targetOwnerName, false, m.parkData);
                if (targetItemUid) {
                  setTimeout(() => { try { openInspector(targetItemUid); } catch (_e) {} }, 120);
                }
              }
            }
            activePointers.delete(e.pointerId);
            if (activePointers.size < 2) lastPinchDist = null;
            draggingPreview = false;
            downPos = null;
            return;
          }
        }
        closeInspector();
      } else {
        closeInspector();
      }
    }
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    draggingPreview = false;
    downPos = null;
  });

  canvas.addEventListener('wheel', e => {
    camState.dist = Math.max(8, Math.min(82, camState.dist + e.deltaY * 0.03));
  }, { passive: true });

  // ---------- SMART VISITOR AI, REAL QUEUE SYSTEM & OBSTACLE AVOIDANCE ----------
  const visitors = [];
  const rideQueues = new Map(); // uid -> { queue: [], riders: [], maxQueue, waitTime, boardingPos, exitPos, queueSlots, dispatchTimer }
  let spawnCooldown = 0.25;
  let nextVisitorId = 1;

  function toWorldOffset(it, lx, lz) {
    const c = Math.cos(it.rotY || 0);
    const sn = Math.sin(it.rotY || 0);
    return {
      x: it.x + lx * c + lz * sn,
      z: it.z - lx * sn + lz * c
    };
  }

  function syncQueueLayout(it) {
    const def = Cat.getItem(it.id);
    if (!def || (def.type !== 'ride' && def.type !== 'shop' && def.type !== 'restaurant' && def.type !== 'cafe')) return null;

    const frontZ = (def.size[1] / 2) + 1.05;
    const maxQueue = 10; // Strictly max 10 visitors waiting per queue
    const boardingPos = toWorldOffset(it, -0.7, frontZ);
    const exitPos = toWorldOffset(it, 1.5, frontZ + 0.5);
    const queueSlots = [];

    // Organized non-overlapping queue slots:
    // Shops/restaurants/cafés use a crisp straight single-file line facing the counter (1.35m spacing).
    // Rides use a neat serpentine queue (1.25m spacing).
    if (def.type === 'shop' || def.type === 'restaurant' || def.type === 'cafe') {
      for (let i = 0; i < maxQueue; i++) {
        queueSlots.push(toWorldOffset(it, -0.45, frontZ + 0.25 + i * 1.35));
      }
    } else {
      for (let i = 0; i < maxQueue; i++) {
        const row = Math.floor(i / 5);
        const col = i % 5;
        const lx = -0.7 + (row % 2 === 0 ? -col * 1.25 : -(4 - col) * 1.25);
        const lz = frontZ + 0.55 + row * 1.25;
        queueSlots.push(toWorldOffset(it, lx, lz));
      }
    }

    let q = rideQueues.get(it.uid);
    if (!q) {
      q = {
        uid: it.uid,
        queue: [],
        pending: new Set(), // reserves slots for en-route visitors so doors never clog!
        riders: [],
        maxQueue,
        waitTime: 0,
        boardingPos,
        exitPos,
        queueSlots,
        dispatchTimer: 0
      };
      rideQueues.set(it.uid, q);
    } else {
      q.maxQueue = maxQueue;
      q.boardingPos = boardingPos;
      q.exitPos = exitPos;
      q.queueSlots = queueSlots;
    }
    return q;
  }

  function getQueueInfo(it) {
    if (!it) return null;
    const def = Cat.getItem(it.id);
    if (!def || (def.type !== 'ride' && def.type !== 'shop' && def.type !== 'restaurant' && def.type !== 'cafe')) return null;
    return rideQueues.get(it.uid) || syncQueueLayout(it);
  }

  function releaseQueueForItem(uid) {
    const q = rideQueues.get(uid);
    if (!q) return;
    if (q.pending) q.pending.clear();
    while (q.queue.length > 0) {
      const v = q.queue.shift();
      v.queueIndex = -1;
      v.targetItemUid = null;
      v.state = 'wandering';
      v.happiness = Math.max(15, v.happiness - 6);
      chooseNextVisitorGoal(v);
    }
  }

  function pickReactionEmoji(happiness, nausea) {
    if (nausea > 55) return '🤢';
    if (happiness >= 90) return '😍';
    if (happiness >= 75) return '😄';
    if (happiness >= 58) return '🙂';
    if (happiness >= 42) return '😐';
    if (happiness >= 26) return '😕';
    return '😡';
  }

  function hasRequiredOpenPark() {
    const hasEntrance = state.items.some(i => i.id === 'park_entrance');
    const hasPath = state.items.some(i => {
      const d = Cat.getItem(i.id);
      return d && d.type === 'path';
    });
    const hasAttraction = state.items.some(i => {
      const d = Cat.getItem(i.id);
      return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
    });
    return hasEntrance && hasPath && hasAttraction;
  }

  const VISITOR_INTERESTS = ['thrill', 'family', 'water', 'food', 'shopping', 'relaxed'];
  function getPhysicalVisitorCount() {
    // Counts EVERY visitor physically inside the park (walking, queuing, riding, sitting, eating)
    return visitors.filter(v => v.state !== 'city_commute' && v.state !== 'returning_home').length;
  }

  function spawnVisitor() {
    const maxCap = getSafeParkCapacity();
    state.maxCapacity = maxCap;
    if (getPhysicalVisitorCount() >= maxCap) {
      if (!state.isParkFull) {
        state.isParkFull = true;
        showToast('PARK FULL – PLEASE WAIT');
        syncParkToServer();
      }
      return false;
    }
    const entrance = state.items.find(i => i.id === 'park_entrance') || { x: 0, z: PARK_HALF - 2, rotY: 0 };
    const gender = Math.random() > 0.5 ? 'male' : 'female';
    const colors = gender === 'female'
      ? ['#ec4899', '#a855f7', '#f43f5e', '#f59e0b', '#06b6d4', '#fb7185']
      : ['#2563eb', '#10b981', '#0ea5e9', '#ea580c', '#6366f1', '#14b8a6'];

    const simNow = simClock;
    const activeCommuters = visitors.filter(v => v.state === 'city_commute').length;
    if (getPhysicalVisitorCount() + activeCommuters >= maxCap) return false;

    const readyHomes = cityHouses.filter(h => (h.nextDepartAt || 0) <= simNow);
    let home = null;
    if (readyHomes.length > 0) {
      home = readyHomes[Math.floor(Math.random() * readyHomes.length)];
      home.nextDepartAt = simNow + (home.departCooldown || 12) + Math.random() * 4;
    }
    // When all city houses are on cooldown, visitors still arrive continuously from the avenue/gate!
    const gateEntry = toWorldOffset(entrance, -1.2, 2.4);
    const spawnPos = home ? { x: home.insideX, z: home.insideZ } : gateEntry;
    if (home) home.doorOpenTimer = 2.6; // swing front door open as resident walks out!
    const mesh = Mod.createHuman({
      gender,
      shirtColor: colors[Math.floor(Math.random() * colors.length)]
    });
    mesh.position.set(spawnPos.x, 0, spawnPos.z);
    const emojiSprite = Mod.createEmojiSprite('🙂');
    emojiSprite.position.set(0, 2.18, 0);
    mesh.add(emojiSprite);
    visitorGroup.add(mesh);

    const fee = state.entranceFee;
    const happyStart = fee <= 20 ? 80 : fee <= 35 ? 62 : 40;
    if (!home && !state.visitingOwnerId) {
      state.money += fee;
      state.dailyIncome.tickets += fee;
    }

    const _ageRoll = Math.random();
    const ageGroup = _ageRoll < 0.30 ? 'child' : (_ageRoll < 0.56 ? 'teen' : 'adult');
    const heightCm = ageGroup === 'child'
      ? Math.round(92 + Math.random() * 26)
      : (ageGroup === 'teen' ? Math.round(126 + Math.random() * 26) : Math.round(158 + Math.random() * 30));
    if (ageGroup === 'child') {
      const s = 0.78 + ((heightCm - 92) / 26) * 0.1;
      mesh.scale.set(s, s, s);
    }
    const isThief = Math.random() < 0.12;

    const v = {
      id: nextVisitorId++,
      gender,
      ageGroup,
      heightCm,
      isThief,
      hasPaidGate: !isThief && !home,
      unpaidIntruder: false,
      interest: VISITOR_INTERESTS[Math.floor(Math.random() * VISITOR_INTERESTS.length)],
      patience: 0.35 + Math.random() * 0.65,
      budgetTolerance: 0.82 + Math.random() * 0.5,
      mesh,
      emojiSprite,
      x: spawnPos.x,
      z: spawnPos.z,
      targetX: entrance.x,
      targetZ: entrance.z - 4,
      happiness: happyStart,
      nausea: 0,
      energy: 85 + Math.random() * 15,
      hunger: 15 + Math.random() * 35,
      state: 'wandering',
      timer: 0,
      queueIndex: -1,
      waitStart: 0,
      targetItemUid: null,
      visitedUids: new Set(),
      ridesTaken: 0,
      maxRides: 3 + Math.floor(Math.random() * 4),
      visitTime: 0,
      visitDuration: 45 + Math.random() * 70,
      homeRef: home,
      speed: 2.0 + Math.random() * 1.15
    };
    if (home) {
      // Resident leaves house front door -> walks along city sidewalk -> enters main park gate!
      v.state = 'city_commute';
      v.commuteWaypoints = [
        { x: home.doorX, z: home.doorZ },
        { x: home.sidewalkX, z: home.doorZ },
        { x: home.sidewalkX, z: CITY_SIDEWALK_Z },
        { x: 0, z: CITY_SIDEWALK_Z },
        { x: gateEntry.x, z: gateEntry.z }
      ];
      v.targetX = v.commuteWaypoints[0].x;
      v.targetZ = v.commuteWaypoints[0].z;
    } else {
      chooseNextVisitorGoal(v);
    }
    visitors.push(v);
    if (!home && getPhysicalVisitorCount() >= maxCap) {
      state.isParkFull = true;
      showToast('PARK FULL – PLEASE WAIT');
      syncParkToServer();
    }
    return true;
  }

  function removeVisitorFromQueue(v) {
    if (!v.targetItemUid) return;
    const q = rideQueues.get(v.targetItemUid);
    if (!q) return;
    if (q.pending) q.pending.delete(v.id);
    const idx = q.queue.indexOf(v);
    if (idx !== -1) {
      q.queue.splice(idx, 1);
      // Shift remaining visitors forward into their new exact slot coordinates
      q.queue.forEach((gv, i) => {
        gv.queueIndex = i;
        const slot = q.queueSlots[Math.min(i, q.queueSlots.length - 1)];
        gv.targetX = slot.x;
        gv.targetZ = slot.z;
      });
    }
    v.queueIndex = -1;
  }

  function getConfiguredVisitorLimit() {
    const saved = Number(safeGet('gv_visitor_limit'));
    if (saved === 30 || saved === 60 || saved === 90) return saved;
    return isLowEndDevice ? 32 : (isTouchLite ? 55 : 90);
  }

  function getSafeParkCapacity() {
    const areaFactor = Math.floor((PARK_HALF * PARK_HALF) / 28);
    const attractions = state.items.filter(i => {
      const d = Cat.getItem(i.id);
      return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
    }).length;
    const totalSeats = state.items.reduce((acc, i) => {
      const d = Cat.getItem(i.id);
      return acc + (d && d.capacity ? Math.max(1, Number(d.capacity) || 1) : 0);
    }, 0);
    const perfLimit = getConfiguredVisitorLimit();
    const physicalCap = Math.floor(areaFactor * 0.85) + attractions * 4 + Math.floor(totalSeats * 0.9);
    return Math.max(10, Math.min(perfLimit, physicalCap));
  }

  function calculateRideAnalytics() {
    const rows = [];
    let totalSeats = 0, totalQueue = 0, totalWait = 0, waitCount = 0;
    state.items.forEach(it => {
      const def = Cat.getItem(it.id);
      if (!def || (def.type !== 'ride' && def.type !== 'shop' && def.type !== 'restaurant' && def.type !== 'cafe')) return;
      const q = rideQueues.get(it.uid) || { queue: [], riders: [], waitTime: 0 };
      const cap = Math.max(1, Number(def.capacity) || 4);
      const dur = Math.max(4, Number(def.duration) || 6);
      const cycleSec = def.type === 'ride' ? Math.max(5.5, Math.min(10, dur * 0.65)) + 2.0 : dur;
      const throughputPerHour = Math.round((cap / cycleSec) * 3600);
      const queueLen = q.queue ? q.queue.length : 0;
      const ridersNow = q.riders ? q.riders.length : 0;
      const waitSec = Math.round((queueLen / cap) * cycleSec);
      const popularity = Math.min(100, Math.round((Number(def.excitement) || 45) * 0.85 + Math.min(35, (it.totalGuests || 0) * 1.2)));
      totalSeats += cap;
      totalQueue += queueLen;
      if (queueLen > 0) { totalWait += waitSec; waitCount++; }
      rows.push({ uid: it.uid, name: def.name, type: def.type, cap, ridersNow, queueLen, waitSec, cycleSec: Number(cycleSec.toFixed(1)), throughputPerHour, popularity });
    });
    return { rows, totalSeats, totalQueue, avgWaitSec: waitCount > 0 ? Math.round(totalWait / waitCount) : 0 };
  }

  function calculateParkDemandSummary() {
    const rideStats = calculateRideAnalytics();
    const score = Number(state.ratingScore) || 10;
    const shops = state.items.filter(i => { const t = Cat.getItem(i.id)?.type; return t === 'shop' || t === 'restaurant' || t === 'cafe'; }).length;
    const decos = state.items.filter(i => Cat.getItem(i.id)?.type === 'decoration').length;
    const satisfaction = visitors.length > 0 ? Math.round(visitors.reduce((s, v) => s + (v.happiness || 70), 0) / visitors.length) : Math.round(Math.min(95, 55 + state.cleanliness * 0.25));
    const priceFactor = Math.max(0.45, Math.min(1.25, 1.15 - Math.max(0, (state.entranceFee || 15) - 20) * 0.025));
    const popularity = Math.min(100, Math.round(score * 0.45 + rideStats.rows.length * 4 + shops * 3 + Math.min(15, decos * 1.2) + satisfaction * 0.2));
    const expectedDailyVisitors = Math.max(4, Math.round((rideStats.totalSeats * 1.8 + shops * 6 + score * 0.35 + decos * 0.8) * priceFactor * (state.cleanliness / 100 + 0.35)));
    const avgTicketSpend = (state.entranceFee || 15) + Math.min(45, rideStats.rows.length * 4 + shops * 3);
    const expectedDailyRevenue = Math.round(expectedDailyVisitors * avgTicketSpend);
    return { rideStats, popularity, satisfaction, expectedDailyVisitors, expectedDailyRevenue, perfLimit: getConfiguredVisitorLimit() };
  }

  function countVisitorsNear(x, z, radius = 6.5) {
    let n = 0;
    for (const ov of visitors) {
      if (ov.state === 'riding' || ov.state === 'leaving') continue;
      if (Math.hypot(ov.x - x, ov.z - z) < radius) n++;
    }
    return n;
  }

  function chooseNextVisitorGoal(v) {
    // Gracefully leave if park closed, tired out, or finished visit
    if (!state.isOpen || v.visitTime >= v.visitDuration || v.ridesTaken >= v.maxRides || v.energy < 14) {
      const ent = state.items.find(i => i.id === 'park_entrance') || { x: 0, z: PARK_HALF - 1, rotY: 0 };
      if (ent) {
        const ep = toWorldOffset(ent, 1.2 + (Math.random() - 0.5) * 0.3, 3.0);
        v.state = 'leaving';
        v.targetItemUid = null;
        v.targetX = ep.x;
        v.targetZ = ep.z;
        return;
      }
    }

    // Nausea -> First Aid clinic
    if (v.nausea > 50) {
      const clinic = state.items.find(i => i.id === 'first_aid' && getItemStatus(i) === 'open');
      if (clinic) {
        const d = Cat.getItem(clinic.id);
        const pos = toWorldOffset(clinic, 0, (d.size[1] / 2) + 1.1);
        v.state = 'to_facility';
        v.targetItemUid = clinic.uid;
        v.targetX = pos.x;
        v.targetZ = pos.z;
        return;
      }
    }

    // Low energy -> Bench
    if (v.energy < 42) {
      const benches = state.items.filter(i => i.id === 'bench_wood');
      if (benches.length > 0) {
        const bench = benches[Math.floor(Math.random() * benches.length)];
        const bp = toWorldOffset(bench, 0, 0.35);
        v.state = 'to_bench';
        v.targetItemUid = bench.uid;
        v.targetX = bp.x;
        v.targetZ = bp.z;
        return;
      }
    }

    // Evaluate all OPEN (not closed, not under maintenance) rides/shops/restaurants/cafés
    const openTargets = state.items.filter(i => {
      const d = Cat.getItem(i.id);
      if (!d || (d.type !== 'ride' && d.type !== 'shop' && d.type !== 'restaurant' && d.type !== 'cafe')) return false;
      return getItemStatus(i) === 'open';
    });

    const candidates = [];
    for (const it of openTargets) {
      const def = Cat.getItem(it.id);
      const q = getQueueInfo(it);
      const reservedLoad = q ? (q.queue.length + (q.pending ? q.pending.size : 0)) : 0;
      if (q && reservedLoad >= q.maxQueue) continue; // full or reserved — never crowd this door!

      let score = 45;
      if (v.interest === 'thrill' && (def.cat === 'roller_coasters' || def.cat === 'thrill_rides')) score += 32;
      if (v.interest === 'family' && (def.cat === 'family_rides' || def.cat === 'ferris_wheels')) score += 30;
      if (v.interest === 'water' && def.cat === 'water_rides') score += 32;
      if (v.interest === 'food' && (def.type === 'restaurant' || def.type === 'cafe')) score += 30;
      if (v.interest === 'shopping' && def.type === 'shop') score += 28;
      if (v.hunger > 58 && (def.type === 'restaurant' || def.type === 'cafe')) score += 34;
      if (!v.visitedUids.has(it.uid)) score += 22;
      else score -= 24;

      const fair = def.ticketPrice || 12;
      const actual = it.priceOverride ?? fair;
      if (actual > fair * v.budgetTolerance * 1.4) score -= 26;

      // Strong anti-crowding penalty across BOTH queued and en-route visitors!
      score -= reservedLoad * (14 - v.patience * 4);
      const nearbyCrowd = countVisitorsNear(it.x, it.z, 7.5);
      if (nearbyCrowd > 2) score -= (nearbyCrowd - 2) * 8.0;

      // Prefer reasonably close destinations so guests spread naturally around paths
      const dist = Math.hypot(it.x - v.x, it.z - v.z);
      score -= Math.min(25, dist * 0.55);

      const weight = Math.max(4, score);
      candidates.push({ it, q, weight });
    }

    let bestItem = null;
    if (candidates.length > 0) {
      // Weighted probabilistic choice (softmax-style) — NO single shop attracts everyone!
      const totalW = candidates.reduce((acc, c) => acc + c.weight, 0);
      let roll = Math.random() * totalW;
      for (const c of candidates) {
        roll -= c.weight;
        if (roll <= 0) { bestItem = c.it; break; }
      }
      if (!bestItem) bestItem = candidates[candidates.length - 1].it;
    }

    if (bestItem) {
      const q = getQueueInfo(bestItem);
      if (q && q.pending) q.pending.add(v.id);
      const slotIdx = q ? Math.min(q.queue.length + Math.max(0, (q.pending ? q.pending.size - 1 : 0)), q.queueSlots.length - 1) : 0;
      const entrancePos = q ? q.queueSlots[slotIdx] : { x: bestItem.x, z: bestItem.z + 3 };
      v.targetItemUid = bestItem.uid;
      v.state = 'to_queue';
      v.targetX = entrancePos.x;
      v.targetZ = entrancePos.z;
    } else {
      // No open uncrowded attraction available -> leave naturally via EXIT lane if visit is well underway
      if (v.visitTime > 20 || v.ridesTaken > 0) {
        const ent = state.items.find(i => i.id === 'park_entrance') || { x: 0, z: PARK_HALF - 1, rotY: 0 };
        const ep = toWorldOffset(ent, 1.2 + (Math.random() - 0.5) * 0.3, 3.0);
        v.state = 'leaving';
        v.targetItemUid = null;
        v.targetX = ep.x;
        v.targetZ = ep.z;
      } else {
        v.state = 'wandering';
        v.targetItemUid = null;
        const paths = state.items.filter(i => Cat.getItem(i.id)?.type === 'path');
        if (paths.length > 0) {
          const p = paths[Math.floor(Math.random() * paths.length)];
          v.targetX = p.x + (Math.random() - 0.5) * 1.4;
          v.targetZ = p.z + (Math.random() - 0.5) * 1.4;
        } else {
          v.targetX = (Math.random() - 0.5) * (PARK_HALF - 4);
          v.targetZ = (Math.random() - 0.5) * (PARK_HALF - 4);
        }
      }
    }
  }

  // Smooth obstacle avoidance around placed buildings (never walk through rides/walls)
  let _avoidFrameTick = 0;
  function applyObstacleAndCrowdAvoidance(v, mx, mz, dt) {
    let ax = mx;
    let az = mz;

    // 1. Building footprint repulsion with cheap axis-aligned rejection before hypot()
    for (const it of state.items) {
      const d = Cat.getItem(it.id);
      if (!d || d.type === 'path' || d.type === 'entrance' || d.type === 'bench' || d.type === 'trash') continue;
      if (it.uid === v.targetItemUid) continue;
      const radius = Math.max(d.size[0], d.size[1]) * 0.48 + 0.55;
      const dx = v.x - it.x;
      if (dx > radius || dx < -radius) continue;
      const dz = v.z - it.z;
      if (dz > radius || dz < -radius) continue;
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.01) {
        const push = (radius - dist) * 2.8 * dt;
        ax += (dx / dist) * push;
        az += (dz / dist) * push;
      }
    }

    // 2. Staggered crowd separation (cuts O(N^2) math in half on Galaxy Tab A8)
    _avoidFrameTick = (_avoidFrameTick + 1) & 1023;
    if (v.state !== 'queuing' && ((v.id + _avoidFrameTick) & 1) === 0) {
      for (const other of visitors) {
        if (other === v || other.state === 'riding' || other.state === 'sitting') continue;
        const dx = v.x - other.x;
        if (dx > 0.95 || dx < -0.95) continue;
        const dz = v.z - other.z;
        if (dz > 0.95 || dz < -0.95) continue;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.95 && dist > 0.01) {
          const push = (0.95 - dist) * 2.6 * dt;
          ax += (dx / dist) * push;
          az += (dz / dist) * push;
        }
      }
    }
    return { ax, az };
  }

  function countActualRidePassengers(it) {
    if (!it) return 0;
    const mesh = itemMeshes.get(it.uid);
    const anim = mesh && mesh.userData ? mesh.userData.anim : null;
    let count = 0;
    // Count real 3D human meshes physically attached inside the ride's seats
    const seatedHumans = new Set();
    if (anim && Array.isArray(anim.seats)) {
      for (const seat of anim.seats) {
        const seatObj = (seat && seat.node) ? seat.node : seat;
        if (!seatObj || !seatObj.children) continue;
        for (const child of seatObj.children) {
          if (child === playerMesh || (child.userData && child.userData.isRiderHuman)) {
            seatedHumans.add(child);
          }
        }
      }
    }
    count = seatedHumans.size;
    // Also check real seated visitor references in case a model uses non-tagged mesh
    const q = rideQueues.get(it.uid);
    if (q && q.riders) {
      for (const r of q.riders) {
        if (r && r.seatAttached && r.mesh && !seatedHumans.has(r.mesh)) {
          seatedHumans.add(r.mesh);
          count += 1;
        }
      }
    }
    // Include local player if physically seated on this ride
    if (playerRideSession && playerRideSession.phase === 'riding' && playerRideSession.rideUid === it.uid && !seatedHumans.has(playerMesh)) {
      count += 1;
    }
    // Include any remote multiplayer friend physically seated on this ride
    remoteAvatars.forEach(entry => {
      if (entry.attachedRideUid === it.uid && entry.mesh && !seatedHumans.has(entry.mesh)) {
        count += 1;
      }
    });
    return count;
  }

  function isRideOperating(it) {
    if (!it || it.broken) return false;
    const def = Cat.getItem(it.id);
    if (!def || def.type !== 'ride') return true;
    // Player or remote friend riding directly always operates the ride once seated
    if (playerRideSession && playerRideSession.phase === 'riding' && playerRideSession.rideUid === it.uid) return true;
    let friendOn = false;
    remoteAvatars.forEach(entry => { if (entry.attachedRideUid === it.uid) friendOn = true; });
    if (friendOn) return true;
    const q = rideQueues.get(it.uid);
    if (!q) return false;
    // Must be in 'running' state AND have actual seated passengers (never move while empty or boarding!)
    return q.opState === 'running' && countActualRidePassengers(it) > 0;
  }

  function updateRideQueues(dt) {
    rideQueues.forEach((q, uid) => {
      const it = state.items.find(x => x.uid === uid);
      if (!it) { rideQueues.delete(uid); return; }
      const def = Cat.getItem(it.id);
      if (!def) return;
      const status = getItemStatus(it);

      // Dynamic wait time calculation & real patience-based queue abandonment
      const cap = Math.max(1, def.capacity || 4);
      const dur = def.duration || 6;
      q.waitTime = Math.round((q.queue.length / cap) * dur);
      if (q.queue.length > 0) {
        let reindex = false;
        for (let qi = q.queue.length - 1; qi >= 0; qi--) {
          const wv = q.queue[qi];
          if (!wv || wv.state === 'leaving') { q.queue.splice(qi, 1); reindex = true; continue; }
          if (!wv.patienceSec) wv.patienceSec = 28 + Math.random() * 28;
          const waited = Math.max(0, (performance.now() - (wv.waitStart || performance.now())) / 1000);
          const popBonus = (def.excitement || 45) > 70 ? 15 : 0;
          if (waited > wv.patienceSec + popBonus && qi >= cap) {
            q.queue.splice(qi, 1);
            wv.queueIndex = -1;
            wv.targetItemUid = null;
            wv.happiness = Math.max(15, (wv.happiness || 60) - 5);
            wv.state = 'wandering';
            chooseNextVisitorGoal(wv);
            reindex = true;
          }
        }
        if (reindex && q.queueSlots && q.queueSlots.length) {
          q.queue.forEach((gv, idx) => {
            gv.queueIndex = idx;
            const slot = q.queueSlots[Math.min(idx, q.queueSlots.length - 1)];
            if (slot) { gv.targetX = slot.x; gv.targetZ = slot.z; }
          });
        }
      }

      const isRide = (def.type === 'ride');
      if (isRide && !q.opState) q.opState = 'idle_empty';

      // Update active riders (for rides, unload the batch together safely when cycle finishes)
      if (isRide) {
        if (q.opState === 'running') {
          q.runTimer = (q.runTimer || 0) - dt;
          if (q.runTimer <= 0 || countActualRidePassengers(it) === 0) {
            // Ride finished -> safely unload ALL seated passengers onto the exit platform!
            while (q.riders.length > 0) {
              const r = q.riders.pop();
              const ex = detachHumanFromRide(r.mesh, visitorGroup, it);
              r.x = ex.x + (Math.random() - 0.5) * 0.5;
              r.z = ex.z + (Math.random() - 0.5) * 0.5;
              r.mesh.position.set(r.x, 0, r.z);
              r.seatAttached = false;
              r.state = 'wandering';
              chooseNextVisitorGoal(r);
            }
            q.opState = countActualRidePassengers(it) > 0 ? 'running' : 'idle_empty';
            q.dispatchTimer = 1.0;
          }
        } else if (q.opState === 'boarding') {
          // Ride stays completely STOPPED while passengers get seated!
          q.boardingTimer = (q.boardingTimer || 0) - dt;
          if (q.boardingTimer <= 0) {
            if (countActualRidePassengers(it) > 0) {
              q.opState = 'running';
              q.runTimer = Math.max(5.5, Math.min(10, dur * 0.65));
            } else {
              q.opState = 'idle_empty';
            }
          }
          return;
        }
      } else {
        for (let i = q.riders.length - 1; i >= 0; i--) {
          const r = q.riders[i];
          r.timer -= dt;
          if (r.timer <= 0) {
            q.riders.splice(i, 1);
            const ex = detachHumanFromRide(r.mesh, visitorGroup, it);
            r.x = ex.x + (Math.random() - 0.5) * 0.5;
            r.z = ex.z + (Math.random() - 0.5) * 0.5;
            r.mesh.position.set(r.x, 0, r.z);
            r.seatAttached = false;
            r.state = 'wandering';
            chooseNextVisitorGoal(r);
          }
        }
      }

      // Only board new riders when attraction is OPEN (and for rides, only when stopped & empty/idle)
      if (status !== 'open') return;
      if (isRide && q.opState !== 'idle_empty') return;
      q.dispatchTimer -= dt;
      if (q.dispatchTimer <= 0 && q.queue.length > 0 && q.riders.length < cap) {
        const isCommercial = (def.type === 'shop' || def.type === 'restaurant' || def.type === 'cafe');
        const batch = isCommercial ? 1 : Math.min(cap - q.riders.length, q.queue.length);
        for (let b = 0; b < batch; b++) {
          const v = q.queue.shift();
          const fairPrice = def.ticketPrice || 12;
          const actualPrice = it.priceOverride ?? fairPrice;
          const priceDelta = fairPrice - actualPrice;
          const waitSec = Math.max(0, (performance.now() - (v.waitStart || performance.now())) / 1000);
          const waitPenalty = waitSec > 18 ? Math.min(20, (waitSec - 18) * 0.8) : 0;
          const beautyBonus = Math.min(14, state.items.filter(x => Cat.getItem(x.id)?.type === 'decoration').length * 1.5);
          const cleanPenalty = state.cleanliness < 70 ? -10 : 0;

          if (!state.visitingOwnerId) {
            state.money += actualPrice;
            it.revenue = (it.revenue || 0) + actualPrice;
          }
          it.totalGuests = (it.totalGuests || 0) + 1;
          v.visitedUids.add(it.uid);

          if (def.type === 'ride') {
            if (!state.visitingOwnerId) state.dailyIncome.rides += actualPrice;
            it.wear = (it.wear || 0) + 4;
            if (it.wear > 100 && Math.random() < 0.22) {
              setItemStatus(it, 'maintenance');
              showToast(`⚠️ ${def.name} is now UNDER MAINTENANCE! Repair it or hire a mechanic.`);
            }
            const joyScore = Math.max(15, Math.min(100, (def.excitement * 0.72) + (it.level - 1) * 6 + priceDelta * 2 + beautyBonus + cleanPenalty - waitPenalty));
            v.happiness = Math.round(v.happiness * 0.4 + joyScore * 0.6);
            v.nausea = Math.min(100, v.nausea + (def.nausea || 10) * 0.55);
            v.energy = Math.max(5, v.energy - 16);
            v.hunger = Math.min(100, v.hunger + 10);
            v.ridesTaken += 1;
            if (v.mesh && v.mesh.userData) v.mesh.userData.isRiderHuman = true;
            const seatInfo = attachHumanToRideSeat(v.mesh, it, q.riders.length);
            v.seatAttached = Boolean(seatInfo);
            v.timer = Math.max(5.5, Math.min(10, (def.duration || 8) * 0.65));
            v.state = 'riding';
            q.riders.push(v);
          } else {
            if (def.type === 'shop') state.dailyIncome.shops += actualPrice;
            else state.dailyIncome.food += actualPrice;
            v.energy = Math.min(100, v.energy + 28);
            v.hunger = Math.max(0, v.hunger - 45);
            v.nausea = Math.max(0, v.nausea - 12);
            const qScore = Math.max(25, Math.min(100, (def.quality || 82) + priceDelta * 2.2 - waitPenalty));
            v.happiness = Math.round(v.happiness * 0.45 + qScore * 0.55);
            v.x = q.exitPos.x;
            v.z = q.exitPos.z;
            v.state = 'wandering';
            chooseNextVisitorGoal(v);
          }

          const stars = Math.max(1, Math.min(5, v.happiness / 20));
          it.ratingCount = (it.ratingCount || 0) + 1;
          it.rating = Number((((it.rating || 4.0) * (it.ratingCount - 1) + stars) / it.ratingCount).toFixed(1));
        }
        if (isRide && q.riders.length > 0) {
          q.opState = 'boarding';
          q.boardingTimer = 1.4; // keep ride STOPPED until passengers are seated!
        }

        // Shift remaining queued visitors forward smoothly to their exact new queue positions!
        q.queue.forEach((gv, idx) => {
          gv.queueIndex = idx;
          const slot = q.queueSlots[Math.min(idx, q.queueSlots.length - 1)];
          gv.targetX = slot.x;
          gv.targetZ = slot.z;
        });
        q.dispatchTimer = def.type === 'ride' ? 2.4 : 1.3;
      }
    });
  }

  // ---------- DYNAMIC 0-100 PARK RATING & REAL VISITOR DEMAND ----------
  function computeParkRatingAndDemand() {
    const items = state.items;
    const openRides = items.filter(i => Cat.getItem(i.id)?.type === 'ride' && getItemStatus(i) === 'open');
    const brokenRides = items.filter(i => Cat.getItem(i.id)?.type === 'ride' && getItemStatus(i) === 'maintenance');
    const uniqueRideIds = new Set(openRides.map(i => i.id)).size;

    // 1. Ride quality, variety & availability (0..26 pts)
    const rideQualityAvg = openRides.length > 0
      ? openRides.reduce((sum, i) => sum + (Cat.getItem(i.id)?.excitement || 60), 0) / openRides.length
      : 0;
    const rideScore = Math.min(26, uniqueRideIds * 4.5 + (rideQualityAvg / 100) * 10 - brokenRides.length * 4);

    // 2. Real visitor happiness & satisfaction (0..22 pts) — NO free points before visitors arrive!
    const avgHappy = visitors.length > 0
      ? visitors.reduce((sum, v) => sum + v.happiness, 0) / visitors.length
      : 0;
    const happyScore = visitors.length > 0 ? (avgHappy / 100) * 22 : 0;

    // 3. Queue wait time management (0..12 pts) — earned only when open attractions exist
    const hasOpenAttractions = openRides.length > 0 || items.some(i => {
      const d = Cat.getItem(i.id);
      return d && (d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
    });
    let avgWait = 0;
    let qCount = 0;
    rideQueues.forEach(q => { avgWait += q.waitTime || 0; qCount++; });
    if (qCount > 0) avgWait /= qCount;
    const queueScore = hasOpenAttractions ? Math.max(0, 12 - Math.max(0, avgWait - 8) * 0.45) : 0;

    // 4. Ticket & attraction price fairness (0..12 pts) — earned only once priced facilities exist
    const priced = items.filter(i => {
      const d = Cat.getItem(i.id);
      return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
    });
    let priceScore = 0;
    if (priced.length > 0) {
      let pricePenalty = Math.max(0, state.entranceFee - 20) * 0.35;
      let over = 0;
      priced.forEach(i => {
        const fair = Cat.getItem(i.id)?.ticketPrice || 12;
        if ((i.priceOverride ?? fair) > fair) over += ((i.priceOverride ?? fair) - fair) * 0.4;
      });
      pricePenalty += over / priced.length;
      priceScore = Math.max(0, 12 - pricePenalty);
    }

    // 5. Cleanliness, toilets, food & shops (0..12 pts) — NO free cleanliness points on an empty lot
    const hasToilet = items.some(i => i.id === 'restroom');
    const hasFood = items.some(i => {
      const d = Cat.getItem(i.id);
      return d && (d.type === 'restaurant' || d.type === 'cafe');
    });
    const hasShop = items.some(i => Cat.getItem(i.id)?.type === 'shop');
    const hasAnyFacility = hasOpenAttractions || hasToilet || hasFood || hasShop;
    const amenityScore = hasAnyFacility
      ? Math.min(12, (state.cleanliness / 100) * 6 + (hasToilet ? 2 : 0) + (hasFood ? 2 : 0) + (hasShop ? 2 : 0))
      : 0;

    // 6. Decorations & landscaping (0..8 pts)
    const decoPts = items.reduce((sum, i) => sum + (Cat.getItem(i.id)?.beauty || 0), 0);
    const decoScore = Math.min(8, decoPts * 0.25);

    // 7. Staff performance & safety (0..8 pts)
    const hasSec = items.some(i => i.id === 'security_post') || state.employees.some(e => e.type === 'security');
    const staffScore = Math.min(8, state.employees.length * 1.4 + (hasSec ? 2.5 : 0));

    // Unlimited park rating: starts at 10 points + uncapped earned points!
    const uncappedRideScore = openRides.length * 8 + uniqueRideIds * 6 + (rideQualityAvg / 100) * 18 - brokenRides.length * 6;
    const uncappedDecoScore = decoPts * 0.5;
    const uncappedStaffScore = state.employees.length * 4 + (hasSec ? 5 : 0);
    const shopBonus = items.filter(i => { const t = Cat.getItem(i.id)?.type; return t === 'shop' || t === 'restaurant' || t === 'cafe'; }).length * 6;
    const total = Math.max(10, Math.round(
      10 + Math.max(0, uncappedRideScore) + happyScore + queueScore + priceScore + amenityScore + uncappedDecoScore + uncappedStaffScore + shopBonus
    ));
    const nextMilestone = (Math.floor(total / 50) + 1) * 50;
    state.nextMilestone = nextMilestone;

    // Unlimited demand scaling across 50-point milestones (50, 100, 150, 200, 250, 300+)
    let tier, targetCap, spawnInterval;
    if (total >= 300) {
      tier = `World Icon (${total}+)`;
      targetCap = 75 + Math.floor((total - 300) / 25) * 4;
      spawnInterval = Math.max(0.6, 0.9 - (total - 300) * 0.001);
    } else if (total >= 200) {
      tier = `Mega Resort (${total})`;
      targetCap = 56 + Math.round(((total - 200) / 100) * 19);
      spawnInterval = 1.0;
    } else if (total >= 150) {
      tier = `Major Destination (${total})`;
      targetCap = 44 + Math.round(((total - 150) / 50) * 12);
      spawnInterval = 1.25;
    } else if (total >= 100) {
      tier = `Popular Park (${total})`;
      targetCap = 30 + Math.round(((total - 100) / 50) * 14);
      spawnInterval = 1.5;
    } else if (total >= 50) {
      tier = `Growing Park (${total})`;
      targetCap = 14 + Math.round(((total - 50) / 50) * 16);
      spawnInterval = 2.2;
    } else {
      tier = `New Park (${total})`;
      targetCap = 4 + Math.round(((total - 10) / 40) * 10);
      spawnInterval = 3.5;
    }

    state.ratingScore = total;
    state.rating = Number((total / 20).toFixed(1));
    state.demandTier = tier;
    state.targetVisitorCap = targetCap;
    state.ratingBreakdown = {
      rideScore: Math.round(rideScore),
      happyScore: Math.round(happyScore),
      queueScore: Math.round(queueScore),
      priceScore: Math.round(priceScore),
      amenityScore: Math.round(amenityScore),
      decoScore: Math.round(decoScore),
      staffScore: Math.round(staffScore)
    };
    // Automatic Land Expansion & Milestone Announcements every 50 points (50, 100, 150, 200, 250, 300, ...)
    const milestoneReached = Math.floor(total / 50) * 50;
    if (!state.visitingOwnerId && milestoneReached >= 50 && milestoneReached > (state.lastMilestone || 0)) {
      state.lastMilestone = milestoneReached;
      showToast(`🏆 Rating Milestone ${milestoneReached}! New rides & demand unlocked!`);
    }
    const ratingUnlockLvl = Math.min(LAND_EXPANSIONS.length - 1, Math.floor(total / 50));
    if (!state.visitingOwnerId && ratingUnlockLvl > state.expansionLevel) {
      const newExp = LAND_EXPANSIONS[ratingUnlockLvl];
      if (newExp) {
        state.expansionLevel = newExp.level;
        state.parkHalf = newExp.half;
        reconcileParkLayoutAfterExpansion(state.parkHalf);
        saveLocal();
        syncParkToServer();
        showToast(`🎉 Rating ${total}! Land automatically expanded to ${newExp.sizeLabel}!`);
      }
    }

    return { total, tier, targetCap, spawnInterval, ratingUnlockLvl };
  }

  function updateVisitors(dt) {
    // Always recalculate real 0-100 park rating & visitor demand
    const demand = computeParkRatingAndDemand();

    const maxCap = getSafeParkCapacity();
    state.maxCapacity = maxCap;
    const currentCount = getPhysicalVisitorCount();
    if (currentCount >= maxCap) {
      if (!state.isParkFull) {
        state.isParkFull = true;
        showToast('PARK FULL – PLEASE WAIT');
        syncParkToServer();
      }
    } else if (state.isParkFull) {
      state.isParkFull = false;
      showToast(`Space available! (${currentCount}/${maxCap})`);
      syncParkToServer();
    }

    // Continuous smart visitor arrivals whenever park is OPEN and below target capacity
    const effectiveCap = Math.min(demand.targetCap, maxCap);
    if (state.isOpen && currentCount < effectiveCap) {
      if (visitorCyclePhase !== 'spawning_group') {
        visitorCyclePhase = 'spawning_group';
        state.visitorCyclePhase = visitorCyclePhase;
      }
      spawnCooldown -= dt;
      if (spawnCooldown <= 0) {
        const ok = spawnVisitor();
        if (ok) {
          if (cycleGroupRemaining > 0) cycleGroupRemaining -= 1;
          // Popular parks (100+ stars) bring visitors in faster & more steadily!
          const _adBoost = (typeof getActiveMarketingBoost === 'function') ? getActiveMarketingBoost().arrivalMult : 1;
          spawnCooldown = Math.max(0.55, Math.min(demand.spawnInterval / _adBoost, 3.0));
        } else {
          spawnCooldown = 0.6;
        }
      }
    } else if (state.isOpen && currentCount >= effectiveCap && visitorCyclePhase === 'spawning_group') {
      visitorCyclePhase = 'active_visit';
      state.visitorCyclePhase = visitorCyclePhase;
    } else if (!state.isOpen && visitorCyclePhase === 'spawning_group') {
      // Stop admitting more if owner closes gate mid-group
      cycleGroupRemaining = 0;
      visitorCyclePhase = visitors.length > 0 ? 'active_visit' : 'paused_empty';
      state.visitorCyclePhase = visitorCyclePhase;
    }

    // If rating dropped, let excess wandering visitors gradually decide to leave
    if (state.isOpen && visitors.length > Math.min(maxCap, demand.targetCap + 6)) {
      const excess = visitors.find(v => v.state === 'wandering');
      if (excess) {
        const ent = state.items.find(i => i.id === 'park_entrance');
        if (ent) {
          const ep = toWorldOffset(ent, 1.2 + (Math.random() - 0.5) * 0.3, 3.0);
          excess.state = 'leaving';
          excess.targetItemUid = null;
          excess.targetX = ep.x;
          excess.targetZ = ep.z;
        }
      }
    }

    updateRideQueues(dt);

    for (let i = visitors.length - 1; i >= 0; i--) {
      const v = visitors[i];
      v.visitTime = (v.visitTime || 0) + dt;
      v.hunger = Math.min(100, v.hunger + dt * 0.5);

      if (v.state === 'riding') {
        const isPlay = v.mesh && v.mesh.userData && v.mesh.userData.playMode === 'playing';
        Mod.animateHuman(v.mesh, isPlay ? 2.8 : 0, dt, !isPlay);
        continue;
      }

      if (v.state === 'sitting') {
        v.timer -= dt;
        Mod.animateHuman(v.mesh, 0, dt, true);
        if (v.timer <= 0) {
          v.state = 'wandering';
          chooseNextVisitorGoal(v);
        }
        continue;
      }

      const dx = v.targetX - v.x;
      const dz = v.targetZ - v.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.35) {
        const step = Math.min(dist, v.speed * dt);
        const mx = (dx / dist) * step;
        const mz = (dz / dist) * step;
        const { ax, az } = applyObstacleAndCrowdAvoidance(v, mx, mz, dt);
        if (v.state === 'city_commute' || v.state === 'leaving' || v.state === 'returning_home') {
          v.x += mx;
          v.z += mz;
        } else {
          v.x = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.x + ax));
          v.z = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.z + az));
        }
        v.mesh.position.set(v.x, 0, v.z);
        v.mesh.rotation.y = Math.atan2(mx, mz);
        const camDistSq = (v.x - camera.position.x) * (v.x - camera.position.x) + (v.z - camera.position.z) * (v.z - camera.position.z);
        if (v.emojiSprite) v.emojiSprite.visible = camDistSq < 2304; // hide distant emojis beyond 48m
        if (camDistSq < 900) {
          Mod.animateHuman(v.mesh, v.speed, dt, false);
        } else if (camDistSq < 2704) {
          v._lodTick = (v._lodTick || 0) + 1;
          if (v._lodTick % 2 === 0) Mod.animateHuman(v.mesh, v.speed, dt * 2, false);
        }
        // Stuck detector for wandering visitors so nobody freezes against a building
        if (v.state === 'wandering') {
          const moved = Math.hypot(v.x - (v._lastX ?? v.x), v.z - (v._lastZ ?? v.z));
          v._lastX = v.x;
          v._lastZ = v.z;
          v._stuckTime = moved < 0.015 ? (v._stuckTime || 0) + dt : 0;
          if (v._stuckTime > 4.0) {
            v._stuckTime = 0;
            chooseNextVisitorGoal(v);
          }
        }
      } else {
        Mod.animateHuman(v.mesh, 0, dt, false);

        if (v.state === 'city_commute') {
          if (v.commuteWaypoints && v.commuteWaypoints.length > 1) {
            v.commuteWaypoints.shift();
            v.targetX = v.commuteWaypoints[0].x;
            v.targetZ = v.commuteWaypoints[0].z;
          } else {
            // Arrived at the main park entrance gate! Enter only if park is still OPEN & not full
            const maxCapNow = getSafeParkCapacity();
            if (state.isOpen && getPhysicalVisitorCount() < maxCapNow) {
              const fee = state.entranceFee;
              if (v.isThief && !v.hasPaidGate) {
                const guard = state.employees.find(emp => emp.type === 'security' && Math.hypot((emp.x || 0) - v.x, (emp.z || 0) - v.z) < 20);
                if (guard) {
                  if (Math.random() < 0.55) {
                    const fine = 15;
                    if (!state.visitingOwnerId) {
                      state.money += (fee + fine);
                      state.dailyIncome.tickets += (fee + fine);
                    }
                    v.hasPaidGate = true;
                    v.isThief = false;
                    v.unpaidIntruder = false;
                    showToast(`🛡️ Security caught a ticket jumper! Collected $${fee + fine} (Ticket + Fine).`);
                  } else {
                    const ent = state.items.find(i => i.id === 'park_entrance') || { x: 0, z: PARK_HALF - 1, rotY: 0 };
                    const ep = toWorldOffset(ent, 1.4, 6.0);
                    v.state = 'leaving';
                    v.speed = Math.max(v.speed || 2.5, 4.1);
                    v.targetItemUid = null;
                    v.targetX = ep.x;
                    v.targetZ = ep.z;
                    const gObj = staffMeshes.get(guard.uid);
                    if (gObj) {
                      gObj.state = 'walking_to_task';
                      gObj.taskType = 'security';
                      gObj.taskTargetRef = v;
                      gObj.tx = v.x; gObj.tz = v.z;
                      gObj.workDuration = 2.0;
                    }
                    showToast('🚨 Security guard chased a thief away from the gate!');
                    continue;
                  }
                } else {
                  v.unpaidIntruder = true;
                  state.safety = Math.max(40, (state.safety || 90) - 3);
                  showToast('⚠️ A visitor snuck in without paying! Hire a Security Guard.');
                }
              } else {
                if (!state.visitingOwnerId) {
                  state.money += fee;
                  state.dailyIncome.tickets += fee;
                  if (typeof recordAdVisitorArrival === 'function') recordAdVisitorArrival(fee);
                }
                v.hasPaidGate = true;
              }
              v.state = 'wandering';
              chooseNextVisitorGoal(v);
              if (getPhysicalVisitorCount() >= maxCapNow) {
                state.isParkFull = true;
                showToast('PARK FULL – PLEASE WAIT');
                syncParkToServer();
              }
            } else if (v.homeRef) {
              // Park is closed or full: politely turn around and return home instead of waiting forever
              const h = v.homeRef;
              v.state = 'returning_home';
              v.homeWaypoints = [
                { x: 0, z: CITY_SIDEWALK_Z },
                { x: h.sidewalkX, z: CITY_SIDEWALK_Z },
                { x: h.sidewalkX, z: h.doorZ },
                { x: h.doorX, z: h.doorZ },
                { x: h.insideX, z: h.insideZ }
              ];
              v.targetX = v.homeWaypoints[0].x;
              v.targetZ = v.homeWaypoints[0].z;
            }
          }
          continue;
        }
        if (v.state === 'leaving') {
          if (v.homeRef) {
            // Walk back home through the neighborhood streets & enter their own front door!
            v.state = 'returning_home';
            const h = v.homeRef;
            v.homeWaypoints = [
              { x: 0, z: CITY_SIDEWALK_Z },
              { x: h.sidewalkX, z: CITY_SIDEWALK_Z },
              { x: h.sidewalkX, z: h.doorZ },
              { x: h.doorX, z: h.doorZ },
              { x: h.insideX, z: h.insideZ }
            ];
            v.targetX = v.homeWaypoints[0].x;
            v.targetZ = v.homeWaypoints[0].z;
            if (state.isParkFull && getPhysicalVisitorCount() - 1 < getSafeParkCapacity()) {
              state.isParkFull = false;
              syncParkToServer();
            }
          } else {
            visitorGroup.remove(v.mesh);
            visitors.splice(i, 1);
            if (state.isParkFull && getPhysicalVisitorCount() < getSafeParkCapacity()) {
              state.isParkFull = false;
              syncParkToServer();
            }
          }
          continue;
        }
        if (v.state === 'returning_home') {
          if (v.homeWaypoints && v.homeWaypoints.length > 1) {
            v.homeWaypoints.shift();
            v.targetX = v.homeWaypoints[0].x;
            v.targetZ = v.homeWaypoints[0].z;
            // Swing front door open right as resident approaches their stoop
            if (v.homeWaypoints.length === 1 && v.homeRef) {
              v.homeRef.doorOpenTimer = 2.6;
            }
          } else {
            // Resident walked back INSIDE their home and door closes behind them!
            visitorGroup.remove(v.mesh);
            visitors.splice(i, 1);
            if (state.isParkFull && getPhysicalVisitorCount() < getSafeParkCapacity()) {
              state.isParkFull = false;
              syncParkToServer();
            }
          }
          continue;
        }
        if (v.state === 'to_bench') {
          v.state = 'sitting';
          v.timer = 4.5;
          v.energy = Math.min(100, v.energy + 42);
          v.happiness = Math.min(100, v.happiness + 8);
          continue;
        }
        if (v.state === 'to_facility') {
          v.nausea = 0;
          v.happiness = Math.min(100, v.happiness + 18);
          v.state = 'wandering';
          chooseNextVisitorGoal(v);
          continue;
        }
        if (v.state === 'to_queue') {
          const it = state.items.find(x => x.uid === v.targetItemUid);
          if (!it || getItemStatus(it) !== 'open') {
            v.targetItemUid = null;
            chooseNextVisitorGoal(v);
            continue;
          }
          const q = getQueueInfo(it);
          if (q && q.pending) q.pending.delete(v.id);
          const _defH = Cat.getItem(it.id);
          const _minCm = getRideMinHeightCm(it, _defH);
          if (_defH && _defH.type === 'ride' && _minCm > 0) {
            if ((v.heightCm || 165) < _minCm) {
              if (performance.now() - lastHeightToastAt > 3500) {
                lastHeightToastAt = performance.now();
                showToast(`📏 Sorry, You Are Too Short (${v.heightCm}cm < ${_minCm}cm) — redirecting to another ride!`);
              }
              v.targetItemUid = null;
              v.visitedUids.add(it.uid);
              v.state = 'wandering';
              chooseNextVisitorGoal(v);
              continue;
            } else if (performance.now() - lastHeightToastAt > 6500) {
              lastHeightToastAt = performance.now();
              showToast(`✅ Height Approved – Enjoy Your Ride! (${v.heightCm}cm)`);
            }
          }
          if (q && q.queue.length < q.maxQueue) {
            v.state = 'queuing';
            v.queueIndex = q.queue.length;
            v.waitStart = performance.now();
            q.queue.push(v);
            const slot = q.queueSlots[Math.min(v.queueIndex, q.queueSlots.length - 1)];
            v.targetX = slot.x;
            v.targetZ = slot.z;
          } else {
            // Queue is full — choose another destination
            v.happiness = Math.max(20, v.happiness - 4);
            v.targetItemUid = null;
            chooseNextVisitorGoal(v);
          }
          continue;
        }
        if (v.state === 'queuing') {
          // Face forward toward the ride entrance while waiting in line
          const it = state.items.find(x => x.uid === v.targetItemUid);
          if (!it || getItemStatus(it) !== 'open') {
            removeVisitorFromQueue(v);
            v.targetItemUid = null;
            chooseNextVisitorGoal(v);
          } else {
            v.mesh.rotation.y = Math.atan2(it.x - v.x, it.z - v.z);
          }
          continue;
        }
        chooseNextVisitorGoal(v);
      }

      const _nextEmoji = pickReactionEmoji(v.happiness, v.nausea);
      if (v._lastEmoji !== _nextEmoji) {
        v._lastEmoji = _nextEmoji;
        Mod.updateEmojiSprite(v.emojiSprite, _nextEmoji);
      }
    }

    // Rating already computed dynamically by computeParkRatingAndDemand() above
  }

  // ---------- EMPLOYEES (Task-Based AI: Corner Chair Rest -> Get Up -> Walk -> Work -> Return -> Sit in Corner) ----------
  const staffMeshes = new Map();
  const staffChairGroup = new THREE.Group();
  scene.add(staffChairGroup);

  function createStaffCornerChair(x, z, rotY) {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = rotY;
    // Compact corner resting mat (keeps shop floor & walkways completely clear)
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.04, 1.5),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92 })
    );
    mat.position.y = 0.02;
    grp.add(mat);
    // Staff chair seat + backrest + 4 sturdy legs
    const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
    const cushion = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.75 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.62), cushion);
    seat.position.set(0, 0.48, 0);
    seat.castShadow = true;
    grp.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.56, 0.08), wood);
    back.position.set(0, 0.78, -0.27);
    back.castShadow = true;
    grp.add(back);
    [[-0.26, -0.24], [0.26, -0.24], [-0.26, 0.24], [0.26, 0.24]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.07), wood);
      leg.position.set(lx, 0.23, lz);
      grp.add(leg);
    });
    staffChairGroup.add(grp);
    return grp;
  }

  const STAFF_CORNER_VERSION = 2;
  const facilityCornerCounts = new Map();

  function computeFacilityBackCorner(fac, slotIdx = 0) {
    const def = Cat.getItem(fac.id) || {};
    const size = def.size || [4, 4];
    const halfW = (size[0] || 4) * 0.5;
    const halfD = (size[1] || 4) * 0.5;
    // Permanent designated STAFF-ONLY corner strictly along the BACK-LEFT WALL (-Z behind building):
    // Chairs sit side-by-side (1.05m apart) facing outward (-Z), completely clearing the center, entrance, counter & queues!
    const localX = (-halfW + 0.55) + (slotIdx * 1.05);
    const localZ = -(halfD + 0.95);
    const pos = toWorldOffset(fac, localX, localZ);
    return { x: pos.x, z: pos.z, rotY: (fac.rotY || 0) + Math.PI };
  }

  function assignEmployeeHome(emp, idx = 0) {
    const getSlot = (fac) => {
      const c = facilityCornerCounts.get(fac.uid) || 0;
      facilityCornerCounts.set(fac.uid, c + 1);
      return c;
    };
    const shops = state.items.filter(i => {
      const t = Cat.getItem(i.id)?.type;
      return t === 'shop' || t === 'restaurant' || t === 'cafe';
    });
    const secPosts = state.items.filter(i => i.id === 'security_post');
    const bins = state.items.filter(i => i.id === 'trash_bin');
    const rides = state.items.filter(i => Cat.getItem(i.id)?.type === 'ride');
    const entrance = state.items.find(i => i.id === 'park_entrance');

    let hx = (idx % 2 === 0 ? -1 : 1) * (PARK_HALF - 2.6);
    let hz = PARK_HALF - 3.6 - Math.floor(idx / 2) * 2.0;
    let hRotY = idx % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;

    if (emp.type === 'security') {
      if (secPosts.length > 0) {
        const c = computeFacilityBackCorner(secPosts[idx % secPosts.length], getSlot(secPosts[idx % secPosts.length]));
        hx = c.x; hz = c.z; hRotY = c.rotY;
      } else if (entrance) {
        // Side corner inside the park gate wall, completely clear of the central walking lane
        const side = (idx % 2 === 0) ? -1 : 1;
        const pos = toWorldOffset(entrance, side * 5.2, -2.4);
        hx = pos.x; hz = pos.z; hRotY = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      }
    } else if (emp.type === 'mechanic' && rides.length > 0) {
      const c = computeFacilityBackCorner(rides[idx % rides.length], getSlot(rides[idx % rides.length]));
      hx = c.x; hz = c.z; hRotY = c.rotY;
    } else if (emp.type === 'cleaner' && shops.length > 0) {
      const c = computeFacilityBackCorner(shops[idx % shops.length], getSlot(shops[idx % shops.length]));
      hx = c.x; hz = c.z; hRotY = c.rotY;
    } else if (emp.type === 'cleaner' && bins.length > 0) {
      const b = bins[idx % bins.length];
      hx = b.x + (idx % 2 === 0 ? -1.4 : 1.4);
      hz = b.z - 1.4;
      hRotY = 0;
    } else if (shops.length > 0) {
      const c = computeFacilityBackCorner(shops[idx % shops.length], getSlot(shops[idx % shops.length]));
      hx = c.x; hz = c.z; hRotY = c.rotY;
    } else if (rides.length > 0) {
      const c = computeFacilityBackCorner(rides[idx % rides.length], getSlot(rides[idx % rides.length]));
      hx = c.x; hz = c.z; hRotY = c.rotY;
    }

    // Clamp cleanly inside park boundaries
    hx = Math.max(-PARK_HALF + 2.0, Math.min(PARK_HALF - 2.0, hx));
    hz = Math.max(-PARK_HALF + 2.0, Math.min(PARK_HALF - 2.0, hz));

    emp.homeX = hx;
    emp.homeZ = hz;
    emp.homeRotY = hRotY;
    emp.homeHasChair = true; // Every employee gets a dedicated back-wall corner chair!
    emp.cornerVersion = STAFF_CORNER_VERSION;
  }

  function spawnStaffMesh(emp, idx = 0) {
    // Force-migrate ANY old/stale saved employee position straight to the permanent back-wall staff corner!
    if (emp.cornerVersion !== STAFF_CORNER_VERSION || typeof emp.homeX !== 'number' || typeof emp.homeZ !== 'number') {
      assignEmployeeHome(emp, idx);
    }
    emp.homeHasChair = true;
    emp.x = emp.homeX;
    emp.z = emp.homeZ;
    createStaffCornerChair(emp.homeX, emp.homeZ, emp.homeRotY || 0);
    const et = Cat.EMPLOYEE_TYPES.find(t => t.id === emp.type);
    const mesh = Mod.createHuman({
      gender: 'male',
      shirtColor: et ? et.color : '#475569',
      hatColor: et ? et.color : '#334155'
    });
    mesh.position.set(emp.homeX, 0, emp.homeZ);
    mesh.rotation.y = emp.homeRotY || 0;
    Mod.animateHuman(mesh, 0, 0.016, true); // Immediately seated in corner chair from frame 1!
    const tag = Mod.createNameTag(et ? et.label : emp.type, 'rgba(15,23,42,0.82)');
    tag.position.set(0, 2.25, 0);
    mesh.add(tag);
    staffGroup.add(mesh);
    staffMeshes.set(emp.uid, {
      mesh,
      state: 'resting', // 'resting' | 'getting_up' | 'walking_to_task' | 'working' | 'returning' | 'sitting_down'
      stateTimer: 0,
      tx: emp.homeX,
      tz: emp.homeZ,
      taskKey: null,
      taskType: null,
      taskTargetRef: null,
      workAnimPhase: 0
    });
  }

  function rebuildStaff() {
    while (staffGroup.children.length > 0) staffGroup.remove(staffGroup.children[0]);
    while (staffChairGroup.children.length > 0) staffChairGroup.remove(staffChairGroup.children[0]);
    staffMeshes.clear();
    facilityCornerCounts.clear();
    let migrated = false;
    state.employees.forEach((emp, idx) => {
      if (emp.cornerVersion !== STAFF_CORNER_VERSION) migrated = true;
      spawnStaffMesh(emp, idx);
    });
    if (migrated) saveLocal();
  }

  function animateEmployeeWork(mesh, dt, obj) {
    obj.workAnimPhase = (obj.workAnimPhase || 0) + dt * 9.0;
    const p = obj.workAnimPhase;
    const rig = mesh.userData && mesh.userData.rig ? mesh.userData.rig : null;
    if (rig) {
      rig.body.position.y = 0;
      rig.body.rotation.x = 0.12 + Math.sin(p * 0.5) * 0.04;
      rig.leftLeg.rotation.x = 0;
      rig.rightLeg.rotation.x = 0;
      if (rig.leftKnee) rig.leftKnee.rotation.x = 0;
      if (rig.rightKnee) rig.rightKnee.rotation.x = 0;
      if (rig.rightArm) rig.rightArm.rotation.x = -1.2 + Math.sin(p) * 0.65;
      if (rig.leftArm) rig.leftArm.rotation.x = -0.7 + Math.cos(p) * 0.4;
    } else {
      Mod.animateHuman(mesh, 1.2, dt, false);
    }
  }

  function findUrgentTaskForEmployee(emp, claimedTasks) {
    if (emp.type === 'mechanic') {
      // Priority 1: Broken / under-maintenance rides
      const broken = state.items.find(i => (i.broken || getItemStatus(i) === 'maintenance') && !claimedTasks.has(`repair:${i.uid}`));
      if (broken) return { key: `repair:${broken.uid}`, type: 'repair', x: broken.x, z: broken.z + 2.4, ref: broken, duration: 3.4 };
      // Priority 2: Preventive maintenance on worn rides
      const worn = state.items.find(i => Cat.getItem(i.id)?.type === 'ride' && (i.wear || 0) >= 60 && !claimedTasks.has(`maint:${i.uid}`));
      if (worn) return { key: `maint:${worn.uid}`, type: 'maintenance', x: worn.x, z: worn.z + 2.4, ref: worn, duration: 2.6 };
      return null;
    }
    if (emp.type === 'cleaner') {
      if (state.cleanliness < 92 && !claimedTasks.has('clean:park')) {
        const bins = state.items.filter(i => i.id === 'trash_bin');
        const target = bins.length > 0 ? bins[0] : (state.items.find(i => Cat.getItem(i.id)?.type === 'restaurant' || Cat.getItem(i.id)?.type === 'cafe') || { x: emp.homeX, z: emp.homeZ });
        return { key: 'clean:park', type: 'clean', x: target.x + 1.0, z: target.z + 1.0, ref: target, duration: 3.0 };
      }
      return null;
    }
    if (emp.type === 'security') {
      const upset = visitors.find(v => v.state !== 'riding' && v.state !== 'returning_home' && v.happiness < 45 && !claimedTasks.has(`sec:${v.id}`));
      if (upset) return { key: `sec:${upset.id}`, type: 'security', x: upset.x + 1.0, z: upset.z + 1.0, ref: upset, duration: 2.4 };
      return null;
    }
    if (emp.type === 'entertainer') {
      const guest = visitors.find(v => v.state === 'wandering' && v.happiness < 85 && !claimedTasks.has(`cheer:${v.id}`));
      if (guest) return { key: `cheer:${guest.id}`, type: 'entertain', x: guest.x + 1.2, z: guest.z + 1.2, ref: guest, duration: 2.8 };
      return null;
    }
    // Ride operators & general staff stand alert beside active rides when boarded
    const activeRide = state.items.find(i => {
      if (Cat.getItem(i.id)?.type !== 'ride') return false;
      const q = rideQueues.get(i.uid);
      return q && (q.opState === 'boarding' || q.opState === 'running') && !claimedTasks.has(`op:${i.uid}`);
    });
    if (activeRide) {
      return { key: `op:${activeRide.uid}`, type: 'operate', x: activeRide.x + 2.8, z: activeRide.z + 2.2, ref: activeRide, duration: 3.5 };
    }
    return null;
  }

  function updateStaff(dt) {
    // Track tasks already claimed by busy employees so two workers never duplicate the same task
    const claimedTasks = new Set();
    for (const emp of state.employees) {
      const obj = staffMeshes.get(emp.uid);
      if (obj && obj.taskKey && (obj.state === 'getting_up' || obj.state === 'walking_to_task' || obj.state === 'working')) {
        claimedTasks.add(obj.taskKey);
      }
    }

    for (let idx = 0; idx < state.employees.length; idx++) {
      const emp = state.employees[idx];
      const obj = staffMeshes.get(emp.uid);
      if (!obj) continue;
      if (typeof emp.homeX !== 'number' || typeof emp.homeZ !== 'number') {
        assignEmployeeHome(emp, idx);
      }

      if (obj.state === 'resting') {
        // Stay calmly seated or standing at fixed workplace (NO aimless wandering!)
        const task = findUrgentTaskForEmployee(emp, claimedTasks);
        if (task) {
          claimedTasks.add(task.key);
          obj.taskKey = task.key;
          obj.taskType = task.type;
          obj.taskTargetRef = task.ref;
          obj.tx = task.x;
          obj.tz = task.z;
          obj.workDuration = task.duration;
          obj.state = emp.homeHasChair ? 'getting_up' : 'walking_to_task';
          obj.stateTimer = emp.homeHasChair ? 0.55 : 0;
        } else {
          obj.mesh.position.set(emp.homeX, 0, emp.homeZ);
          obj.mesh.rotation.y = emp.homeRotY || 0;
          Mod.animateHuman(obj.mesh, 0, dt, Boolean(emp.homeHasChair));
        }
      } else if (obj.state === 'getting_up') {
        obj.stateTimer -= dt;
        Mod.animateHuman(obj.mesh, 0, dt, false);
        if (obj.stateTimer <= 0) obj.state = 'walking_to_task';
      } else if (obj.state === 'walking_to_task') {
        // Keep following moving visitors for security/entertainer tasks
        if ((obj.taskType === 'security' || obj.taskType === 'entertain') && obj.taskTargetRef) {
          obj.tx = obj.taskTargetRef.x + 1.0;
          obj.tz = obj.taskTargetRef.z + 1.0;
        }
        const dx = obj.tx - emp.x;
        const dz = obj.tz - emp.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.75) {
          const s = Math.min(dist, 2.8 * dt);
          emp.x += (dx / dist) * s;
          emp.z += (dz / dist) * s;
          obj.mesh.position.set(emp.x, 0, emp.z);
          obj.mesh.rotation.y = Math.atan2(dx, dz);
          Mod.animateHuman(obj.mesh, 2.8, dt, false);
        } else {
          obj.state = 'working';
          obj.stateTimer = obj.workDuration || 2.8;
        }
      } else if (obj.state === 'working') {
        obj.stateTimer -= dt;
        animateEmployeeWork(obj.mesh, dt, obj);
        if (obj.stateTimer <= 0) {
          // Perform actual task completion effect
          if (obj.taskType === 'repair' && obj.taskTargetRef) {
            obj.taskTargetRef.wear = 0;
            setItemStatus(obj.taskTargetRef, 'open');
            showToast(`🔧 Mechanic repaired ${Cat.getItem(obj.taskTargetRef.id)?.name || 'a ride'}!`);
          } else if (obj.taskType === 'maintenance' && obj.taskTargetRef) {
            obj.taskTargetRef.wear = 0;
          } else if (obj.taskType === 'clean') {
            state.cleanliness = Math.min(100, state.cleanliness + 24);
          } else if (obj.taskType === 'security' && obj.taskTargetRef) {
            obj.taskTargetRef.happiness = Math.min(100, obj.taskTargetRef.happiness + 30);
          } else if (obj.taskType === 'entertain' && obj.taskTargetRef) {
            obj.taskTargetRef.happiness = Math.min(100, obj.taskTargetRef.happiness + 22);
          }
          // Release task & walk back to original resting position
          obj.taskKey = null;
          obj.taskType = null;
          obj.taskTargetRef = null;
          obj.tx = emp.homeX;
          obj.tz = emp.homeZ;
          obj.state = 'returning';
        }
      } else if (obj.state === 'returning') {
        const dx = emp.homeX - emp.x;
        const dz = emp.homeZ - emp.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.45) {
          const s = Math.min(dist, 2.4 * dt);
          emp.x += (dx / dist) * s;
          emp.z += (dz / dist) * s;
          obj.mesh.position.set(emp.x, 0, emp.z);
          obj.mesh.rotation.y = Math.atan2(dx, dz);
          Mod.animateHuman(obj.mesh, 2.4, dt, false);
        } else {
          emp.x = emp.homeX;
          emp.z = emp.homeZ;
          obj.mesh.position.set(emp.x, 0, emp.z);
          if (emp.homeHasChair) {
            obj.state = 'sitting_down';
            obj.stateTimer = 0.55;
          } else {
            obj.state = 'resting';
          }
        }
      } else if (obj.state === 'sitting_down') {
        obj.stateTimer -= dt;
        Mod.animateHuman(obj.mesh, 0, dt, true);
        if (obj.stateTimer <= 0) obj.state = 'resting';
      }
    }
  }

  function callEmployeeTo(uidOrRole, targetX, targetZ) {
    const emp = state.employees.find(e => e.uid === uidOrRole) || state.employees.find(e => e.type === uidOrRole);
    if (!emp) {
      showToast('No matching employee hired yet.');
      return false;
    }
    const obj = staffMeshes.get(emp.uid);
    if (!obj) return false;
    const tx = (typeof targetX === 'number') ? targetX : (playerState.x + 1.4);
    const tz = (typeof targetZ === 'number') ? targetZ : (playerState.z + 1.4);
    obj.taskKey = `call:${emp.uid}`;
    obj.taskType = 'called';
    obj.taskTargetRef = { x: tx, z: tz };
    obj.tx = tx;
    obj.tz = tz;
    obj.workDuration = 2.6;
    obj.state = emp.homeHasChair ? 'getting_up' : 'walking_to_task';
    obj.stateTimer = emp.homeHasChair ? 0.55 : 0;
    const et = Cat.EMPLOYEE_TYPES.find(t => t.id === emp.type);
    showToast(`📞 Calling ${et ? et.label : emp.type} from their corner chair!`);
    return true;
  }
  if (typeof window !== 'undefined') window.callEmployee = callEmployeeTo;

  function reconcileParkLayoutAfterExpansion(newHalf) {
    rebuildPlotGeometry(newHalf);
    if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(newHalf);

    // 1. Move main park_entrance gate cleanly to the new south perimeter fence opening
    const entrance = state.items.find(i => i.id === 'park_entrance');
    if (entrance) {
      entrance.x = 0;
      entrance.z = PARK_HALF - 2.4;
      entrance.rotY = 0;
      const eMesh = itemMeshes.get(entrance.uid);
      if (eMesh) {
        eMesh.position.set(entrance.x, 0, entrance.z);
        eMesh.rotation.y = entrance.rotY;
      }
    }

    // 2. Refresh all ride/shop/restaurant/cafe queue & exit coordinates relative to their buildings
    rideQueues.forEach((q, uid) => {
      const it = state.items.find(x => x.uid === uid);
      if (!it) { rideQueues.delete(uid); return; }
      const def = Cat.getItem(it.id);
      if (!def) return;
      const size = def.size || [4, 4];
      const halfD = (size[1] || 4) * 0.5;
      q.entryPos = toWorldOffset(it, -0.8, halfD + 1.1);
      q.exitPos = toWorldOffset(it, 1.2, halfD + 1.2);
      if (Array.isArray(q.queue)) {
        q.queue.forEach((v, idx) => {
          const isComm = (def.type === 'shop' || def.type === 'restaurant' || def.type === 'cafe');
          const slot = isComm
            ? toWorldOffset(it, -0.8, halfD + 1.3 + idx * 1.35)
            : toWorldOffset(it, -0.8 + (idx % 3 - 1) * 1.15, halfD + 1.3 + Math.floor(idx / 3) * 1.25);
          v.targetX = slot.x;
          v.targetZ = slot.z;
          if (v.state === 'queuing') {
            v.x = slot.x;
            v.z = slot.z;
            if (v.mesh) v.mesh.position.set(v.x, 0, v.z);
          }
        });
      }
    });

    // 3. Recalculate ALL employee & bodyguard resting corners + rebuild 3D corner chairs
    const prevStates = new Map();
    staffMeshes.forEach((obj, uid) => {
      prevStates.set(uid, { state: obj.state, tx: obj.tx, tz: obj.tz });
    });
    while (staffChairGroup.children.length > 0) staffChairGroup.remove(staffChairGroup.children[0]);
    facilityCornerCounts.clear();
    state.employees.forEach((emp, idx) => {
      assignEmployeeHome(emp, idx);
      createStaffCornerChair(emp.homeX, emp.homeZ, emp.homeRotY || 0);
      const obj = staffMeshes.get(emp.uid);
      if (!obj) {
        spawnStaffMesh(emp, idx);
        return;
      }
      const prev = prevStates.get(emp.uid);
      if (!prev || prev.state === 'resting' || prev.state === 'sitting_down') {
        emp.x = emp.homeX;
        emp.z = emp.homeZ;
        obj.tx = emp.homeX;
        obj.tz = emp.homeZ;
        obj.mesh.position.set(emp.homeX, 0, emp.homeZ);
        obj.mesh.rotation.y = emp.homeRotY || 0;
        Mod.animateHuman(obj.mesh, 0, 0.016, true);
      } else if (prev.state === 'returning') {
        obj.tx = emp.homeX;
        obj.tz = emp.homeZ;
      }
    });

    // 4. Recalculate ALL visitor navigation targets (commute gate entry, exit lane, expanded bounds)
    const gateEntry = entrance ? toWorldOffset(entrance, -1.2, 2.4) : { x: -1.2, z: PARK_HALF };
    const gateExit = entrance ? toWorldOffset(entrance, 1.2, 3.0) : { x: 1.2, z: PARK_HALF + 0.6 };
    for (const v of visitors) {
      if (v.state === 'city_commute') {
        if (v.commuteWaypoints && v.commuteWaypoints.length > 0) {
          v.commuteWaypoints[v.commuteWaypoints.length - 1] = { x: gateEntry.x, z: gateEntry.z };
          if (v.commuteWaypoints.length === 1) {
            v.targetX = gateEntry.x;
            v.targetZ = gateEntry.z;
          }
        }
      } else if (v.state === 'leaving') {
        v.targetX = gateExit.x;
        v.targetZ = gateExit.z;
      } else if (v.state !== 'returning_home' && v.state !== 'riding') {
        v.x = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.x));
        v.z = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.z));
        v.targetX = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.targetX));
        v.targetZ = Math.max(-PARK_HALF + 1, Math.min(PARK_HALF - 1, v.targetZ));
        if (v.mesh) v.mesh.position.set(v.x, 0, v.z);
      }
    }

    // 5. Keep player safely clear of the newly positioned south fence
    if (Math.abs(playerState.z - PARK_HALF) < 1.2 && Math.abs(playerState.x) >= 4.9) {
      playerState.z = PARK_HALF - 2.0;
    }
  }

  // ---------- DAY / NIGHT CYCLE & ECONOMY TICK ----------
  let dayTick = 0;
  function updateDayAndEconomy(dt, isPaused) {
    if (!isPaused) {
      if (state.timeMode === 'auto') {
        state.dayTime = (state.dayTime + dt / 180) % 1;
      } else if (state.timeMode === 'day') {
        state.dayTime = 0.45;
      } else {
        state.dayTime = 0.92;
      }
    }

    const sunAngle = state.dayTime * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const isNight = elev < 0.08;

    sunLight.position.set(Math.cos(sunAngle) * 70, Math.max(12, elev * 85), 35);
    sunLight.intensity = isNight ? 0.28 : (0.55 + Math.max(0, elev) * 0.65);
    hemiLight.intensity = isNight ? 0.26 : 0.78;
    const _daySkyHex = (typeof MAP_THEMES !== 'undefined' && MAP_THEMES[state.mapTheme]) ? MAP_THEMES[state.mapTheme].sky : 0x87ceeb;
    scene.background.setHex(isNight ? 0x0b1530 : (elev < 0.25 ? 0xfb923c : _daySkyHex));
    scene.fog.color.copy(scene.background);

    // Animate swinging house front doors smoothly as residents enter & exit
    cityHouses.forEach(h => {
      if (h.doorOpenTimer > 0) h.doorOpenTimer = Math.max(0, h.doorOpenTimer - dt);
      if (h.doorPivot) {
        const targetRot = h.doorOpenTimer > 0 ? Math.PI * 0.48 : 0;
        h.doorPivot.rotation.y += (targetRot - h.doorPivot.rotation.y) * Math.min(1, dt * 7);
      }
    });

    // Animate placed buildings:
    // - Main park gate panels always animate when OPEN/CLOSED changes
    // - Every ride operates ONLY when actual passengers are seated & running (empty/boarding = STOPPED!)
    itemMeshes.forEach((mesh, uid) => {
      const it = state.items.find(x => x.uid === uid);
      const isGate = it && it.id === 'park_entrance';
      const def = it ? Cat.getItem(it.id) : null;
      const isRideItem = Boolean(def && def.type === 'ride');
      let effDt = (isPaused && !isGate) ? 0 : dt;
      if (isRideItem && !isRideOperating(it)) {
        effDt = 0;
      }
      if (!isGate && it) {
        const bdx = it.x - camera.position.x;
        const bdz = it.z - camera.position.z;
        if (bdx * bdx + bdz * bdz > 12100) return; // skip animation beyond 110m
      }
      Mod.animateBuilding(mesh, effDt, isNight, it ? it.broken : false, state.isParkFull, state.isOpen);
    });

    if (typeof updateWeatherAndFireworks === 'function') updateWeatherAndFireworks(dt);

    // Pause economic billing & upkeep when simulation is paused OR when visiting a friend's park
    if (isPaused || state.visitingOwnerId) return;
    dayTick += dt;
    if (dayTick >= BILLING_INTERVAL_SEC) {
      dayTick = 0;
      state.day += 1;
      const upkeep = state.items.reduce((sum, i) => {
        const d = Cat.getItem(i.id);
        const baseUpkeep = d?.upkeep || 0;
        const wearSurcharge = (d && d.type === 'ride' && (i.wear || 0) > 40) ? Math.round(baseUpkeep * 0.25) : 0;
        return sum + baseUpkeep + wearSurcharge;
      }, 0);
      const salaries = state.employees.reduce((sum, e) => sum + (Cat.EMPLOYEE_TYPES.find(t => t.id === e.type)?.salary || 40), 0);
      const electricity = state.items.reduce((sum, i) => {
        const d = Cat.getItem(i.id);
        if (!d || i.isOpen === false) return sum;
        if (d.type === 'ride') return sum + Math.max(12, Math.round((d.price || d.cost || 1000) * 0.008));
        if (d.type === 'restaurant' || d.type === 'cafe' || d.type === 'shop') return sum + 8;
        if (d.cat === 'lights' || d.type === 'fountain') return sum + 4;
        return sum;
      }, 0);
      const activeFacilities = state.items.filter(i => {
        const d = Cat.getItem(i.id);
        return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe' || d.type === 'facility');
      }).length;
      const binCount = state.items.filter(i => i.id === 'trash_bin').length;
      const cleanerCount = state.employees.filter(e => e.type === 'cleaner').length;
      const cleaning = Math.max(0, Math.round(visitors.length * 1.5 + activeFacilities * 3 - binCount * 4 - cleanerCount * 10));
      let loanDue = 0;
      if ((state.loanBalance || 0) > 0) {
        loanDue = Math.min(state.loanBalance, state.loanPayment || 450);
        state.loanBalance -= loanDue;
        if (state.loanBalance <= 0) { state.loanBalance = 0; state.loanPayment = 0; showToast('Bank loan fully repaid!'); }
      }
      if ((state.marketingBonus || 0) > 0) state.marketingBonus = Math.max(0, state.marketingBonus - 1);
      if (Array.isArray(state.marketingCampaigns) && state.marketingCampaigns.length > 0) {
        let expiredNames = [];
        state.marketingCampaigns.forEach(c => { c.remainingDays = Math.max(0, (c.remainingDays || 0) - 1); });
        state.marketingCampaigns = state.marketingCampaigns.filter(c => {
          if (c.remainingDays <= 0) { expiredNames.push(c.label); return false; }
          return true;
        });
        if (expiredNames.length) showToast(`📣 Ad contract expired: ${expiredNames.join(', ')}`);
        if (typeof updateCityBillboards === 'function') updateCityBillboards();
      }
      if (state.adSlotContracts && typeof state.adSlotContracts === 'object') {
        let sponsorTotal = 0;
        let expiredSlots = [];
        Object.keys(state.adSlotContracts).forEach(slotId => {
          const c = state.adSlotContracts[slotId];
          if (!c || c.status !== 'active') return;
          if (c.role === 'sponsor' && (c.dailyPayout || 0) > 0) {
            state.money += c.dailyPayout;
            sponsorTotal += c.dailyPayout;
            c.paidSoFar = (c.paidSoFar || 0) + c.dailyPayout;
          }
          c.remainingDays = Math.max(0, (c.remainingDays || 0) - 1);
          if (c.remainingDays <= 0) {
            expiredSlots.push(c.companyName);
            delete state.adSlotContracts[slotId];
          }
        });
        if (sponsorTotal > 0) {
          if (!Array.isArray(state.adTransactions)) state.adTransactions = [];
          state.adTransactions.push({ ts: Date.now(), day: state.day, type: 'income', label: 'Daily Sponsor Payouts', amount: sponsorTotal });
          showToast(`💼 Sponsors paid +$${sponsorTotal.toLocaleString()} today!`);
        }
        if (expiredSlots.length) showToast(`📣 Ad contract ended: ${expiredSlots.join(', ')}`);
        const playerHeld = Object.values(state.adSlotContracts).filter(c => c && c.status === 'active' && c.holderId !== 'ai_rival');
        if (playerHeld.length > 0 && Math.random() < 0.35 && Array.isArray(state.aiCompetitors) && state.aiCompetitors.length > 0) {
          const target = playerHeld[Math.floor(Math.random() * playerHeld.length)];
          const rival = state.aiCompetitors[Math.floor(Math.random() * state.aiCompetitors.length)];
          const rivalBid = Math.max(target.finalPrice + 250, Math.round(target.finalPrice * 1.15));
          state.adSlotContracts[target.slotId] = {
            ...target,
            holderId: 'ai_rival',
            holderName: rival.name,
            finalPrice: rivalBid,
            remainingDays: Math.max(target.remainingDays, 3),
            status: 'active'
          };
          showToast(`🏆 ${rival.name} outbid you on ${target.slotName} for $${rivalBid.toLocaleString()}! Raise your bid to reclaim it.`);
        }
        if (typeof updateCityBillboards === 'function') updateCityBillboards();
      }
      state.dailyExpenses = { upkeep, salaries, electricity, cleaning, loan: loanDue };
      state.money -= (upkeep + salaries + electricity + cleaning + loanDue);
      state.cleanliness = Math.max(30, state.cleanliness - Math.max(0, visitors.length * 0.25 - state.items.filter(i => i.id === 'trash_bin').length * 2));
      saveLocal();
      updateHUD();
    }
  }

  // ---------- REMOTE MULTIPLAYER (Socket.IO) ----------
  let socket = null;
  let roomInfo = null;
  const remoteAvatars = new Map(); // playerId -> { mesh, targetPos, visitingParkOwnerId }
  let moveSyncAccum = 0;

  function initMultiplayer() {
    const statusEl = document.getElementById('mp-conn-status');
    if (typeof io !== 'function') {
      statusEl.textContent = 'Offline (Static host — deploy server.js on Render for online play)';
      return;
    }
    try {
      socket = io({ transports: ['websocket', 'polling'], timeout: 8000, reconnectionAttempts: 12 });
      socket.on('connect', () => {
        statusEl.textContent = 'Connected to server ✓';
        const savedCode = safeGet('gv_room_code');
        if (savedCode && !roomInfo) {
          socket.emit('room:join', { code: savedCode, playerId: state.playerId, name: state.playerName, shirtColor: state.shirtColor, parkData: getParkSnapshot() }, res => {
            if (res && res.ok) {
              roomInfo = res.room;
              rebuildSharedWorld();
              syncRemoteAvatarsFromRoom(res.room);
              sendMoveNow();
              renderRoomUI();
              showToast(`Reconnected to your friends' world (${res.room.code}).`);
            } else {
              safeSet('gv_room_code', '');
              showToast('Your saved room code is no longer available. Create a new room or enter a friend code.');
            }
          });
        } else if (roomInfo) {
          syncRemoteAvatarsFromRoom(roomInfo);
          sendMoveNow();
        }
      });
      socket.on('connect_error', () => {
        statusEl.textContent = 'Connection error — retrying...';
      });
      socket.on('disconnect', () => {
        statusEl.textContent = 'Disconnected — retrying...';
      });
      socket.on('ad:outbid', ({ slotId, contract, prevHolder }) => {
        if (!slotId || !contract) return;
        if (!state.adSlotContracts || typeof state.adSlotContracts !== 'object') state.adSlotContracts = {};
        state.adSlotContracts[slotId] = contract;
        if (typeof updateCityBillboards === 'function') updateCityBillboards();
        if (prevHolder && prevHolder.holderId === state.playerId && contract.holderId !== state.playerId) {
          showToast(`🏆 ${contract.holderName} outbid you on ${slotId} for $${contract.finalPrice.toLocaleString()}!`);
        }
        const m = document.getElementById('modal-ads');
        if (m && m.classList.contains('show') && typeof renderAdsModal === 'function') renderAdsModal();
      });
      socket.on('room:updated', ({ room }) => {
        roomInfo = room;
        rebuildSharedWorld();
        syncRemoteAvatarsFromRoom(room);
        renderRoomUI();
      });
      socket.on('room:playerJoined', ({ player, room }) => {
        roomInfo = room;
        rebuildSharedWorld();
        if (player && player.playerId && player.playerId !== state.playerId) {
          updateRemoteAvatar({
            playerId: player.playerId,
            name: player.name,
            shirtColor: player.shirtColor,
            visitingParkOwnerId: player.visitingParkOwnerId,
            plotX: player.plotX,
            plotZ: player.plotZ,
            worldPosition: Boolean(player.worldPosition),
            driving: Boolean(player.driving),
            pos: player.pos || { x: Number(player.plotX) || 0, y: 0, z: (Number(player.plotZ) || 0) + 18, rotY: 0, speed: 0, driving: false }
          });
        }
        renderRoomUI();
        showToast(`${player.name} joined the room!`);
      });
      socket.on('room:playerLeft', ({ playerId, room }) => {
        roomInfo = room;
        rebuildSharedWorld();
        removeRemoteAvatar(playerId);
        renderRoomUI();
      });
      socket.on('leaderboard:updated', lb => {
        if (lb && Array.isArray(lb.entries) && lb.rankings) {
          handleLeaderboardUpdate(lb);
        }
      });
      socket.on('player:moved', data => updateRemoteAvatar(data));
      socket.on('visitors:updated', data => {
        if (data && data.ownerId && Array.isArray(data.visitors)) {
          updateSharedWorldVisitors(data.ownerId, data.plotX, data.plotZ, data.visitors);
          if (roomInfo && Array.isArray(roomInfo.members)) {
            const m = roomInfo.members.find(x => x.playerId === data.ownerId);
            if (m) {
              m.visitors = data.visitors;
              if (m.parkData && Number.isFinite(Number(data.totalCount))) m.parkData.visitorCount = Number(data.totalCount);
            }
          }
        }
      });
      socket.on('player:parkChanged', data => updateRemoteAvatar(data));
      socket.on('park:updated', ({ ownerId, parkData }) => {
        const currentOwner = state.visitingOwnerId || state.playerId;
        if (ownerId === currentOwner && ownerId !== state.playerId && parkData) {
          const lvl = Math.max(0, Math.min(LAND_EXPANSIONS.length - 1, Number(parkData.expansionLevel) || 0));
          const nextHalf = LAND_EXPANSIONS[lvl].half;
          const resized = nextHalf !== state.parkHalf;
          state.expansionLevel = lvl;
          state.parkHalf = nextHalf;
          state.parkName = parkData.parkName || state.parkName;
          state.isOpen = Boolean(parkData.isOpen);
          state.items = Array.isArray(parkData.items) ? JSON.parse(JSON.stringify(parkData.items)) : [];
          state.employees = Array.isArray(parkData.employees) ? JSON.parse(JSON.stringify(parkData.employees)) : [];
          state.adSlotContracts = (parkData.adSlotContracts && typeof parkData.adSlotContracts === 'object')
            ? JSON.parse(JSON.stringify(parkData.adSlotContracts))
            : {};
          if (resized) rebuildPlotGeometry(state.parkHalf);
          rebuildAllItems();
          if (typeof rebuildStaff === 'function') rebuildStaff();
          if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(state.parkHalf);
          if (typeof updateCityBillboards === 'function') updateCityBillboards();
        }
      });
      socket.on('park:permissionUpdated', ({ ownerId, canEdit }) => {
        if ((state.visitingOwnerId || state.playerId) === ownerId) {
          state.canEditCurrentPark = canEdit;
          showToast(canEdit ? 'Host granted you BUILD permission!' : 'Host removed build permission.');
        }
      });
      socket.on('park:error', ({ error }) => showToast(error));
      socket.on('economy:updated', ({ money, reason, rideUid, revenue, totalGuests }) => {
        if (Number.isFinite(Number(money))) state.money = Number(money);
        if (rideUid) {
          const it = state.items.find(x => x.uid === rideUid);
          if (it) {
            if (revenue !== undefined) it.revenue = revenue;
            if (totalGuests !== undefined) it.totalGuests = totalGuests;
          }
        }
        updateHUD();
        saveLocal();
        if (reason) showToast(reason);
      });
      socket.on('friend:invited', ({ fromName, roomCode }) => {
        showToast(`📨 ${fromName} invited you to room ${roomCode}!`);
        document.getElementById('mp-room-input').value = roomCode;
      });
      socket.on('room:chat', ({ name, message }) => {
        const log = document.getElementById('chat-log');
        const line = document.createElement('div');
        line.innerHTML = `<strong>${escapeHtml(name)}:</strong> ${escapeHtml(message)}`;
        log.appendChild(line);
        log.scrollTop = log.scrollHeight;
      });
    } catch (e) {
      statusEl.textContent = 'Offline mode';
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function sendMoveNow() {
    if (!socket || !socket.connected || !roomInfo) return;
    socket.emit('player:move', {
      x: playerState.x,
      y: Number(playerState.y) || 0,
      z: playerState.z,
      rotY: playerState.rotY,
      speed: playerState.speed,
      ridingId: playerState.ridingId,
      driving: Boolean(state.driving)
    });
  }

  function syncRemoteAvatarsFromRoom(room) {
    if (!room || !Array.isArray(room.members)) return;
    remoteGroup.visible = true;
    const onlineIds = new Set();
    room.members.forEach(m => {
      if (!m || !m.online || !m.playerId) return;
      onlineIds.add(m.playerId);
      if (m.playerId === state.playerId) return;
      updateRemoteAvatar({
        playerId: m.playerId,
        name: m.name,
        shirtColor: m.shirtColor,
        visitingParkOwnerId: m.visitingParkOwnerId,
        plotX: m.plotX,
        plotZ: m.plotZ,
        worldPosition: Boolean(m.worldPosition ?? true),
        driving: Boolean(m.driving ?? (m.pos && m.pos.driving)),
        pos: m.pos || { x: Number(m.plotX) || 0, y: 0, z: (Number(m.plotZ) || 0) + 22, rotY: Math.PI, speed: 0, ridingId: null, driving: false }
      });
    });
    remoteAvatars.forEach((_, pid) => {
      if (!onlineIds.has(pid)) removeRemoteAvatar(pid);
    });
  }

  function removeRemoteAvatar(pid) {
    const r = remoteAvatars.get(pid);
    if (r) {
      remoteGroup.remove(r.mesh);
      if (r.car) remoteGroup.remove(r.car);
      remoteAvatars.delete(pid);
    }
  }

  function updateRemoteAvatar(data) {
    if (!data || !data.playerId || data.playerId === state.playerId) return;
    const viewOffset = getActiveViewPlotOffset();
    const myViewOwner = state.visitingOwnerId || state.playerId;
    const remoteOwner = data.visitingParkOwnerId || data.playerId;
    const samePark = !state.visitingOwnerId || remoteOwner === myViewOwner;
    let entry = remoteAvatars.get(data.playerId);
    const isNew = !entry;
    if (isNew) {
      const mesh = Mod.createHuman({ shirtColor: data.shirtColor || '#ec4899' });
      mesh.visible = true;
      mesh.frustumCulled = false;
      const car = createDriveCar(data.carColor || '#d97706');
      car.visible = false;
      remoteGroup.add(car);
      const tag = Mod.createNameTag('★ ' + (data.name || 'Friend'), 'rgba(192,38,211,0.92)');
      tag.position.set(0, 2.55, 0);
      mesh.add(tag);
      // Tall translucent sky beacon & glowing floor ring so friend is visible across the entire map!
      const beaconGeo = new THREE.CylinderGeometry(0.14, 0.36, 18, 8, 1, true);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, 9.2, 0);
      mesh.add(beacon);
      const ringGeo = new THREE.RingGeometry(0.75, 1.15, 24);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const floorRing = new THREE.Mesh(ringGeo, ringMat);
      floorRing.rotation.x = -Math.PI / 2;
      floorRing.position.y = 0.08;
      mesh.add(floorRing);
      remoteGroup.add(mesh);
      entry = {
        mesh,
        car,
        tag,
        name: data.name || 'Friend',
        pos: data.pos || { x: 0, y: 0, z: 20, rotY: 0, speed: 0, driving: false },
        offset: { x: 0, z: 0 },
        driving: false
      };
      remoteAvatars.set(data.playerId, entry);
    }
    const member = roomInfo && roomInfo.members ? roomInfo.members.find(m => m.playerId === data.playerId) : null;
    if (data.worldPosition) {
      entry.offset = { x: -viewOffset.x, z: -viewOffset.z };
      entry.worldPosition = true;
    } else {
      entry.offset = {
        x: (Number(data.plotX ?? (member && member.plotX)) || 0) - viewOffset.x,
        z: (Number(data.plotZ ?? (member && member.plotZ)) || 0) - viewOffset.z
      };
    }
    if (data.pos && typeof data.pos === 'object') {
      entry.pos = {
        x: Number.isFinite(Number(data.pos.x)) ? Number(data.pos.x) : entry.pos.x,
        y: Number.isFinite(Number(data.pos.y)) ? Number(data.pos.y) : 0,
        z: Number.isFinite(Number(data.pos.z)) ? Number(data.pos.z) : entry.pos.z,
        rotY: Number.isFinite(Number(data.pos.rotY)) ? Number(data.pos.rotY) : 0,
        speed: Number.isFinite(Number(data.pos.speed)) ? Number(data.pos.speed) : 0,
        ridingId: data.pos.ridingId || null,
        driving: Boolean(data.driving ?? data.pos.driving)
      };
    }
    entry.driving = Boolean(data.driving ?? (data.pos && data.pos.driving));
    entry.mesh.visible = samePark && !entry.driving;
    if (entry.car) entry.car.visible = samePark && entry.driving;

    // Immediately snap on first spawn so friend NEVER starts stuck at (0, 0, 0)!
    if (isNew) {
      const tx = (entry.offset ? entry.offset.x : 0) + entry.pos.x;
      const tz = (entry.offset ? entry.offset.z : 0) + entry.pos.z;
      entry.mesh.position.set(tx, Number(entry.pos.y) || 0, tz);
      entry.mesh.rotation.y = entry.pos.rotY || 0;
      if (entry.car) {
        entry.car.position.set(tx, 0, tz);
        entry.car.rotation.y = entry.pos.rotY || 0;
      }
    }
  }

  function getParkSnapshot() {
    return {
      parkName: state.parkName,
      cityName: state.cityName,
      money: state.money,
      isOpen: state.isOpen,
      parkStatus: state.isOpen ? 'open' : 'closed',
      entranceFee: state.entranceFee,
      day: state.day,
      dayTick: Math.round(dayTick),
      rating: state.rating,
      ratingScore: state.ratingScore || 10,
      lastMilestone: state.lastMilestone || 0,
      expansionLevel: state.expansionLevel,
      parkHalf: state.parkHalf,
      visitorCount: getPhysicalVisitorCount(),
      totalVisitors: Math.max(0, state.items.reduce((s, i) => s + (Number(i.totalGuests) || 0), 0)),
      dailyIncomeTotal: Math.max(0, Math.round((Number(state.dailyIncome?.tickets) || 0) + (Number(state.dailyIncome?.rides) || 0) + (Number(state.dailyIncome?.shops) || 0))),
      maxCapacity: getSafeParkCapacity(),
      isParkFull: state.isParkFull,
      items: state.items,
      employees: state.employees,
      mapTheme: state.mapTheme || 'sunny',
      selectedVehicle: state.selectedVehicle || 'cruiser',
      vehicleColor: state.vehicleColor || '#0f766e',
      unlockedVehicles: Array.isArray(state.unlockedVehicles) ? state.unlockedVehicles : ['cruiser'],
      persuadedCount: Number(state.persuadedCount) || 0,
      achievements: Array.isArray(state.achievements) ? state.achievements : [],
      aiCompetitors: state.aiCompetitors || null,
      lastWeeklyRewardDay: Number(state.lastWeeklyRewardDay) || 0,
      seasonEvent: state.seasonEvent || 'regular',
      weather: state.weather || 'clear',
      loanBalance: Math.max(0, Math.round(Number(state.loanBalance) || 0)),
      loanPayment: Math.max(0, Math.round(Number(state.loanPayment) || 0)),
      marketingBonus: Math.max(0, Math.round(Number(state.marketingBonus) || 0)),
      marketingCampaigns: Array.isArray(state.marketingCampaigns) ? state.marketingCampaigns.slice(0, 20) : [],
      adSlotContracts: (state.adSlotContracts && typeof state.adSlotContracts === 'object') ? state.adSlotContracts : {},
      adTransactions: Array.isArray(state.adTransactions) ? state.adTransactions.slice(-60) : [],
      updatedAt: Date.now()
    };
  }

  function syncParkToServer() {
    if (!socket || !socket.connected || !roomInfo) return;
    const ownerId = state.visitingOwnerId || state.playerId;
    socket.emit('park:sync', { ownerId, parkData: getParkSnapshot() });
  }

  function renderRoomUI() {
    const lobby = document.getElementById('mp-lobby-controls');
    const panel = document.getElementById('mp-room-panel');
    if (!roomInfo) {
      lobby.style.display = 'grid';
      panel.style.display = 'none';
      return;
    }
    lobby.style.display = 'none';
    panel.style.display = 'block';
    document.getElementById('mp-room-code').textContent = roomInfo.code;

    const list = document.getElementById('mp-members-list');
    list.innerHTML = '';
    const myMember = roomInfo.members.find(x => x.playerId === state.playerId);
    const myAllowed = new Set((myMember && Array.isArray(myMember.canEditMap)) ? myMember.canEditMap : []);
    roomInfo.members.forEach(m => {
      const row = document.createElement('div');
      row.className = 'staff-row';
      const isMe = m.playerId === state.playerId;
      const itemCount = (m.parkData && Array.isArray(m.parkData.items)) ? m.parkData.items.length : 0;
      const sizeLbl = (m.parkData && Number(m.parkData.parkHalf)) ? `${Number(m.parkData.parkHalf) * 2}m` : '';
      const meta = [m.parkName || '', sizeLbl, itemCount ? `${itemCount} items` : 'Empty', m.online ? '🟢 Online' : '⚫ Saved'].filter(Boolean).join(' · ');
      row.innerHTML = `<div><strong>${escapeHtml(m.name)}</strong> ${isMe ? '(You)' : ''}<div style="font-size:12px;color:#94a3b8;">${escapeHtml(meta)}</div></div>`;
      if (!isMe) {
        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '6px';
        btns.style.flexWrap = 'wrap';
        const visitBtn = document.createElement('button');
        visitBtn.className = 'mini-btn blue';
        visitBtn.textContent = (state.visitingOwnerId === m.playerId) ? 'VIEWING' : 'VISIT PARK';
        visitBtn.onclick = () => {
          if (!socket || !socket.connected) return showToast('Connect to multiplayer server first.');
          socket.emit('park:visit', { ownerId: m.playerId }, vr => {
            if (!vr || !vr.ok) return showToast(vr?.error || 'Could not load friend park.');
            enterVisitedPark(vr.ownerId, vr.ownerName, vr.canEdit, vr.parkData);
          });
        };
        btns.appendChild(visitBtn);
        const allowBuild = myAllowed.has(m.playerId);
        const permBtn = document.createElement('button');
        permBtn.className = allowBuild ? 'mini-btn orange' : 'mini-btn';
        permBtn.textContent = allowBuild ? 'Revoke Build' : 'Allow Build';
        permBtn.onclick = () => {
          if (!socket || !socket.connected) return;
          socket.emit('park:setPermission', { targetPlayerId: m.playerId, allow: !allowBuild });
          showToast(!allowBuild ? `Granted build permission to ${m.name}.` : `Revoked build permission for ${m.name}.`);
        };
        btns.appendChild(permBtn);
        row.appendChild(btns);
      }
      list.appendChild(row);
    });
    // Live Competition Leaderboard
    const lb = document.getElementById('mp-leaderboard');
    if (lb) {
      const scored = roomInfo.members.map(m => {
        const d = (m.playerId === state.playerId && !state.visitingOwnerId) ? getParkSnapshot() : (m.parkData || {});
        const vis = Number(d.visitorCount) || 0;
        const money = Math.round(Number(d.money) || 0);
        const itemsArr = Array.isArray(d.items) ? d.items : [];
        const ridesCount = itemsArr.filter(i => { const def = Cat.getItem(i.id); return def && def.type === 'ride'; }).length;
        const rideGuests = itemsArr.reduce((s, i) => s + (Number(i.totalGuests) || 0), 0);
        const ratingScore = Number(d.ratingScore) || 0;
        const rating = Number(d.rating) || 0;
        const adContracts = (d.adSlotContracts && typeof d.adSlotContracts === 'object') ? Object.values(d.adSlotContracts) : [];
        const adRev = adContracts.reduce((s, c) => s + ((c && c.role === 'sponsor' && (c.status === 'active' || c.status === 'paid')) ? (Number(c.finalPrice) || 0) : 0), 0);
        const score = vis * 40 + rideGuests * 10 + ratingScore * 8 + ridesCount * 60 + Math.round(adRev * 0.25) + Math.round(money * 0.02);
        return { name: m.name, parkName: d.parkName || m.parkName || 'Park', isMe: m.playerId === state.playerId, vis, money, ridesCount, rideGuests, rating, adRev, score };
      }).sort((a, b) => b.score - a.score);
      lb.innerHTML = scored.map((s, idx) => {
        const medal = idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : `#${idx + 1}`));
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;margin-bottom:4px;border-radius:8px;background:${s.isMe ? 'rgba(34,197,94,0.16)' : 'rgba(30,41,59,0.7)'};border:1px solid ${s.isMe ? 'rgba(34,197,94,0.5)' : 'rgba(148,163,184,0.2)'};">
          <div><strong>${medal} ${escapeHtml(s.name)}</strong> <span style="color:#94a3b8;">(${escapeHtml(s.parkName)})</span><div style="font-size:11px;color:#cbd5e1;">👥 ${s.vis} · 🎢 ${s.ridesCount} (${s.rideGuests} riders) · ⭐ ${s.rating.toFixed(1)} · 📢 ${s.adRev.toLocaleString()}</div></div>
          <div style="text-align:right;font-weight:800;color:#fde047;">${s.money.toLocaleString()}</div>
        </div>`;
      }).join('');
    }
  }

  let homeBackup = null;
  function deepClone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (_e) { return v; }
  }
  function clearLiveParkEntities() {
    while (visitorGroup.children.length > 0) visitorGroup.remove(visitorGroup.children[0]);
    visitors.length = 0;
    if (typeof rideQueues !== 'undefined' && rideQueues.clear) rideQueues.clear();
  }
  function enterVisitedPark(ownerId, ownerName, canEdit, parkData) {
    if (!ownerId || ownerId === state.playerId) {
      if (state.visitingOwnerId) returnHomePark();
      return;
    }
    if (!parkData || typeof parkData !== 'object') {
      showToast(`Could not load ${ownerName || 'friend'}'s saved park data.`);
      return;
    }
    if (!homeBackup) homeBackup = deepClone(getParkSnapshot());
    if (typeof cancelPreview === 'function') cancelPreview();
    if (typeof closeInspector === 'function') closeInspector();
    if (playerRideSession) {
      if (typeof endPlayerRide === 'function') endPlayerRide();
      playerRideSession = null;
    }

    state.visitingOwnerId = ownerId;
    state.canEditCurrentPark = Boolean(canEdit);
    state.driving = false;

    const lvl = Math.max(0, Math.min(LAND_EXPANSIONS.length - 1, Number(parkData.expansionLevel) || 0));
    state.expansionLevel = lvl;
    state.parkHalf = LAND_EXPANSIONS[lvl].half;
    state.parkName = parkData.parkName || `${ownerName || 'Friend'}'s Park`;
    state.cityName = parkData.cityName || state.cityName;
    state.isOpen = Boolean(parkData.isOpen);
    state.entranceFee = Number.isFinite(Number(parkData.entranceFee)) ? Number(parkData.entranceFee) : 15;
    state.rating = Number.isFinite(Number(parkData.rating)) ? Number(parkData.rating) : 0;
    state.ratingScore = Number.isFinite(Number(parkData.ratingScore)) ? Number(parkData.ratingScore) : 0;
    state.items = Array.isArray(parkData.items) ? deepClone(parkData.items) : [];
    state.employees = Array.isArray(parkData.employees) ? deepClone(parkData.employees) : [];
    state.adSlotContracts = (parkData.adSlotContracts && typeof parkData.adSlotContracts === 'object')
      ? deepClone(parkData.adSlotContracts)
      : {};

    sharedWorldGroup.visible = false;
    clearLiveParkEntities();
    rebuildPlotGeometry(state.parkHalf);
    rebuildAllItems();
    if (typeof rebuildStaff === 'function') rebuildStaff();
    if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(state.parkHalf);
    if (typeof updateCityBillboards === 'function') updateCityBillboards();
    if (typeof updateWorldSigns === 'function') updateWorldSigns();

    // Unpause live simulation so friend's visitors, queues, rides, shops & staff all operate normally!
    simPaused = false;
    state.simPaused = false;
    visitorCyclePhase = (state.isOpen && state.items.length > 0) ? 'active_visit' : 'paused_empty';
    // Populate friend's live visitors inside their park if they have rides/shops/buildings
    if (state.items.length > 0 && typeof spawnVisitor === 'function') {
      const hasAttractions = state.items.some(i => {
        const d = Cat.getItem(i.id);
        return d && (d.type === 'ride' || d.type === 'shop' || d.type === 'restaurant' || d.type === 'cafe');
      });
      if (state.isOpen || hasAttractions) {
        const targetVis = isLowEndDevice ? Math.max(5, Math.min(10, Number(parkData.visitorCount) || 7)) : Math.max(8, Math.min(20, Number(parkData.visitorCount) || 10));
        for (let i = 0; i < targetVis; i++) {
          try { spawnVisitor(); } catch (_e) {}
        }
      }
    }

    const spawnZ = Math.max(8, state.parkHalf - 5);
    playerState.x = 0;
    playerState.y = 0;
    playerState.z = spawnZ;
    playerState.vy = 0;
    playerState.grounded = true;
    playerState.ridingId = null;
    playerMesh.position.set(0, 0, spawnZ);

    if (roomInfo) syncRemoteAvatarsFromRoom(roomInfo);
    sendMoveNow();

    // Face straight into the friend's park so it fills the screen immediately
    playerState.rotY = Math.PI;
    camState.yaw = 0;
    const bannerText = `Visiting ${ownerName || 'Friend'}'s Park — ${state.parkName} (${state.items.length} items) ${state.canEditCurrentPark ? '[Can Build]' : '[View Only]'}`;
    const vt = document.getElementById('visiting-text');
    if (vt) vt.textContent = bannerText;
    const vb = document.getElementById('visiting-banner');
    if (vb) vb.classList.add('show');
    const mm = document.getElementById('modal-multi');
    if (mm) mm.classList.remove('show');
    if (typeof renderRoomUI === 'function') renderRoomUI();
    showToast(`Entered ${ownerName || 'Friend'}'s park (${state.items.length} buildings & rides)!`);
  }

  function returnHomePark() {
    if (typeof cancelPreview === 'function') cancelPreview();
    if (typeof closeInspector === 'function') closeInspector();
    if (playerRideSession) {
      if (typeof endPlayerRide === 'function') endPlayerRide();
      playerRideSession = null;
    }
    state.visitingOwnerId = null;
    state.canEditCurrentPark = true;
    state.driving = false;
    clearLiveParkEntities();
    if (homeBackup) {
      state.parkName = homeBackup.parkName || state.parkName;
      state.cityName = homeBackup.cityName || state.cityName;
      state.money = Number.isFinite(Number(homeBackup.money)) ? Number(homeBackup.money) : state.money;
      state.isOpen = Boolean(homeBackup.isOpen);
      state.entranceFee = Number.isFinite(Number(homeBackup.entranceFee)) ? Number(homeBackup.entranceFee) : 15;
      state.day = Number.isFinite(Number(homeBackup.day)) ? Number(homeBackup.day) : state.day;
      state.rating = Number.isFinite(Number(homeBackup.rating)) ? Number(homeBackup.rating) : 0;
      state.ratingScore = Number.isFinite(Number(homeBackup.ratingScore)) ? Number(homeBackup.ratingScore) : 0;
      state.expansionLevel = Math.max(0, Math.min(LAND_EXPANSIONS.length - 1, Number(homeBackup.expansionLevel) || 0));
      state.parkHalf = LAND_EXPANSIONS[state.expansionLevel].half;
      state.items = Array.isArray(homeBackup.items) ? deepClone(homeBackup.items) : [];
      state.employees = Array.isArray(homeBackup.employees) ? deepClone(homeBackup.employees) : [];
      state.adSlotContracts = (homeBackup.adSlotContracts && typeof homeBackup.adSlotContracts === 'object')
        ? deepClone(homeBackup.adSlotContracts)
        : {};
      state.marketingBonus = Number(homeBackup.marketingBonus) || 0;
      state.marketingCampaigns = Array.isArray(homeBackup.marketingCampaigns) ? deepClone(homeBackup.marketingCampaigns) : [];
      homeBackup = null;
    }
    sharedWorldGroup.visible = true;
    rebuildPlotGeometry(state.parkHalf);
    rebuildAllItems();
    if (typeof rebuildStaff === 'function') rebuildStaff();
    if (typeof repositionAdBillboardsForLand === 'function') repositionAdBillboardsForLand(state.parkHalf);
    if (typeof updateCityBillboards === 'function') updateCityBillboards();
    if (typeof updateWorldSigns === 'function') updateWorldSigns();
    rebuildSharedWorld();

    const spawnZ = Math.max(8, state.parkHalf - 5);
    playerState.x = 0;
    playerState.y = 0;
    playerState.z = spawnZ;
    playerState.vy = 0;
    playerState.grounded = true;
    playerState.ridingId = null;
    playerMesh.position.set(0, 0, spawnZ);

    const vb = document.getElementById('visiting-banner');
    if (vb) vb.classList.remove('show');
    if (socket && socket.connected && roomInfo) {
      socket.emit('park:visit', { ownerId: state.playerId });
    }
    if (roomInfo) syncRemoteAvatarsFromRoom(roomInfo);
    sendMoveNow();
    if (typeof updateHUD === 'function') updateHUD();
    if (typeof renderRoomUI === 'function') renderRoomUI();
    showToast('Returned to your park!');
  }

  function teleportToFriend(targetPlayerId) {
    let target = null;
    if (targetPlayerId && remoteAvatars.has(targetPlayerId)) {
      target = remoteAvatars.get(targetPlayerId);
    } else if (state.visitingOwnerId && remoteAvatars.has(state.visitingOwnerId)) {
      target = remoteAvatars.get(state.visitingOwnerId);
    } else {
      remoteAvatars.forEach(entry => {
        if (!target && entry.mesh && entry.mesh.visible) target = entry;
      });
    }
    if (!target) {
      showToast('Friend is not inside this park yet — tap VISIT PARK first.');
      return false;
    }
    const tx = (target.offset ? target.offset.x : 0) + (Number(target.pos && target.pos.x) || 0);
    const tz = (target.offset ? target.offset.z : 0) + (Number(target.pos && target.pos.z) || 0);
    const half = Math.max(20, Number(state.parkHalf) || PARK_HALF || 20);
    playerState.x = Math.max(-half + 2, Math.min(half - 2, tx + 2.5));
    playerState.z = Math.max(-half + 2, Math.min(half - 2, tz + 2.5));
    playerState.y = 0;
    playerState.vy = 0;
    playerState.grounded = true;
    playerMesh.position.set(playerState.x, 0, playerState.z);
    sendMoveNow();
    showToast(`Teleported next to ${target.name || 'your friend'}!`);
    return true;
  }

  let mpMiniAccum = 0;
  function updateFriendMinimap(dt) {
    const box = document.getElementById('mp-minimap');
    const cv = document.getElementById('mp-minimap-cv');
    const lbl = document.getElementById('mp-minimap-lbl');
    if (!box || !cv || !lbl) return;
    const show = Boolean(roomInfo || state.visitingOwnerId || remoteAvatars.size > 0);
    if (!show) { box.style.display = 'none'; return; }
    box.style.display = 'block';
    mpMiniAccum += dt;
    if (mpMiniAccum < 0.1) return;
    mpMiniAccum = 0;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width, H = cv.height, pad = 10;
    const half = Math.max(20, Number(state.parkHalf) || PARK_HALF || 20);
    const toMap = (x, z) => ({
      mx: pad + ((x + half) / (half * 2)) * (W - pad * 2),
      my: pad + ((z + half) / (half * 2)) * (H - pad * 2)
    });
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
    // Park boundary
    ctx.fillStyle = 'rgba(34,197,94,0.16)';
    ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);
    ctx.strokeStyle = 'rgba(226,232,240,0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    // Buildings dots
    ctx.fillStyle = 'rgba(148,163,184,0.45)';
    (Array.isArray(state.items) ? state.items : []).forEach(it => {
      const p = toMap(Number(it.x) || 0, Number(it.z) || 0);
      ctx.fillRect(p.mx - 1.5, p.my - 1.5, 3, 3);
    });
    // Entrance gate tick (south)
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(W / 2 - 5, H - pad - 2, 10, 4);
    // Friend(s)
    let nearestName = null, nearestDist = Infinity;
    remoteAvatars.forEach(entry => {
      const fx = (entry.offset ? entry.offset.x : 0) + (Number(entry.pos && entry.pos.x) || 0);
      const fz = (entry.offset ? entry.offset.z : 0) + (Number(entry.pos && entry.pos.z) || 0);
      const dist = Math.round(Math.hypot(fx - playerState.x, fz - playerState.z));
      if (dist < nearestDist) { nearestDist = dist; nearestName = entry.name || 'Friend'; }
      const p = toMap(fx, fz);
      const cx = Math.max(pad, Math.min(W - pad, p.mx));
      const cy = Math.max(pad, Math.min(H - pad, p.my));
      // Pulsing halo
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,121,249,0.35)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#f43f5e';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });
    // Player dot (green)
    const me = toMap(playerState.x, playerState.z);
    ctx.beginPath();
    ctx.arc(Math.max(pad, Math.min(W - pad, me.mx)), Math.max(pad, Math.min(H - pad, me.my)), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#22c55e';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    lbl.textContent = nearestName ? `★ ${nearestName} (${nearestDist}m)` : (state.visitingOwnerId ? 'Friend Park' : 'Friend Radar');
  }

  const LB_CATS = [
    { key: 'visitors',      label: '👥 Visitors',      fmt: v => `${v}`,                  unit: 'visitors' },
    { key: 'totalVisitors', label: '🎟️ Total Guests',  fmt: v => v.toLocaleString(),        unit: 'guests' },
    { key: 'dailyIncome',   label: '📈 Daily Income',  fmt: v => `${v.toLocaleString()}`, unit: '' },
    { key: 'money',         label: '💰 Richest',       fmt: v => `${v.toLocaleString()}`, unit: '' },
    { key: 'popularity',    label: '🔥 Popularity',    fmt: v => v.toLocaleString(),        unit: 'pts' },
    { key: 'rides',         label: '🎢 Rides',         fmt: v => `${v}`,                  unit: 'rides' },
    { key: 'rating',        label: '⭐ Rating',        fmt: v => Number(v).toFixed(1),      unit: '★' },
    { key: 'adRevenue',     label: '📢 Ads Business',  fmt: v => `${v.toLocaleString()}`, unit: '' }
  ];
  let liveLeaderboardData = null;
  let lbActiveCat = 'visitors';
  let lbPrevMyRanks = {};
  let lbComparePlayerId = null;

  function handleLeaderboardUpdate(lb) {
    if (lb && lb.rankings) {
      LB_CATS.forEach(c => {
        const list = lb.rankings[c.key] || [];
        const mine = list.find(r => r.playerId === state.playerId);
        if (!mine) return;
        const prev = lbPrevMyRanks[c.key];
        if (Number.isInteger(prev) && mine.rank > prev) {
          const passer = list.find(r => r.rank === prev);
          const pEntry = passer && lb.entries.find(e => e.playerId === passer.playerId);
          if (pEntry) {
            showToast(`🏁 ${pEntry.name} overtook you in ${c.label} (#${prev})!`);
          }
        }
        lbPrevMyRanks[c.key] = mine.rank;
      });
    }
    liveLeaderboardData = lb;
    const modal = document.getElementById('modal-leaderboard');
    if (modal && modal.classList.contains('show')) renderFullLeaderboard();
  }

  function renderFullLeaderboard() {
    const tabsEl = document.getElementById('lb-category-tabs');
    const myBar = document.getElementById('lb-my-rank-bar');
    const listEl = document.getElementById('lb-list');
    const cmpEl = document.getElementById('lb-compare-box');
    if (!tabsEl || !myBar || !listEl || !cmpEl) return;

    tabsEl.innerHTML = '';
    LB_CATS.forEach(c => {
      const b = document.createElement('button');
      b.className = 'mini-btn' + (lbActiveCat === c.key ? ' blue' : '');
      b.style.padding = '8px 12px';
      b.style.fontSize = '12px';
      b.textContent = c.label;
      b.onclick = () => { lbActiveCat = c.key; renderFullLeaderboard(); };
      tabsEl.appendChild(b);
    });

    if (!liveLeaderboardData || !Array.isArray(liveLeaderboardData.entries) || liveLeaderboardData.entries.length === 0) {
      myBar.innerHTML = 'Join or create a Multiplayer room to compete on the live server leaderboard.';
      listEl.innerHTML = '';
      cmpEl.style.display = 'none';
      return;
    }

    const cat = LB_CATS.find(c => c.key === lbActiveCat) || LB_CATS[0];
    const ranking = (liveLeaderboardData.rankings && liveLeaderboardData.rankings[cat.key]) || [];
    const entryMap = new Map(liveLeaderboardData.entries.map(e => [e.playerId, e]));
    const myRankObj = ranking.find(r => r.playerId === state.playerId);
    const myEntry = entryMap.get(state.playerId);

    if (myRankObj) {
      let gapText = 'You are #1 in this category! 👑';
      if (myRankObj.rank > 1) {
        const above = ranking.find(r => r.rank === myRankObj.rank - 1);
        const aboveEntry = above && entryMap.get(above.playerId);
        const diff = Math.max(0, Math.round((Number(above?.value || 0) - Number(myRankObj.value || 0)) * 10) / 10);
        gapText = `${cat.fmt(diff)}${cat.unit ? ' ' + cat.unit : ''} behind #${myRankObj.rank - 1} (${escapeHtml(aboveEntry ? aboveEntry.name : 'Leader')})`;
      }
      myBar.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div><strong>Your Rank: #${myRankObj.rank}</strong> of ${ranking.length} · ${cat.label}: <strong>${cat.fmt(myRankObj.value)}</strong></div>
        <div style="font-size:12px;color:#86efac;">${gapText}</div>
      </div>`;
    } else {
      myBar.textContent = 'Syncing your park stats with the server...';
    }

    listEl.innerHTML = '';
    ranking.forEach(r => {
      const e = entryMap.get(r.playerId);
      if (!e) return;
      const isMe = e.playerId === state.playerId;
      const medal = r.rank === 1 ? '🥇' : (r.rank === 2 ? '🥈' : (r.rank === 3 ? '🥉' : `#${r.rank}`));
      const bg = r.rank === 1 ? 'rgba(234,179,8,0.18)' : (r.rank === 2 ? 'rgba(148,163,184,0.18)' : (r.rank === 3 ? 'rgba(180,83,9,0.2)' : (isMe ? 'rgba(34,197,94,0.14)' : 'rgba(15,23,42,0.72)')));
      const border = r.rank === 1 ? '#facc15' : (r.rank === 2 ? '#cbd5e1' : (r.rank === 3 ? '#d97706' : (isMe ? '#22c55e' : 'rgba(148,163,184,0.25)')));
      const row = document.createElement('div');
      row.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:12px;background:${bg};border:1.5px solid ${border};cursor:pointer;`;
      const initial = String(e.name || 'P').charAt(0).toUpperCase();
      row.innerHTML = `<div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <div style="font-size:18px;font-weight:900;min-width:34px;text-align:center;">${medal}</div>
        <div style="width:36px;height:36px;border-radius:50%;background:${escapeHtml(e.shirtColor || '#2563eb')};display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;flex-shrink:0;border:2px solid rgba(255,255,255,0.5);">${escapeHtml(initial)}</div>
        <div style="min-width:0;">
          <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(e.name)} ${isMe ? '(You)' : ''} ${e.online ? '🟢' : '⚫'}</div>
          <div style="font-size:11px;color:#cbd5e1;">${escapeHtml(e.parkName)} · 👥${e.visitors} · 🎟️${e.totalVisitors} · 🎢${e.rides} · ⭐${Number(e.rating).toFixed(1)} · Value ${Number(e.parkValue).toLocaleString()}</div>
        </div>
      </div>
      <div style="font-size:16px;font-weight:900;color:#fde047;flex-shrink:0;">${cat.fmt(r.value)}</div>`;
      row.onclick = () => {
        lbComparePlayerId = e.playerId;
        renderFullLeaderboard();
      };
      listEl.appendChild(row);
    });

    const cmpEntry = lbComparePlayerId && entryMap.get(lbComparePlayerId);
    if (cmpEntry && cmpEntry.playerId !== state.playerId) {
      cmpEl.style.display = 'block';
      const my = myEntry || { visitors: 0, totalVisitors: 0, dailyIncome: 0, money: 0, rides: 0, rating: 0, adRevenue: 0, parkValue: 0 };
      cmpEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <strong>Compare: You vs ${escapeHtml(cmpEntry.name)} (${escapeHtml(cmpEntry.parkName)})</strong>
        <button class="mini-btn blue" id="btn-lb-visit-cmp">VISIT PARK</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:11px;">
        <div>👥 Now<br><strong>${my.visitors}</strong> vs <strong>${cmpEntry.visitors}</strong></div>
        <div>🎟️ Total<br><strong>${my.totalVisitors}</strong> vs <strong>${cmpEntry.totalVisitors}</strong></div>
        <div>💰 Money<br><strong>${Number(my.money).toLocaleString()}</strong> vs <strong>${Number(cmpEntry.money).toLocaleString()}</strong></div>
        <div>🎢 Rides<br><strong>${my.rides}</strong> vs <strong>${cmpEntry.rides}</strong></div>
        <div>📈 Daily<br><strong>${Number(my.dailyIncome).toLocaleString()}</strong> vs <strong>${Number(cmpEntry.dailyIncome).toLocaleString()}</strong></div>
        <div>⭐ Rating<br><strong>${Number(my.rating).toFixed(1)}</strong> vs <strong>${Number(cmpEntry.rating).toFixed(1)}</strong></div>
        <div>📢 Ads<br><strong>${Number(my.adRevenue).toLocaleString()}</strong> vs <strong>${Number(cmpEntry.adRevenue).toLocaleString()}</strong></div>
        <div>🏦 Value<br><strong>${Number(my.parkValue).toLocaleString()}</strong> vs <strong>${Number(cmpEntry.parkValue).toLocaleString()}</strong></div>
      </div>`;
      const vb = document.getElementById('btn-lb-visit-cmp');
      if (vb) vb.onclick = () => {
        if (!socket || !socket.connected) return showToast('Connect to multiplayer server first.');
        socket.emit('park:visit', { ownerId: cmpEntry.playerId }, vr => {
          if (!vr || !vr.ok) return showToast(vr?.error || 'Could not load friend park.');
          document.getElementById('modal-leaderboard').classList.remove('show');
          enterVisitedPark(vr.ownerId, vr.ownerName, vr.canEdit, vr.parkData);
        });
      };
    } else {
      cmpEl.style.display = 'none';
    }
  }

  // ---------- SAVE / LOAD SYSTEM ----------
  function saveLocal() {
    if (state.visitingOwnerId && state.visitingOwnerId !== state.playerId) return;
    try {
      const snap = getParkSnapshot();
      safeSet(STORAGE_KEY, JSON.stringify(snap));
      if (typeof saveToActiveSlot === 'function') saveToActiveSlot(snap);
      fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId: state.playerId, parkData: snap })
      }).catch(() => {});
    } catch (_e) {}
  }

  function loadLocal() {
    try {
      const raw = safeGet(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        state.parkName = p.parkName || state.parkName;
        state.cityName = p.cityName || state.cityName;
        updateWorldSigns();
        state.money = Number.isFinite(Number(p.money)) ? Number(p.money) : Cat.STARTING_MONEY;
        state.isOpen = Boolean(p.parkStatus === 'open' || p.isOpen);
        state.parkStatus = state.isOpen ? 'open' : 'closed';
        state.entranceFee = Number.isFinite(Number(p.entranceFee)) ? Number(p.entranceFee) : 15;
        state.day = p.day || 1;
        dayTick = Number.isFinite(Number(p.dayTick)) ? Math.max(0, Math.min(BILLING_INTERVAL_SEC - 1, Number(p.dayTick))) : 0;
        state.rating = p.rating || 0;
        state.ratingScore = p.ratingScore || 0;
        state.expansionLevel = Math.max(0, Math.min(LAND_EXPANSIONS.length - 1, Number(p.expansionLevel) || 0));
        state.parkHalf = LAND_EXPANSIONS[state.expansionLevel].half;
        rebuildPlotGeometry(state.parkHalf);
        state.items = Array.isArray(p.items) ? p.items : [];
        state.employees = Array.isArray(p.employees) ? p.employees : [];
        state.mapTheme = p.mapTheme || state.mapTheme || 'sunny';
        state.selectedVehicle = p.selectedVehicle || state.selectedVehicle || 'cruiser';
        state.vehicleColor = p.vehicleColor || state.vehicleColor || '#0f766e';
        state.unlockedVehicles = Array.isArray(p.unlockedVehicles) && p.unlockedVehicles.length ? p.unlockedVehicles : ['cruiser'];
        state.persuadedCount = Number(p.persuadedCount) || 0;
        state.achievements = Array.isArray(p.achievements) ? p.achievements : [];
        if (Array.isArray(p.aiCompetitors) && p.aiCompetitors.length) state.aiCompetitors = p.aiCompetitors;
        state.lastWeeklyRewardDay = Number(p.lastWeeklyRewardDay) || 0;
        state.seasonEvent = p.seasonEvent || 'regular';
        state.weather = p.weather || 'clear';
        state.loanBalance = Math.max(0, Math.round(Number(p.loanBalance) || 0));
        state.loanPayment = Math.max(0, Math.round(Number(p.loanPayment) || 0));
        state.marketingBonus = Math.max(0, Math.round(Number(p.marketingBonus) || 0));
        state.marketingCampaigns = Array.isArray(p.marketingCampaigns) ? p.marketingCampaigns.slice(0, 20) : [];
        state.adSlotContracts = (p.adSlotContracts && typeof p.adSlotContracts === 'object') ? p.adSlotContracts : {};
        state.adTransactions = Array.isArray(p.adTransactions) ? p.adTransactions.slice(-60) : [];
        if (typeof updateCityBillboards === 'function') updateCityBillboards();
        if (typeof applyWeatherMode === 'function') applyWeatherMode(state.weather);
        rebuildAllItems();
        state.items.forEach(syncQueueLayout);
        rebuildStaff();
        if (typeof applyMapTheme === 'function') applyMapTheme(state.mapTheme);
        if (typeof applyVehicleColor === 'function') applyVehicleColor(state.vehicleColor);
      }
    } catch (_e) {}
  }

  // ---------- UI WIRING ----------
  function updateHUD() {
    document.getElementById('hud-money').textContent = `💰 $${Math.round(state.money).toLocaleString()}`;
    const _drvBtn = document.getElementById('btn-drive-toggle');
    if (_drvBtn) _drvBtn.textContent = state.driving ? '🚪 EXIT' : '🚗 VEHICLE';
    const _mc = getSafeParkCapacity(); document.getElementById('hud-visitors').textContent = state.isParkFull ? `⛔ FULL ${visitors.length}/${_mc}` : `👥 ${visitors.length}/${_mc}`;
    document.getElementById('hud-rating').textContent = `⭐ ${state.ratingScore || 10} (→${state.nextMilestone || 50})`;
    const icon = (state.timeMode === 'night' || (state.timeMode === 'auto' && Math.sin(state.dayTime * Math.PI * 2) < 0.08)) ? '🌙' : '☀️';
    document.getElementById('hud-time').textContent = `${icon} Day ${state.day}`;
    document.getElementById('drawer-budget').textContent = `Budget: ${Math.round(state.money).toLocaleString()}`;

    const tgl = document.getElementById('btn-park-toggle');
    tgl.textContent = state.isOpen ? (simPaused ? 'OPEN · ⏸ PAUSED' : 'OPEN') : (simPaused ? 'CLOSED · ⏸ PAUSED' : 'CLOSED');
    tgl.className = `hud-btn ${state.isOpen ? 'open' : 'closed'}`;
  }

  function updateCamButtons() {
    document.getElementById('cam-follow').classList.toggle('active', camState.mode === 'follow');
    document.getElementById('cam-top').classList.toggle('active', camState.mode === 'top');
  }

  function renderBuildMenu(activeCatId = Cat.CATEGORIES[0].id) {
    const tabs = document.getElementById('cat-tabs');
    tabs.innerHTML = '';
    Cat.CATEGORIES.forEach(c => {
      const b = document.createElement('button');
      b.className = `cat-tab ${c.id === activeCatId ? 'active' : ''}`;
      b.textContent = `${c.icon} ${c.label}`;
      b.onclick = () => renderBuildMenu(c.id);
      tabs.appendChild(b);
    });

    const grid = document.getElementById('item-grid');
    grid.innerHTML = '';
    Cat.getByCategory(activeCatId).forEach(it => {
      const itemPrice = getEffectiveItemPrice(it);
      const basePrice = Number(it.price ?? it.cost ?? 0);
      const isLocked = (it.unlockRating || 0) > (state.ratingScore || 10);
      const card = document.createElement('div');
      card.className = `item-card ${(state.money < itemPrice || isLocked) ? 'unaffordable' : ''}`;
      card.innerHTML = `
        <div>
          <div class="name">${isLocked ? '🔒 ' : ''}${it.name}</div>
          <div class="desc">${it.desc}</div>
        </div>
        <div>
          <div class="meta">Size: ${it.size[0]}×${it.size[1]}m ${it.capacity ? `• Cap: ${it.capacity}` : ''}${isLocked ? ` • Req: ⭐${it.unlockRating}` : ''}</div>
          <div class="price">💰 ${itemPrice.toLocaleString()}${itemPrice > basePrice ? ` <span style="font-size:10px;color:#fbbf24;">(↑)</span>` : ''}</div>
        </div>
      `;
      card.onclick = () => {
        if (isLocked) {
          showToast(`🔒 ${it.name} unlocks at Rating ${it.unlockRating}! (Current: ${state.ratingScore || 10})`);
          return;
        }
        startPreview(it, null);
      };
      grid.appendChild(card);
    });
  }

  function openManageModal() {
    const incTotal = state.dailyIncome.tickets + state.dailyIncome.rides + state.dailyIncome.food + state.dailyIncome.shops;
    const expTotal = state.dailyExpenses.upkeep + state.dailyExpenses.salaries + (state.dailyExpenses.electricity || 0) + (state.dailyExpenses.cleaning || 0) + (state.dailyExpenses.loan || 0);
    const _ds = calculateParkDemandSummary();
    document.getElementById('manage-stats').innerHTML = `
      <div class="panel-box"><div class="label">Balance</div><div class="val" style="color:#4ade80;">$${Math.round(state.money).toLocaleString()}</div></div>
      <div class="panel-box"><div class="label">Park Rating (${state.demandTier || 'Calculating'})</div><div class="val">⭐ ${state.ratingScore || 10}</div></div>
      <div class="panel-box"><div class="label">Visitors / Cap (Expected/Day: ${_ds.expectedDailyVisitors})</div><div class="val">${visitors.length} / ${getSafeParkCapacity()}</div></div>
      <div class="panel-box"><div class="label">Avg Wait · Satisfaction · Pop</div><div class="val">${_ds.rideStats.avgWaitSec}s · ${_ds.satisfaction}% · ${_ds.popularity}</div></div>
    `;
    let _dashEl = document.getElementById('manage-ride-analytics');
    if (!_dashEl) {
      _dashEl = document.createElement('div');
      _dashEl.id = 'manage-ride-analytics';
      _dashEl.className = 'panel-box';
      _dashEl.style.marginTop = '12px';
      const _pnl = document.getElementById('pnl-report');
      if (_pnl && _pnl.parentElement) _pnl.parentElement.parentElement.insertBefore(_dashEl, _pnl.parentElement);
    }
    const _rowsHtml = _ds.rideStats.rows.slice(0, 12).map(r =>
      `<div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid rgba(148,163,184,0.15);">
        <span><strong>${escapeHtml(r.name)}</strong> (${r.cap} seats)</span>
        <span style="color:#cbd5e1;">On:${r.ridersNow} · Q:${r.queueLen} · ${r.waitSec}s · ${r.throughputPerHour}/hr</span>
      </div>`
    ).join('') || '<div style="font-size:12px;color:#94a3b8;">Build rides or shops to see live capacity analytics.</div>';
    _dashEl.innerHTML = `
      <div class="ins-row" style="margin-bottom:6px;">
        <div class="label">📊 Ride Capacity &amp; Expected Daily Revenue ($${_ds.expectedDailyRevenue.toLocaleString()})</div>
        <div style="display:flex;gap:4px;">
          <button class="mini-btn ${_ds.perfLimit===30?'blue':''}" data-vlim="30">30</button>
          <button class="mini-btn ${_ds.perfLimit===60?'blue':''}" data-vlim="60">60</button>
          <button class="mini-btn ${_ds.perfLimit===90?'blue':''}" data-vlim="90">90</button>
        </div>
      </div>
      <div style="max-height:150px;overflow:auto;">${_rowsHtml}</div>
    `;
    _dashEl.querySelectorAll('[data-vlim]').forEach(b => {
      b.onclick = () => {
        safeSet('gv_visitor_limit', b.getAttribute('data-vlim'));
        state.maxCapacity = getSafeParkCapacity();
        openManageModal();
        showToast(`Visitor limit set to ${b.getAttribute('data-vlim')}`);
      };
    });
    document.getElementById('manage-fee-val').textContent = state.entranceFee;
    document.getElementById('input-park-name').value = state.parkName;
    document.getElementById('pnl-report').innerHTML = `
      Entrance Tickets: <strong>+${state.dailyIncome.tickets}</strong><br/>
      Ride Tickets: <strong>+${state.dailyIncome.rides}</strong><br/>
      Food & Cafés: <strong>+${state.dailyIncome.food}</strong> | Shops: <strong>+${state.dailyIncome.shops}</strong><br/>
      Maintenance: <strong style="color:#f87171;">-${state.dailyExpenses.upkeep}</strong> | Salaries: <strong style="color:#f87171;">-${state.dailyExpenses.salaries}</strong> | Power: <strong style="color:#f87171;">-${state.dailyExpenses.electricity || 0}</strong> | Cleaning: <strong style="color:#f87171;">-${state.dailyExpenses.cleaning || 0}</strong>${(state.dailyExpenses.loan || 0) > 0 ? ` | Loan: <strong style="color:#f87171;">-${state.dailyExpenses.loan}</strong>` : ''}<br/>
      Net Today: <strong>${incTotal - expTotal >= 0 ? '+' : ''}${incTotal - expTotal}</strong>
    `;
    const curExp = LAND_EXPANSIONS[state.expansionLevel] || LAND_EXPANSIONS[0];
    const nextExp = LAND_EXPANSIONS[state.expansionLevel + 1] || null;
    document.getElementById('manage-land-size').textContent = `${curExp.sizeLabel} (Lv.${curExp.level})`;
    const expBtn = document.getElementById('btn-land-expand');
    if (nextExp) {
      document.getElementById('manage-land-next').textContent = `Next: ${nextExp.sizeLabel} • Price: ${nextExp.price.toLocaleString()}`;
      expBtn.textContent = `Expand (${nextExp.price.toLocaleString()})`;
      expBtn.disabled = !state.canEditCurrentPark || state.money < nextExp.price;
      expBtn.style.opacity = expBtn.disabled ? '0.55' : '1';
    } else {
      document.getElementById('manage-land-next').textContent = 'Maximum park land reached!';
      expBtn.textContent = 'MAX SIZE';
      expBtn.disabled = true;
      expBtn.style.opacity = '0.55';
    }
    if (typeof renderManageExpansionPanel === 'function') renderManageExpansionPanel();
    document.getElementById('modal-manage').classList.add('show');
  }

  function openStaffModal() {
    const list = document.getElementById('staff-list');
    list.innerHTML = '';
    Cat.EMPLOYEE_TYPES.forEach(et => {
      const count = state.employees.filter(e => e.type === et.id).length;
      const row = document.createElement('div');
      row.className = 'staff-row';
      row.innerHTML = `
        <div>
          <strong>${et.icon} ${et.label}</strong> (${count} hired)
          <div style="font-size:12px;color:#94a3b8;">${et.desc} • Salary: ${et.salary}/5 min</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'mini-btn green';
      btn.textContent = `Hire (${et.salary})`;
      btn.onclick = () => {
        if (state.money < et.salary) return showToast('Not enough money to hire.');
        state.money -= et.salary;
        const emp = { uid: 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type: et.id, x: 0, z: 12 };
        state.employees.push(emp);
        assignEmployeeHome(emp, state.employees.length - 1);
        spawnStaffMesh(emp);
        openStaffModal();
        updateHUD();
        saveLocal();
      };
      row.appendChild(btn);
      const hasThisRole = state.employees.some(e => e.type === et.id);
      if (hasThisRole) {
        const callBtn = document.createElement('button');
        callBtn.className = 'pill-btn';
        callBtn.style.marginLeft = '6px';
        callBtn.style.background = '#0f766e';
        callBtn.textContent = '📞 Call';
        callBtn.onclick = () => {
          callEmployeeTo(et.id, playerState.x + 1.2, playerState.z + 1.2);
          closeAllModals();
        };
        row.appendChild(callBtn);
      }
      list.appendChild(row);
    });
    document.getElementById('modal-staff').classList.add('show');
  }

  // Wire buttons
  const exitRideBtn = document.getElementById('btn-exit-ride');
  if (exitRideBtn) exitRideBtn.onclick = endPlayerRide;
  const buildFabEl = document.getElementById('build-fab');
  const openBuildDrawer = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const drawer = document.getElementById('build-drawer');
    if (drawer) drawer.classList.add('show');
    try { renderBuildMenu(); } catch (err) { console.error('Build menu error:', err); showToast('Build menu error: ' + err.message); }
  };
  if (buildFabEl) {
    buildFabEl.onclick = openBuildDrawer;
    buildFabEl.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') openBuildDrawer(e);
    });
  }
  document.getElementById('btn-close-build').onclick = () => document.getElementById('build-drawer').classList.remove('show');
  document.getElementById('btn-rot-left').onclick = () => {
    if (!preview) return;
    preview.rotY -= Math.PI / 4;
    preview.mesh.rotation.y = preview.rotY;
    refreshPreviewValidation();
  };
  document.getElementById('btn-rot-right').onclick = () => {
    if (!preview) return;
    preview.rotY += Math.PI / 4;
    preview.mesh.rotation.y = preview.rotY;
    refreshPreviewValidation();
  };
  document.getElementById('btn-place').onclick = confirmPlacement;
  document.getElementById('btn-cancel-place').onclick = cancelPreview;
  document.getElementById('ins-close').onclick = closeInspector;

  document.getElementById('btn-park-toggle').onclick = () => {
    if (!state.isOpen) {
      state.isOpen = true;
      state.parkStatus = 'open';
      spawnCooldown = 0.25; // immediately welcome visitors on open/reopen
      if (visitors.length === 0) {
        visitorCyclePhase = 'paused_empty';
        pauseWaitTimer = 0.25;
      }
      markPlayerActive(6);
      showToast('🎉 Park is now OPEN!');
    } else {
      state.isOpen = false;
    state.parkStatus = 'closed';
      state.parkStatus = 'closed';
      // Gently direct active visitors toward the park exit without closing individual rides' saved settings
      const ent = state.items.find(i => i.id === 'park_entrance');
      visitors.forEach(v => {
        if (v.state === 'queuing' || v.state === 'to_queue' || v.state === 'wandering' || v.state === 'to_bench') {
          removeVisitorFromQueue(v);
          v.targetItemUid = null;
          if (ent) {
            const ep = toWorldOffset(ent, 1.2 + (Math.random() - 0.5) * 0.3, 3.0);
            v.state = 'leaving';
            v.targetX = ep.x;
            v.targetZ = ep.z;
          }
        }
      });
      showToast('🔴 Park is now CLOSED. No new visitors will enter.');
    }
    updateHUD();
    saveLocal();
    syncParkToServer();
  };

  document.getElementById('btn-manage').onclick = openManageModal;
  document.getElementById('btn-staff').onclick = openStaffModal;
  const _lbBtn = document.getElementById('btn-leaderboard');
  if (_lbBtn) _lbBtn.onclick = () => {
    document.getElementById('modal-leaderboard').classList.add('show');
    if (socket && socket.connected && roomInfo) {
      socket.emit('leaderboard:get', res => {
        if (res && res.ok && res.leaderboard) {
          handleLeaderboardUpdate(res.leaderboard);
        } else {
          renderFullLeaderboard();
        }
      });
    } else {
      renderFullLeaderboard();
    }
  };
  document.getElementById('btn-multi').onclick = () => {
    document.getElementById('mp-player-name').value = state.playerName;
    document.getElementById('modal-multi').classList.add('show');
  };
  document.getElementById('btn-save').onclick = () => {
    saveLocal();
    showToast('Park saved! ✓');
  };
  document.getElementById('btn-settings').onclick = () => {
    document.getElementById('input-city-name').value = state.cityName;
    document.getElementById('input-park-name-settings').value = state.parkName;
    document.getElementById('modal-settings').classList.add('show');
  };
  document.getElementById('btn-save-city-name').onclick = () => {
    const val = document.getElementById('input-city-name').value.trim();
    if (val) state.cityName = val.slice(0, 32);
    updateWorldSigns();
    saveLocal();
    showToast(`City renamed to ${state.cityName}!`);
  };
  document.getElementById('btn-save-park-name-settings').onclick = () => {
    const val = document.getElementById('input-park-name-settings').value.trim();
    if (val) state.parkName = val.slice(0, 40);
    updateWorldSigns();
    saveLocal();
    showToast(`Park renamed to ${state.parkName}!`);
  };
  document.getElementById('btn-return-home').onclick = returnHomePark;


  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.onclick = () => document.getElementById(btn.getAttribute('data-close')).classList.remove('show');
  });

  // Camera buttons
  document.getElementById('cam-follow').onclick = () => { camState.mode = 'follow'; updateCamButtons(); };
  document.getElementById('cam-top').onclick = () => { camState.mode = 'top'; updateCamButtons(); };
  document.getElementById('cam-reset').onclick = () => {
    camState.mode = 'follow';
    camState.yaw = 0;
    camState.pitch = 0.42;
    camState.dist = 26;
    updateCamButtons();
  };
  document.getElementById('cam-zoom-in').onclick = () => { camState.dist = Math.max(8, camState.dist - 5); };
  document.getElementById('cam-zoom-out').onclick = () => { camState.dist = Math.min(82, camState.dist + 5); };

  // Manage controls
  document.getElementById('fee-minus').onclick = () => {
    state.entranceFee = Math.max(0, state.entranceFee - 5);
    document.getElementById('manage-fee-val').textContent = state.entranceFee;
  };
  document.getElementById('fee-plus').onclick = () => {
    state.entranceFee = Math.min(100, state.entranceFee + 5);
    document.getElementById('manage-fee-val').textContent = state.entranceFee;
  };
  document.getElementById('btn-land-expand').onclick = () => {
    if (!state.canEditCurrentPark) return showToast('You cannot expand another player\'s park.');
    const nextExp = LAND_EXPANSIONS[state.expansionLevel + 1];
    if (!nextExp) return showToast('Already at maximum land size!');
    if (state.money < nextExp.price) return showToast(`Need ${nextExp.price.toLocaleString()} to expand land.`);
    state.money -= nextExp.price;
    state.expansionLevel = nextExp.level;
    state.parkHalf = nextExp.half;
    reconcileParkLayoutAfterExpansion(state.parkHalf);
    updateHUD();
    openManageModal();
    saveLocal();
    syncParkToServer();
    showToast(`🌳 Land expanded to ${nextExp.sizeLabel}!`);
  };

  document.getElementById('btn-mp-refresh-friends').onclick = () => {
    if (!socket || !socket.connected) return showToast('Connect to multiplayer server first.');
    socket.emit('friends:online', res => {
      const box = document.getElementById('mp-friends-list');
      if (!res || !res.players || res.players.length === 0) {
        box.textContent = 'No other players online right now.';
        return;
      }
      box.innerHTML = '';
      res.players.forEach(p => {
        const row = document.createElement('div');
        row.className = 'staff-row';
        row.innerHTML = `<div><strong>${escapeHtml(p.name)}</strong><div style="font-size:12px;color:#94a3b8;">${escapeHtml(p.parkName || '')}</div></div>`;
        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.gap = '6px';
        const vBtn = document.createElement('button');
        vBtn.className = 'mini-btn blue';
        vBtn.textContent = 'VISIT FRIEND';
        vBtn.onclick = () => {
          socket.emit('park:visitByOwner', { ownerId: p.playerId }, vr => {
            if (!vr || !vr.ok) return showToast(vr?.error || 'Could not visit friend.');
            enterVisitedPark(vr.ownerId, vr.ownerName, vr.canEdit, vr.parkData);
          });
        };
        btns.appendChild(vBtn);
        if (roomInfo) {
          const iBtn = document.createElement('button');
          iBtn.className = 'mini-btn green';
          iBtn.textContent = 'Invite';
          iBtn.onclick = () => {
            socket.emit('friend:invite', { targetPlayerId: p.playerId });
            showToast(`Invite sent to ${p.name}!`);
          };
          btns.appendChild(iBtn);
        }
        row.appendChild(btns);
        box.appendChild(row);
      });
    });
  };

  document.getElementById('btn-save-park-name').onclick = () => {
    const val = document.getElementById('input-park-name').value.trim();
    if (val) state.parkName = val.slice(0, 40);
    saveLocal();
    updateWorldSigns();
    showToast('Park renamed!');
  };
  document.getElementById('btn-reset-park').onclick = () => {
    state.items = [];
    state.employees = [];
    state.money = 10000;
    state.isOpen = false;
    state.parkStatus = 'closed';
    state.day = 1;
    state.rating = 0;
    state.ratingScore = 10;
    state.lastMilestone = 0;
    state.expansionLevel = 0;
    state.parkHalf = 20;
    rebuildPlotGeometry(20);
    ensureOwnedParkGate();
    while (visitorGroup.children.length > 0) visitorGroup.remove(visitorGroup.children[0]);
    visitors.length = 0;
    rebuildAllItems();
    rebuildStaff();
    saveLocal();
    updateHUD();
    document.getElementById('modal-manage').classList.remove('show');
    showToast('Reset to empty park with 10,000!');
  };

  // Multiplayer buttons
  document.getElementById('btn-mp-create').onclick = () => {
    if (!socket || !socket.connected) return showToast('Not connected to multiplayer server.');
    state.playerName = document.getElementById('mp-player-name').value.trim() || 'Builder';
    safeSet('gv_player_name', state.playerName);
    socket.emit('room:create', {
      playerId: state.playerId,
      name: state.playerName,
      shirtColor: state.shirtColor,
      parkData: getParkSnapshot()
    }, res => {
      if (res && res.ok) {
        roomInfo = res.room;
        rebuildSharedWorld();
        syncRemoteAvatarsFromRoom(res.room);
        sendMoveNow();
        renderRoomUI();
        safeSet('gv_room_code', res.room.code);
        showToast(`Room created! Code: ${res.room.code}`);
      }
    });
  };

  document.getElementById('btn-mp-join').onclick = () => {
    if (!socket || !socket.connected) return showToast('Not connected to multiplayer server.');
    const code = document.getElementById('mp-room-input').value.trim().toUpperCase();
    if (!code) return showToast('Enter a 6-character room code.');
    state.playerName = document.getElementById('mp-player-name').value.trim() || 'Builder';
    safeSet('gv_player_name', state.playerName);
    socket.emit('room:join', {
      code,
      playerId: state.playerId,
      name: state.playerName,
      shirtColor: state.shirtColor,
      parkData: getParkSnapshot()
    }, res => {
      if (!res || !res.ok) return showToast(res?.error || 'Could not join room.');
      roomInfo = res.room;
      rebuildSharedWorld();
      syncRemoteAvatarsFromRoom(res.room);
      sendMoveNow();
      safeSet('gv_room_code', res.room.code);
      renderRoomUI();
      showToast(`Joined room ${res.room.code}!`);
    });
  };

  document.getElementById('btn-mp-leave').onclick = () => {
    if (socket) socket.emit('room:leave', () => {
      roomInfo = null;
      safeSet('gv_room_code', '');
      remoteAvatars.forEach((_, pid) => removeRemoteAvatar(pid));
      rebuildSharedWorld();
      renderRoomUI();
    });
  };

  document.getElementById('btn-mp-send-chat').onclick = () => {
    const inp = document.getElementById('mp-chat-input');
    const msg = inp.value.trim();
    if (msg && socket && roomInfo) {
      socket.emit('room:chat', { message: msg });
      inp.value = '';
    }
  };

  // Settings
  document.getElementById('range-cam-sens').oninput = e => {
    camState.sens = Number(e.target.value);
    document.getElementById('lbl-cam-sens').textContent = camState.sens.toFixed(1) + 'x';
  };
  document.getElementById('range-joy-sens').oninput = e => {
    camState.joySens = Number(e.target.value);
    document.getElementById('lbl-joy-sens').textContent = camState.joySens.toFixed(1) + 'x';
  };
  const jumpBtn = document.getElementById('btn-jump');
  if (jumpBtn) {
    const doJump = ev => {
      if (ev) ev.stopPropagation();
      if (playerRideSession || state.driving) return;
      if (playerState.grounded) {
        playerState.vy = 8.4;
        playerState.grounded = false;
        sendMoveNow();
      }
    };
    jumpBtn.addEventListener('pointerdown', doJump);
    if (!window.PointerEvent) jumpBtn.addEventListener('touchstart', doJump, { passive: true });
    jumpBtn.addEventListener('click', e => e.stopPropagation());
  }
  const driveToggle = document.getElementById('btn-drive-toggle');
  if (driveToggle) driveToggle.onclick = () => {
    if (playerRideSession) return showToast('Exit the attraction before driving.');
    state.driving = !state.driving;
    playerCar.visible = state.driving;
    playerMesh.visible = !state.driving;
    sendMoveNow();
    driveToggle.textContent = state.driving ? '🚶 WALK' : '🚗 DRIVE';
    showToast(state.driving ? 'You are driving. Use the joystick to steer and move.' : 'You are walking again.');
  };

  document.getElementById('btn-walk-3p').onclick = () => {
    camState.walkView = '3p';
    if (!playerRideSession && playerMesh.userData?.rig?.head) playerMesh.userData.rig.head.visible = true;
    document.getElementById('btn-walk-3p').classList.add('blue');
    document.getElementById('btn-walk-1p').classList.remove('blue');
    showToast('Camera: Third-Person walking view');
  };
  document.getElementById('btn-walk-1p').onclick = () => {
    camState.walkView = '1p';
    if (playerMesh.userData?.rig?.head) playerMesh.userData.rig.head.visible = false;
    document.getElementById('btn-walk-1p').classList.add('blue');
    document.getElementById('btn-walk-3p').classList.remove('blue');
    showToast('Camera: First-Person walking view');
  };
  document.getElementById('btn-time-auto').onclick = () => { state.timeMode = 'auto'; updateHUD(); };
  document.getElementById('btn-time-day').onclick = () => { state.timeMode = 'day'; updateHUD(); };
  document.getElementById('btn-time-night').onclick = () => { state.timeMode = 'night'; updateHUD(); };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  // ---------- MAIN GAME LOOP ----------
  let lastT = performance.now();
  let hudTimer = 0;

  function loop(now) {
    requestAnimationFrame(wrappedLoop);
    const dt = Math.max(0.001, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    try {
    if (playerActiveTimer > 0) playerActiveTimer = Math.max(0, playerActiveTimer - dt);

    // 1. CAMERA-RELATIVE PLAYER MOVEMENT (GUARANTEED NON-REVERSED)
    // Joystick dy = -1 means PUSH FORWARD (up).
    const inputForward = -joy.dy;
    const inputRight = joy.dx;
    const mag = Math.min(1, Math.hypot(inputRight, inputForward));

    if (playerRideSession) {
      if (playerRideSession.phase === 'walking_to_board') {
        const dx = playerRideSession.targetX - playerState.x;
        const dz = playerRideSession.targetZ - playerState.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.65) {
          const step = Math.min(d, 5.2 * dt);
          playerState.x += (dx / d) * step;
          playerState.z += (dz / d) * step;
          playerState.rotY = Math.atan2(dx, dz);
          playerState.speed = 5.2;
          playerMesh.position.set(playerState.x, 0, playerState.z);
          playerMesh.rotation.y = playerState.rotY;
          Mod.animateHuman(playerMesh, 5.2, dt, false);
        } else {
          mountPlayerIntoRide(playerRideSession.item, playerRideSession.def);
        }
      } else {
        playerRideSession.timer -= dt;
        Mod.animateHuman(playerMesh, 0, dt, true);
        if (playerRideSession.timer <= 0) {
          endPlayerRide();
        }
      }
    } else if (mag > 0.08) {
      // Forward vector from camera toward target on XZ plane: (-sin(yaw), 0, -cos(yaw))
      const fwdX = -Math.sin(camState.yaw);
      const fwdZ = -Math.cos(camState.yaw);
      // Right vector (forward x up): (cos(yaw), 0, -sin(yaw))
      const rightX = Math.cos(camState.yaw);
      const rightZ = -Math.sin(camState.yaw);

      let moveX = fwdX * inputForward + rightX * inputRight;
      let moveZ = fwdZ * inputForward + rightZ * inputRight;
      const mLen = Math.hypot(moveX, moveZ) || 1;
      moveX /= mLen;
      moveZ /= mLen;

      const _vehSpd = (typeof getSelectedVehicleStats === 'function') ? getSelectedVehicleStats() : { max: 19.5, cruise: 12.5 };
      const baseSpeed = state.driving ? (mag > 0.78 ? _vehSpd.max : _vehSpd.cruise) : (mag > 0.78 ? 7.6 : 4.2); // walk/run/drive
      const speed = baseSpeed * mag * Math.max(0.5, Number(camState.joySens) || 1.0);

      // Free movement across the ENTIRE city world (140m radius) with solid fence & house collision!
      const nextX = Math.max(-1200, Math.min(1200, playerState.x + moveX * speed * dt));
      const nextZ = Math.max(-1200, Math.min(1200, playerState.z + moveZ * speed * dt));

      // Shared-world travel: plot borders are visual boundaries, not walls.
      // Players can leave any plot and walk/drive directly to a friend's neighboring plot.
      let blocked = false;

      // Solid collision against city houses (walk freely AROUND them on sidewalks & streets!)
      if (!blocked) {
        for (const h of cityHouses) {
          if (Math.hypot(nextX - h.x, nextZ - h.z) < 4.6) { blocked = true; break; }
        }
      }
      // Prevent walking/driving inside mountains/hills
      if (!blocked) {
        for (const hl of worldHills) {
          if (Math.hypot(nextX - hl.x, nextZ - hl.z) < hl.r * 1.12) { blocked = true; break; }
        }
      }
      // Prevent walking/driving straight through solid park buildings (except paths, entrances, benches, trash)
      if (!blocked) {
        for (const it of state.items) {
          const d = Cat.getItem(it.id);
          if (!d || d.type === 'path' || d.type === 'entrance' || d.type === 'bench' || d.type === 'trash' || d.cat === 'paths' || d.cat === 'entrances') continue;
          const rad = Math.max(d.size[0], d.size[1]) * 0.42;
          if (rad > 0.6 && Math.hypot(nextX - it.x, nextZ - it.z) < rad) { blocked = true; break; }
        }
      }

      if (!blocked) {
        playerState.x = nextX;
        playerState.z = nextZ;
      }
      playerState.speed = speed;

      // Orient +Z facing human model smoothly toward exact travel direction
      const targetRot = Math.atan2(moveX, moveZ);
      let diff = targetRot - playerState.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerState.rotY += diff * Math.min(1, dt * 14);
    } else {
      playerState.speed = 0;
    }

    // Jump physics (works independently on both devices, desktop Spacebar & mobile JUMP button)
    if (!playerRideSession && !state.driving) {
      if (typeof keys !== 'undefined' && keys['Space'] && playerState.grounded) {
        playerState.vy = 8.4;
        playerState.grounded = false;
      }
      if (!playerState.grounded || playerState.y > 0) {
        playerState.vy -= 22 * dt;
        playerState.y += playerState.vy * dt;
        if (playerState.y <= 0) {
          playerState.y = 0;
          playerState.vy = 0;
          playerState.grounded = true;
        }
      }
    } else {
      playerState.y = 0;
      playerState.vy = 0;
      playerState.grounded = true;
    }

    if (!playerRideSession) {
      playerMesh.position.set(playerState.x, playerState.y, playerState.z);
      playerMesh.rotation.y = playerState.rotY;
      playerMesh.visible = !state.driving;
      Mod.animateHuman(playerMesh, state.driving ? 0 : playerState.speed, dt, false);
      playerCar.visible = state.driving;
      playerCar.position.set(playerState.x, 0, playerState.z);
      playerCar.rotation.y = playerState.rotY;
    }

    // 2. Smooth remote multiplayer avatars (including physically sitting inside moving rides!)
    remoteAvatars.forEach(entry => {
      const wantRideUid = entry.pos.ridingId || null;
      if (wantRideUid && entry.attachedRideUid !== wantRideUid) {
        const rideItem = state.items.find(i => i.uid === wantRideUid);
        if (rideItem && attachHumanToRideSeat(entry.mesh, rideItem, 1)) {
          entry.attachedRideUid = wantRideUid;
        }
      } else if (!wantRideUid && entry.attachedRideUid) {
        const oldItem = state.items.find(i => i.uid === entry.attachedRideUid);
        detachHumanFromRide(entry.mesh, remoteGroup, oldItem);
        entry.attachedRideUid = null;
      }

      if (entry.attachedRideUid) {
        Mod.animateHuman(entry.mesh, 0, dt, true);
      } else {
        const targetWorldX = (entry.offset ? entry.offset.x : 0) + entry.pos.x;
        const targetWorldZ = (entry.offset ? entry.offset.z : 0) + entry.pos.z;
        const targetWorldY = Number(entry.pos.y) || 0;
        entry.mesh.position.x += (targetWorldX - entry.mesh.position.x) * Math.min(1, dt * 10);
        entry.mesh.position.y += (targetWorldY - entry.mesh.position.y) * Math.min(1, dt * 14);
        entry.mesh.position.z += (targetWorldZ - entry.mesh.position.z) * Math.min(1, dt * 10);
        entry.mesh.rotation.y = entry.pos.rotY || 0;
        Mod.animateHuman(entry.mesh, entry.pos.speed || 0, dt, false);
        if (entry.car) {
          entry.car.position.x += (targetWorldX - entry.car.position.x) * Math.min(1, dt * 10);
          entry.car.position.z += (targetWorldZ - entry.car.position.z) * Math.min(1, dt * 10);
          entry.car.rotation.y = entry.pos.rotY || 0;
        }
      }
    });

    if (typeof updateFriendMinimap === 'function') updateFriendMinimap(dt);

    // Animate neighbor rides & interpolate shared world visitors (distance-culled for Tab A8!)
    if (sharedWorldGroup.visible && sharedWorldAnimatedRides.length > 0) {
      for (let i = 0; i < sharedWorldAnimatedRides.length; i++) {
        const r = sharedWorldAnimatedRides[i];
        const rdx = r.worldX - camera.position.x;
        const rdz = r.worldZ - camera.position.z;
        const maxDistSq = isLowEndDevice ? 19600 : 67600;
        if (rdx * rdx + rdz * rdz < maxDistSq) {
          if (!isLowEndDevice || ((i + (wrappedLoop._sFrame || 0)) % 2 === 0)) {
            Mod.animateBuilding(r.mesh, isLowEndDevice ? dt * 2 : dt, false, r.broken, false, r.isOpen);
          }
        }
      }
    }
    sharedWorldVisitorPools.forEach(pool => {
      for (let i = 0; i < pool.length; i++) {
        const v = pool[i];
        if (!v.mesh.visible) continue;
        const ddx = v.tx - v.mesh.position.x;
        const ddz = v.tz - v.mesh.position.z;
        v.mesh.position.x += ddx * Math.min(1, dt * 4);
        v.mesh.position.z += ddz * Math.min(1, dt * 4);
        v.mesh.rotation.y = v.rotY;
        const spd = Math.min(4, Math.hypot(ddx, ddz) * 3);
        Mod.animateHuman(v.mesh, spd, dt, false);
      }
    });
    // Throttled compact visitor sync to room (~every 1.5s, only from own park)
    window._visSyncAccum = (window._visSyncAccum || 0) + dt;
    if (window._visSyncAccum >= 1.5 && socket && socket.connected && roomInfo && !state.visitingOwnerId) {
      window._visSyncAccum = 0;
      const pack = [];
      for (let i = 0; i < Math.min(20, visitors.length); i++) {
        const v = visitors[i];
        pack.push([Math.round(v.x * 10) / 10, Math.round(v.z * 10) / 10, Math.round((v.mesh ? v.mesh.rotation.y : 0) * 100) / 100, v.shirtColor || '#38bdf8', v.state || 'walk']);
      }
      socket.emit('visitors:sync', { totalCount: visitors.length, visitors: pack });
    }

    // Send live position updates (~12 Hz)
    moveSyncAccum += dt;
    if (moveSyncAccum >= 0.08 && socket && socket.connected && roomInfo) {
      moveSyncAccum = 0;
      socket.emit('player:move', {
        x: playerState.x,
        y: Number(playerState.y) || 0,
        z: playerState.z,
        rotY: playerState.rotY,
        speed: playerState.speed,
        ridingId: playerState.ridingId,
        driving: Boolean(state.driving)
      });
    }

    // Mark player activity while walking/riding so controls never freeze
    if (playerState.speed > 0.05 || playerRideSession) markPlayerActive(4);

    // 3. Automatic Pause & Resume + Visitor Cycle Controller (independent per player's park)
    if (!state.visitingOwnerId) {
      const demandNow = computeParkRatingAndDemand();
      const maxCapNow = getSafeParkCapacity();
      if (visitors.length === 0) {
        if (visitorCyclePhase === 'active_visit') {
          // Previous group finished enjoying the park & returned home -> pause when empty!
          visitorCyclePhase = 'paused_empty';
          pauseWaitTimer = state.isOpen ? 5.5 : 0;
          setSimPaused(true, state.isOpen ? '⏸ Group finished — park paused until next group' : '⏸ Park empty — simulation paused');
        } else if (visitorCyclePhase === 'paused_empty') {
          if (state.isOpen && !tabHidden) {
            // Count down briefly between groups so park never stays frozen when OPEN
            pauseWaitTimer -= dt;
            if (pauseWaitTimer <= 0) {
              const nextSize = getCycleGroupSize(demandNow, maxCapNow);
              if (nextSize > 0) {
                cycleGroupNumber += 1;
                cycleGroupRemaining = nextSize;
                spawnCooldown = 0;
                visitorCyclePhase = 'spawning_group';
                setSimPaused(false, `▶ Group #${cycleGroupNumber} arriving (${nextSize} visitors)!`);
              } else {
                pauseWaitTimer = 2.0;
                setSimPaused(true);
              }
            } else if (!simPaused) {
              setSimPaused(true);
            }
          } else {
            // Park is CLOSED or tab hidden with zero visitors -> keep simulation paused!
            setSimPaused(true);
          }
        } else if (visitorCyclePhase === 'spawning_group' && state.isOpen) {
          if (simPaused) setSimPaused(false);
        }
      } else if (simPaused) {
        // Visitors exist inside/commuting/returning -> resume simulation immediately!
        setSimPaused(false);
      }
    }

    // 4. Camera (always responsive), Simulation (runs LIVE in both your park AND visited friend parks!)
    updateCamera(dt);
    const runLiveSim = state.visitingOwnerId ? (visitors.length > 0 || state.employees.length > 0 || state.items.length > 0) : !simPaused;
    if (runLiveSim) {
      simClock += dt;
      updateVisitors(dt);
      updateStaff(dt);
    }
    updateDayAndEconomy(dt, state.visitingOwnerId ? false : simPaused);

    hudTimer += dt;
    if (hudTimer >= 0.4) {
      hudTimer = 0;
      updateHUD();
      if (typeof updateNearbyVisitorPrompt === 'function') updateNearbyVisitorPrompt();
      if (typeof tickAICompetitors === 'function' && !state.visitingOwnerId && !simPaused) tickAICompetitors(0.4);
      if (typeof checkAchievements === 'function' && !state.visitingOwnerId) checkAchievements();
    }

    if (renderer.shadowMap.enabled) {
      wrappedLoop._sFrame = ((wrappedLoop._sFrame || 0) + 1) % (isTouchLite ? 8 : 2);
      if (wrappedLoop._sFrame === 0) renderer.shadowMap.needsUpdate = true;
    }
    renderer.render(scene, camera);
    } catch (_loopErr) {}
  }

  // Optional keyboard fallback alongside tablet joystick
  const keys = {};
  window.addEventListener('keydown', e => { keys[e.code] = true; });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  const _origJoyUpdate = () => {
    if (!joy.active) {
      let kx = 0, ky = 0;
      if (keys.KeyW || keys.ArrowUp) ky -= 1;
      if (keys.KeyS || keys.ArrowDown) ky += 1;
      if (keys.KeyA || keys.ArrowLeft) kx -= 1;
      if (keys.KeyD || keys.ArrowRight) kx += 1;
      joy.dx = kx;
      joy.dy = ky;
    }
  };
  const _origLoop = loop;
  function wrappedLoop(now) {
    _origJoyUpdate();
    _origLoop(now);
  }

  // ---------- PRE-GAME PROGRESSIVE LOADING SCREEN ----------
  let gameStarted = false;
  let preloadPromise = null;
  let preloadComplete = false;
  let multiplayerBooted = false;
  const preloadedAssets = new Set();

  function disposeTempObject(obj) {
    if (!obj || typeof obj.traverse !== 'function') return;
    obj.traverse(child => {
      if (child.geometry && typeof child.geometry.dispose === 'function') {
        child.geometry.dispose();
      }
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(m => {
          if (m && typeof m.dispose === 'function') m.dispose();
        });
      }
    });
  }

  function yieldFrame() {
    return new Promise(resolve => setTimeout(resolve, 16));
  }

  function buildPreloadTasks() {
    const tasks = [];
    // 1. Essential textures & saved park state
    tasks.push({ stage: 'Loading Park...', detail: 'Loading grass texture', run: () => Tex.grass(12) });
    tasks.push({ stage: 'Loading Park...', detail: 'Loading road & path textures', run: () => { Tex.asphalt(); Tex.stonePath(); } });
    tasks.push({ stage: 'Loading Park...', detail: 'Loading water & sign textures', run: () => { Tex.water(); Tex.signTexture(state.parkName.toUpperCase(), '#1e3a8a', '#fde047'); } });
    tasks.push({ stage: 'Loading Park...', detail: 'Loading saved park layout', run: () => { loadLocal(); ensureOwnedParkGate(); } });

    // 2. Environment warm-up
    tasks.push({ stage: 'Preparing Environment...', detail: 'Updating camera & terrain bounds', run: () => { updateCamera(1); rebuildSharedWorld(); } });
    tasks.push({ stage: 'Preparing Environment...', detail: 'Rendering initial park frame', run: () => { renderer.render(scene, camera); } });

    // 3. Essential building models + any saved placed items (deduplicated)
    const essentialModels = new Set([
      'entrance_gate', 'path_stone', 'path_road', 'tree_oak', 'tree_palm',
      'lamp_post', 'bench_wood', 'trash_bin'
    ]);
    state.items.forEach(it => {
      const def = Cat.getItem(it.id);
      if (def && def.model) essentialModels.add(def.model);
    });
    Array.from(essentialModels).slice(0, 18).forEach(modelId => {
      tasks.push({
        stage: 'Loading Buildings...',
        detail: `Preparing model: ${modelId}`,
        run: () => {
          if (preloadedAssets.has('model:' + modelId)) return;
          const tmp = Mod.buildModel(modelId);
          disposeTempObject(tmp);
          preloadedAssets.add('model:' + modelId);
        }
      });
    });

    // 4. Visitor NPC rig warm-up
    tasks.push({
      stage: 'Preparing Visitors...',
      detail: 'Preparing articulated NPC rig & emojis',
      run: () => {
        if (preloadedAssets.has('npc:human')) return;
        const h = Mod.createHuman({ gender: 'male', shirtColor: '#2563eb' });
        Mod.animateHuman(h, 2.0, 0.016, false);
        const em = Mod.createEmojiSprite('🙂');
        disposeTempObject(h);
        disposeTempObject(em);
        preloadedAssets.add('npc:human');
      }
    });

    // 5. Vehicle warm-up
    tasks.push({
      stage: 'Preparing Environment...',
      detail: 'Preparing player vehicle & controls',
      run: () => {
        if (playerCar) playerCar.visible = Boolean(state.driving);
        if (playerMesh) playerMesh.visible = !Boolean(state.driving);
      }
    });

    // 6. Final HUD, multiplayer & frame sync
    tasks.push({
      stage: 'Almost Ready...',
      detail: 'Synchronizing HUD & online services',
      run: () => {
        updateHUD();
        if (!multiplayerBooted) {
          multiplayerBooted = true;
          initMultiplayer();
        }
        renderer.render(scene, camera);
      }
    });

    return tasks;
  }

  function runProgressivePreload() {
    if (preloadPromise) return preloadPromise;
    preloadPromise = (async () => {
      const statusEl = document.getElementById('loading-status');
      const pctEl = document.getElementById('loading-pct');
      const fillEl = document.getElementById('loading-bar-fill');
      const detailEl = document.getElementById('loading-detail');
      const contBtn = document.getElementById('btn-pregame-continue');

      const tasks = buildPreloadTasks();
      const total = Math.max(1, tasks.length);

      function finishPreloadUI(note) {
        if (preloadComplete) return;
        preloadComplete = true;
        if (pctEl) pctEl.textContent = '100%';
        if (fillEl) fillEl.style.width = '100%';
        if (statusEl) statusEl.textContent = 'Ready!';
        if (detailEl) detailEl.textContent = note || `Loaded ${tasks.length} essential park resources.`;
        const loadBoxDone = document.getElementById('pregame-loading-box');
        const startBoxDone = document.getElementById('pregame-start-actions');
        const playBtnDone = document.getElementById('btn-pregame-play');
        const subEl = document.getElementById('pregame-subtitle');
        if (loadBoxDone) loadBoxDone.style.display = 'none';
        if (subEl) subEl.textContent = 'All essential park resources are ready. Tap PLAY to enter!';
        if (startBoxDone) startBoxDone.style.display = 'block';
        if (playBtnDone) playBtnDone.disabled = false;
      }

      const safetyTimer = setTimeout(() => {
        if (!preloadComplete) {
          if (!multiplayerBooted) {
            multiplayerBooted = true;
            try { initMultiplayer(); } catch (_e) {}
          }
          finishPreloadUI('Ready (fast start).');
        }
      }, 18000);

      // Continue real progress cleanly from 50% (scripts loaded) -> 100% (essential assets ready)
      for (let i = 0; i < tasks.length; i++) {
        if (preloadComplete) break;
        const t = tasks[i];
        if (statusEl) statusEl.textContent = t.stage;
        if (detailEl) detailEl.textContent = t.detail;
        try {
          await Promise.race([
            Promise.resolve().then(() => t.run()),
            new Promise((_, rej) => setTimeout(() => rej(new Error('Task timeout')), 4000))
          ]);
        } catch (err) {
          if (detailEl) detailEl.textContent = `Skipped non-critical step: ${t.detail}`;
        }
        const pct = Math.min(100, Math.round(50 + ((i + 1) / total) * 50));
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (fillEl) fillEl.style.width = `${pct}%`;
        await yieldFrame();
      }

      clearTimeout(safetyTimer);
      finishPreloadUI(`Loaded ${tasks.length} essential park resources.`);
      return true;
    })();
    return preloadPromise;
  }

  function scheduleBackgroundAssetWarmup() {
    // Lazily warm remaining catalog model definitions in idle slices without blocking gameplay
    const queue = Cat.ITEMS
      .map(i => i.model)
      .filter(m => m && !preloadedAssets.has('model:' + m));
    const seen = new Set();
    const uniqueQueue = queue.filter(m => (seen.has(m) ? false : (seen.add(m), true)));
    let idx = 0;
    function step() {
      if (idx >= uniqueQueue.length) return;
      const modelId = uniqueQueue[idx++];
      try {
        const tmp = Mod.buildModel(modelId);
        disposeTempObject(tmp);
        preloadedAssets.add('model:' + modelId);
      } catch (_e) {}
      setTimeout(step, 350);
    }
    setTimeout(step, 1500);
  }

  function gatedLoop(now) {
    if (gameStarted) {
      // Transition cleanly once into wrappedLoop (which schedules itself)
      return;
    }
    // Gentle scenic preview while on the start/loading screen without advancing gameplay or economy
    updateCamera(0.016);
    renderer.render(scene, camera);
    requestAnimationFrame(gatedLoop);
  }

  // Wire PLAY and CONTINUE buttons
  const playBtn = document.getElementById('btn-pregame-play');
  const contBtn = document.getElementById('btn-pregame-continue');
  const overlayEl = document.getElementById('pregame-overlay');
  const startBox = document.getElementById('pregame-start-actions');
  const loadBox = document.getElementById('pregame-loading-box');

  function enterGameplayNow() {
    if (!preloadComplete || gameStarted) return;
    gameStarted = true;
    if (overlayEl) {
      overlayEl.classList.remove('show');
      overlayEl.style.display = 'none';
    }
    if (typeof ParkAudio !== 'undefined') ParkAudio.unlock();
    lastT = performance.now();
    requestAnimationFrame(wrappedLoop);
    scheduleBackgroundAssetWarmup();
  }

  if (playBtn) {
    playBtn.addEventListener('click', enterGameplayNow);
  }
  if (contBtn) {
    contBtn.addEventListener('click', enterGameplayNow);
  }

  // ---------- WEB AUDIO ENGINE (UNLOCKS ON FIRST USER GESTURE) ----------
  const audioPrefs = Object.assign({ muted: false, master: 0.8, music: 0.4, sfx: 0.8 }, (() => {
    try { return JSON.parse(safeGet('gv_audio_prefs') || '{}') || {}; } catch (_e) { return {}; }
  })());
  const ParkAudio = (() => {
    let ctx = null;
    let musicTimer = null;
    let noteIdx = 0;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66];

    function save() { safeSet('gv_audio_prefs', JSON.stringify(audioPrefs)); }
    function ensureCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        try { ctx = new AC(); } catch (_e) { return null; }
      }
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    function playTone(freq, dur, type, volScale) {
      if (audioPrefs.muted || audioPrefs.master <= 0 || volScale <= 0) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type || 'sine';
        osc.frequency.value = freq;
        const g = Math.max(0.0001, Math.min(0.25, volScale * audioPrefs.master * 0.16));
        gain.gain.setValueAtTime(g, c.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start();
        osc.stop(c.currentTime + dur + 0.02);
      } catch (_e) {}
    }
    function startMusic() {
      if (musicTimer) return;
      musicTimer = setInterval(() => {
        if (audioPrefs.muted || audioPrefs.music <= 0 || !gameStarted) return;
        const f = scale[noteIdx++ % scale.length];
        playTone(f, 0.38, 'triangle', audioPrefs.music * 0.42);
      }, 650);
    }
    function unlock() {
      ensureCtx();
      startMusic();
    }
    function sfx(kind) {
      if (audioPrefs.muted || audioPrefs.sfx <= 0) return;
      if (kind === 'build') { playTone(523.25, 0.12, 'triangle', audioPrefs.sfx); setTimeout(() => playTone(659.25, 0.18, 'triangle', audioPrefs.sfx), 80); }
      else if (kind === 'coin') { playTone(880, 0.09, 'sine', audioPrefs.sfx); setTimeout(() => playTone(1174.66, 0.16, 'sine', audioPrefs.sfx), 70); }
      else if (kind === 'error') { playTone(185, 0.18, 'sawtooth', audioPrefs.sfx * 0.65); }
      else if (kind === 'ui') { playTone(440, 0.07, 'sine', audioPrefs.sfx * 0.6); }
      else { playTone(587.33, 0.08, 'sine', audioPrefs.sfx * 0.5); }
    }
    function syncUI() {
      const btn = document.getElementById('btn-audio-toggle');
      const lbl = document.getElementById('lbl-audio-state');
      if (btn) btn.textContent = audioPrefs.muted ? '🔇' : '🔊';
      if (lbl) lbl.textContent = audioPrefs.muted ? 'Muted' : 'Audio On';
      const lm = document.getElementById('lbl-vol-master'); if (lm) lm.textContent = Math.round(audioPrefs.master * 100) + '%';
      const lmu = document.getElementById('lbl-vol-music'); if (lmu) lmu.textContent = Math.round(audioPrefs.music * 100) + '%';
      const ls = document.getElementById('lbl-vol-sfx'); if (ls) ls.textContent = Math.round(audioPrefs.sfx * 100) + '%';
      const rm = document.getElementById('range-vol-master'); if (rm) rm.value = Math.round(audioPrefs.master * 100);
      const rmu = document.getElementById('range-vol-music'); if (rmu) rmu.value = Math.round(audioPrefs.music * 100);
      const rs = document.getElementById('range-vol-sfx'); if (rs) rs.value = Math.round(audioPrefs.sfx * 100);
    }
    return { unlock, sfx, syncUI, save, startMusic };
  })();
  window.ParkAudio = ParkAudio;
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, () => ParkAudio.unlock(), { once: true, passive: true }));
  ParkAudio.syncUI();

  // Wire audio buttons & sliders
  const audioToggleBtn = document.getElementById('btn-audio-toggle');
  const audioMuteSettingsBtn = document.getElementById('btn-audio-mute-settings');
  function toggleMute() {
    audioPrefs.muted = !audioPrefs.muted;
    ParkAudio.save();
    ParkAudio.syncUI();
    if (!audioPrefs.muted) ParkAudio.sfx('ui');
  }
  if (audioToggleBtn) audioToggleBtn.addEventListener('click', toggleMute);
  if (audioMuteSettingsBtn) audioMuteSettingsBtn.addEventListener('click', toggleMute);
  [['range-vol-master', 'master'], ['range-vol-music', 'music'], ['range-vol-sfx', 'sfx']].forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      audioPrefs[key] = Math.max(0, Math.min(1, Number(el.value) / 100));
      ParkAudio.save();
      ParkAudio.syncUI();
    });
  });

  // ---------- AUTO DEVICE & ORIENTATION DETECTION ----------
  function detectDeviceUI() {
    const ua = navigator.userAgent || '';
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const isIpad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isPhone = /iPhone|Android.*Mobile|Mobile/i.test(ua) || (Math.min(w, h) < 560 && ('ontouchstart' in window));
    const isTablet = !isIpad && !isPhone && (/Android|Tablet/i.test(ua) || (Math.min(w, h) >= 560 && Math.max(w, h) <= 1366 && ('ontouchstart' in window)));
    const cls = isIpad ? 'device-ipad' : isPhone ? 'device-phone' : isTablet ? 'device-tablet' : 'device-desktop';
    document.body.classList.remove('device-phone', 'device-tablet', 'device-ipad', 'device-desktop', 'orient-portrait', 'orient-landscape');
    document.body.classList.add(cls, w >= h ? 'orient-landscape' : 'orient-portrait');
    const lbl = document.getElementById('lbl-device-type');
    if (lbl) lbl.textContent = isIpad ? 'iPad' : isPhone ? 'Phone' : isTablet ? 'Tablet' : 'Desktop';
  }
  detectDeviceUI();
  window.addEventListener('resize', detectDeviceUI);
  window.addEventListener('orientationchange', () => setTimeout(detectDeviceUI, 120));

  // ---------- CUSTOMIZABLE TOUCH CONTROLS (SIZE + DRAG TO REPOSITION) ----------
  const ctrlPrefs = Object.assign({ btnSize: 'medium', joySize: 140, positions: {} }, (() => {
    try { return JSON.parse(safeGet('gv_control_prefs') || '{}') || {}; } catch (_e) { return {}; }
  })());
  const draggableIds = ['joystick-zone', 'build-fab', 'btn-drive-toggle'];

  function applyControlPrefs() {
    const scaleMap = { small: 0.85, medium: 1.0, large: 1.18 };
    document.documentElement.style.setProperty('--btn-scale', String(scaleMap[ctrlPrefs.btnSize] || 1.0));
    document.documentElement.style.setProperty('--joy-size', `${Math.max(96, Math.min(190, Number(ctrlPrefs.joySize) || 140))}px`);
    const jl = document.getElementById('lbl-joy-size');
    if (jl) jl.textContent = `${Math.round(Number(ctrlPrefs.joySize) || 140)}px`;
    const jr = document.getElementById('range-joy-size');
    if (jr) jr.value = Math.round(Number(ctrlPrefs.joySize) || 140);
    document.querySelectorAll('[data-btn-size]').forEach(b => {
      b.classList.toggle('blue', b.getAttribute('data-btn-size') === ctrlPrefs.btnSize);
    });
    draggableIds.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const p = ctrlPrefs.positions && ctrlPrefs.positions[id];
      if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) {
        el.style.left = `${p.left}px`;
        el.style.top = `${p.top}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      } else {
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
      }
    });
  }
  applyControlPrefs();

  document.querySelectorAll('[data-btn-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      ctrlPrefs.btnSize = btn.getAttribute('data-btn-size') || 'medium';
      safeSet('gv_control_prefs', JSON.stringify(ctrlPrefs));
      applyControlPrefs();
      ParkAudio.sfx('ui');
    });
  });
  const joySizeRange = document.getElementById('range-joy-size');
  if (joySizeRange) {
    joySizeRange.addEventListener('input', () => {
      ctrlPrefs.joySize = Number(joySizeRange.value) || 140;
      safeSet('gv_control_prefs', JSON.stringify(ctrlPrefs));
      applyControlPrefs();
    });
  }
  const customizeBtn = document.getElementById('btn-customize-controls');
  const customizeDoneBtn = document.getElementById('btn-customize-done');
  const resetControlsBtn = document.getElementById('btn-reset-controls');
  function setCustomizeMode(on) {
    customizingControls = Boolean(on);
    document.body.classList.toggle('customizing-controls', customizingControls);
    if (customizingControls) {
      const m = document.getElementById('modal-settings');
      if (m) m.classList.remove('show');
    }
  }
  if (customizeBtn) customizeBtn.addEventListener('click', () => setCustomizeMode(true));
  if (customizeDoneBtn) customizeDoneBtn.addEventListener('click', () => setCustomizeMode(false));
  if (resetControlsBtn) resetControlsBtn.addEventListener('click', () => {
    ctrlPrefs.btnSize = 'medium';
    ctrlPrefs.joySize = 140;
    ctrlPrefs.positions = {};
    safeSet('gv_control_prefs', JSON.stringify(ctrlPrefs));
    applyControlPrefs();
    showToast('Controls reset to default.');
    ParkAudio.sfx('ui');
  });

  // Drag-to-reposition controls when customize mode is active
  draggableIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    let dragging = false, ox = 0, oy = 0;
    el.addEventListener('pointerdown', e => {
      if (!customizingControls) return;
      e.preventDefault();
      e.stopPropagation();
      const r = el.getBoundingClientRect();
      ox = e.clientX - r.left;
      oy = e.clientY - r.top;
      dragging = true;
      try { el.setPointerCapture(e.pointerId); } catch (_e) {}
    });
    el.addEventListener('pointermove', e => {
      if (!dragging || !customizingControls) return;
      e.preventDefault();
      const left = Math.max(4, Math.min(window.innerWidth - 48, e.clientX - ox));
      const top = Math.max(4, Math.min(window.innerHeight - 48, e.clientY - oy));
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      ctrlPrefs.positions = ctrlPrefs.positions || {};
      ctrlPrefs.positions[id] = { left, top };
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      safeSet('gv_control_prefs', JSON.stringify(ctrlPrefs));
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  });

  // ---------- HIDE / SHOW INTERFACE (EYE BUTTON) & FULLSCREEN ----------
  const uiToggleBtn = document.getElementById('btn-ui-toggle');
  const showUiBtn = document.getElementById('btn-show-ui');
  const hideTopBtn = document.getElementById('btn-toggle-topbar');
  const hideMinBtn = document.getElementById('btn-toggle-minimal-ui');
  const fullScreenBtn = document.getElementById('btn-fullscreen-toggle');

  if (uiToggleBtn) uiToggleBtn.addEventListener('click', () => {
    document.body.classList.toggle('ui-minimal');
    ParkAudio.sfx('ui');
  });
  if (showUiBtn) showUiBtn.addEventListener('click', () => {
    document.body.classList.remove('ui-minimal', 'ui-hide-top');
    ParkAudio.sfx('ui');
  });
  if (hideTopBtn) hideTopBtn.addEventListener('click', () => {
    document.body.classList.toggle('ui-hide-top');
    hideTopBtn.classList.toggle('blue', document.body.classList.contains('ui-hide-top'));
    ParkAudio.sfx('ui');
  });
  if (hideMinBtn) hideMinBtn.addEventListener('click', () => {
    document.body.classList.toggle('ui-minimal');
    hideMinBtn.classList.toggle('blue', document.body.classList.contains('ui-minimal'));
    ParkAudio.sfx('ui');
  });
  if (fullScreenBtn) fullScreenBtn.addEventListener('click', () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_e) {}
    ParkAudio.sfx('ui');
  });

  // ---------- ADAPTIVE FPS GRAPHICS QUALITY ----------
  let gfxMode = safeGet('gv_gfx_mode') || 'auto';
  let fpsFrames = 0, fpsLast = performance.now();
  function applyGraphicsPreset(mode) {
    const dpr = window.devicePixelRatio || 1;
    if (mode === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 0.85));
      renderer.shadowMap.enabled = false;
    } else if (mode === 'medium') {
      renderer.setPixelRatio(Math.min(dpr, 1.25));
      renderer.shadowMap.enabled = true;
    } else if (mode === 'high') {
      renderer.setPixelRatio(Math.min(dpr, 1.75));
      renderer.shadowMap.enabled = true;
    }
    renderer.setSize(Math.max(window.innerWidth || 1280, 320), Math.max(window.innerHeight || 720, 240), false);
    document.querySelectorAll('[data-gfx]').forEach(b => {
      b.classList.toggle('blue', b.getAttribute('data-gfx') === gfxMode);
    });
  }
  applyGraphicsPreset(gfxMode);
  document.querySelectorAll('[data-gfx]').forEach(b => {
    b.addEventListener('click', () => {
      gfxMode = b.getAttribute('data-gfx') || 'auto';
      safeSet('gv_gfx_mode', gfxMode);
      applyGraphicsPreset(gfxMode);
      ParkAudio.sfx('ui');
    });
  });

  const _origWrappedLoop = wrappedLoop;
  wrappedLoop = function (now) {
    fpsFrames++;
    if (now - fpsLast >= 850) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
      if (gfxMode === 'auto') {
        if (fps < 28 && (renderer.shadowMap.enabled || renderer.getPixelRatio() > 0.78)) {
          applyGraphicsPreset('low');
        } else if (fps > 50 && !renderer.shadowMap.enabled) {
          applyGraphicsPreset('medium');
        }
      }
      fpsFrames = 0;
      fpsLast = now;
    }
    _origWrappedLoop(now);
  };


  // ---------- MULTI-SAVE PARK MANAGER ----------
  const SAVES_INDEX_KEY = 'gv_saves_index';
  const ACTIVE_SAVE_KEY = 'gv_active_save_id';

  function getSavesIndex() {
    try {
      const raw = safeGet(SAVES_INDEX_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_e) { return []; }
  }
  function setSavesIndex(list) {
    safeSet(SAVES_INDEX_KEY, JSON.stringify(list));
  }
  function saveToActiveSlot(snap) {
    try {
      let id = safeGet(ACTIVE_SAVE_KEY);
      let idx = getSavesIndex();
      if (!id) {
        id = 'park_' + Date.now();
        safeSet(ACTIVE_SAVE_KEY, id);
      }
      safeSet('gv_save_' + id, JSON.stringify(snap));
      const meta = {
        id,
        name: snap.parkName || 'My Park',
        mapTheme: snap.mapTheme || 'sunny',
        money: Math.round(Number(snap.money) || 0),
        day: snap.day || 1,
        ratingScore: snap.ratingScore || 10,
        itemsCount: Array.isArray(snap.items) ? snap.items.length : 0,
        updatedAt: Date.now()
      };
      const pos = idx.findIndex(x => x.id === id);
      if (pos >= 0) idx[pos] = meta; else idx.unshift(meta);
      setSavesIndex(idx);
    } catch (_e) {}
  }
  // Auto-migrate existing single save into multi-save list once
  (function migrateLegacySave() {
    if (getSavesIndex().length === 0) {
      const legacy = safeGet(STORAGE_KEY);
      if (legacy) {
        try {
          const parsed = JSON.parse(legacy);
          if (parsed && typeof parsed === 'object') saveToActiveSlot(parsed);
        } catch (_e) {}
      }
    }
  })();

  function loadParkFromSlot(slotId) {
    const raw = safeGet('gv_save_' + slotId);
    if (!raw) return showToast('Save data not found.');
    safeSet(ACTIVE_SAVE_KEY, slotId);
    safeSet(STORAGE_KEY, raw);
    loadLocal();
    ensureOwnedParkGate();
    updateHUD();
    const sm = document.getElementById('modal-saves');
    if (sm) sm.classList.remove('show');
    showToast(`Loaded "${state.parkName}"!`);
    if (!gameStarted && preloadComplete) enterGameplayNow();
  }

  function seedStarterPark() {
    const starters = [
      { id: 'path_stone', x: 0, z: 13.5 },
      { id: 'path_stone', x: 0, z: 10.5 },
      { id: 'path_stone', x: 0, z: 7.5 },
      { id: 'path_stone', x: 0, z: 4.5 },
      { id: 'path_stone', x: 0, z: 1.5 },
      { id: 'carousel', x: -9.5, z: 4 },
      { id: 'kiddie_train', x: 9.5, z: 4 },
      { id: 'balloon_stall', x: -8, z: 12.5 },
      { id: 'bench_wood', x: 5.5, z: 13.5 },
      { id: 'trash_bin', x: 8, z: 13.5 }
    ];
    starters.forEach((s, idx) => {
      const def = Cat.getItem(s.id);
      if (!def) return;
      state.items.push({
        uid: 'starter_' + s.id + '_' + idx,
        id: def.id,
        x: s.x,
        z: s.z,
        rotY: 0,
        level: 1,
        priceOverride: def.ticketPrice || 0,
        status: 'open',
        isOpen: true,
        broken: false,
        wear: 0,
        rating: def.quality ? Number((def.quality / 20).toFixed(1)) : 4.2,
        ratingCount: 0,
        revenue: 0,
        totalGuests: 0
      });
    });
  }

  function createFreshPark({ name, mapTheme }) {
    const newId = 'park_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    safeSet(ACTIVE_SAVE_KEY, newId);
    state.parkName = (name || 'Grand Vista Park').slice(0, 36);
    state.mapTheme = mapTheme || 'sunny';
    // Always enforce exact $10,000 starting budget for every new park
    state.money = 10000;
    state.isOpen = true;
    state.parkStatus = 'open';
    state.entranceFee = 12;
    state.day = 1;
    dayTick = 0;
    state.rating = 0.8;
    state.ratingScore = 15;
    state.expansionLevel = 0;
    state.parkHalf = LAND_EXPANSIONS[0].half;
    state.dailyIncome = { tickets: 0, rides: 0, food: 0, shops: 0 };
    state.dailyExpenses = { upkeep: 0, salaries: 0, electricity: 0, cleaning: 0, loan: 0 };
    state.items = [];
    state.employees = [];
    state.loanBalance = 0;
    state.loanPayment = 0;
    state.marketingBonus = 0;
    state.marketingCampaigns = [];
    state.adSlotContracts = {};
    state.adTransactions = [];
    state.persuadedCount = 0;
    state.achievements = [];
    state.aiCompetitors = createDefaultAICompetitors();
    state.lastWeeklyRewardDay = 0;
    state.isOpen = false;
    state.parkStatus = 'closed';
    state.rating = 0;
    state.ratingScore = 10;
    state.lastMilestone = 0;
    state.money = 10000;
    state.items = [];
    // Clear any leftover ride session, queues, and visitor meshes cleanly
    playerRideSession = null;
    playerState.ridingId = null;
    playerState.x = 0;
    playerState.z = 12;
    playerMesh.position.set(0, 0, 12);
    if (playerMesh.parent !== scene) scene.add(playerMesh);
    if (typeof rideQueues !== 'undefined' && rideQueues.clear) rideQueues.clear();
    if (typeof visitorGroup !== 'undefined') {
      while (visitorGroup.children.length > 0) visitorGroup.remove(visitorGroup.children[0]);
    }
    visitors.forEach(v => { if (v.mesh && v.mesh.parent) v.mesh.parent.remove(v.mesh); });
    visitors.length = 0;
    rebuildPlotGeometry(state.parkHalf);
    rebuildAllItems();
    ensureOwnedParkGate();
    if (typeof staffGroup !== 'undefined') {
      while (staffGroup.children.length > 0) staffGroup.remove(staffGroup.children[0]);
    }
    if (typeof staffMeshes !== 'undefined' && staffMeshes.clear) staffMeshes.clear();
    state.employees = [];
    rebuildStaff();
    if (typeof updateCityBillboards === 'function') updateCityBillboards();
    applyMapTheme(state.mapTheme);
    updateWorldSigns();
    saveLocal();
    updateHUD();
    const nm = document.getElementById('modal-new-park');
    if (nm) nm.classList.remove('show');
    const sm = document.getElementById('modal-saves');
    if (sm) sm.classList.remove('show');
    showToast(`Created "${state.parkName}" with $${state.money.toLocaleString()}!`);
    if (!gameStarted && preloadComplete) enterGameplayNow();
  }

  function renderSavesModal() {
    const box = document.getElementById('saves-list');
    if (!box) return;
    const list = getSavesIndex();
    const activeId = safeGet(ACTIVE_SAVE_KEY);
    if (!list.length) {
      box.innerHTML = '<div class="panel-box" style="text-align:center;color:#94a3b8;">No saved parks yet. Create your first park!</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach(m => {
      const row = document.createElement('div');
      row.className = 'save-row';
      row.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-weight:800;font-size:14px;color:${m.id === activeId ? '#fde047' : '#f8fafc'};">${escapeHtml(m.name)}${m.id === activeId ? ' ★' : ''}</div>
          <div style="font-size:12px;color:#94a3b8;">💰 $${Number(m.money || 0).toLocaleString()} · Day ${m.day || 1} · ⭐ ${m.ratingScore || 10} · ${m.itemsCount || 0} items</div>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;">
          <button class="mini-btn blue" data-act="load">Load</button>
          <button class="mini-btn" data-act="rename">Edit</button>
          <button class="mini-btn red" data-act="del">Del</button>
        </div>`;
      row.querySelector('[data-act="load"]').onclick = () => loadParkFromSlot(m.id);
      row.querySelector('[data-act="rename"]').onclick = () => {
        const next = window.prompt('Rename park:', m.name);
        if (!next || !next.trim()) return;
        const clean = next.trim().slice(0, 36);
        const idx = getSavesIndex();
        const found = idx.find(x => x.id === m.id);
        if (found) found.name = clean;
        setSavesIndex(idx);
        const raw = safeGet('gv_save_' + m.id);
        if (raw) {
          try {
            const p = JSON.parse(raw);
            p.parkName = clean;
            safeSet('gv_save_' + m.id, JSON.stringify(p));
          } catch (_e) {}
        }
        if (m.id === activeId) { state.parkName = clean; updateWorldSigns(); }
        renderSavesModal();
      };
      row.querySelector('[data-act="del"]').onclick = () => {
        if (!window.confirm(`Delete saved park "${m.name}" permanently?`)) return;
        const idx = getSavesIndex().filter(x => x.id !== m.id);
        setSavesIndex(idx);
        safeSet('gv_save_' + m.id, '');
        if (m.id === activeId) safeSet(ACTIVE_SAVE_KEY, idx[0] ? idx[0].id : '');
        renderSavesModal();
        showToast('Saved park deleted.');
      };
      box.appendChild(row);
    });
  }

  // ---------- MAP THEMES ----------
  const MAP_THEMES = {
    sunny:   { sky: 0x7ec8f5, fog: 0x9ad3f5, grass: 0x5ea847 },
    coastal: { sky: 0x56ccf2, fog: 0x8be0f7, grass: 0x6abf69 },
    desert:  { sky: 0xf4a261, fog: 0xf6c28b, grass: 0xc2a86b },
    alpine:  { sky: 0x6fa8dc, fog: 0xa9c8e6, grass: 0x4b8a5b }
  };
  function applyMapTheme(themeKey) {
    const t = MAP_THEMES[themeKey] || MAP_THEMES.sunny;
    if (scene && scene.background && scene.background.setHex) scene.background.setHex(t.sky);
    if (scene && scene.fog && scene.fog.color && scene.fog.color.setHex) scene.fog.color.setHex(t.fog);
  }

  // ---------- BUILDING COLOR CUSTOMIZATION ----------
  const BUILDING_SWATCHES = [
    { label: 'Reset', hex: null, bg: '#64748b' },
    { label: 'Coral', hex: 0xfb7185, bg: '#fb7185' },
    { label: 'Sky',   hex: 0x38bdf8, bg: '#38bdf8' },
    { label: 'Gold',  hex: 0xfacc15, bg: '#facc15' },
    { label: 'Mint',  hex: 0x34d399, bg: '#34d399' },
    { label: 'Violet',hex: 0xa78bfa, bg: '#a78bfa' }
  ];
  function applyBuildingTint(uid, hex) {
    const mesh = itemMeshes.get(uid);
    if (!mesh) return;
    mesh.traverse(obj => {
      if (obj.isMesh && obj.material && obj.material.color) {
        if (!obj.userData._origColorHex) obj.userData._origColorHex = obj.material.color.getHex();
        if (hex === null) obj.material.color.setHex(obj.userData._origColorHex);
        else obj.material.color.setHex(hex);
      }
    });
  }
  function appendInspectorColorSwatches(container, it) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%;margin-top:6px;';
    const lbl = document.createElement('span');
    lbl.style.cssText = 'font-size:12px;color:#cbd5e1;font-weight:700;';
    lbl.textContent = 'Color:';
    wrap.appendChild(lbl);
    BUILDING_SWATCHES.forEach(sw => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch-btn' + (it.customColor === sw.hex ? ' active' : '');
      b.style.background = sw.bg;
      b.title = sw.label;
      b.onclick = () => {
        it.customColor = sw.hex;
        applyBuildingTint(it.uid, sw.hex);
        saveLocal();
        wrap.querySelectorAll('.swatch-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        showToast(`Updated color: ${sw.label}`);
      };
      wrap.appendChild(b);
    });
    container.appendChild(wrap);

    // Exterior material presets
    const matRow = document.createElement('div');
    matRow.style.cssText = 'display:flex;gap:5px;align-items:center;flex-wrap:wrap;width:100%;margin-top:6px;';
    const matLbl = document.createElement('span');
    matLbl.style.cssText = 'font-size:12px;color:#cbd5e1;font-weight:700;';
    matLbl.textContent = 'Finish:';
    matRow.appendChild(matLbl);
    ['standard', 'stone', 'gloss', 'metal'].forEach(mKey => {
      const mb = document.createElement('button');
      mb.type = 'button';
      mb.className = 'mini-btn' + ((it.customMaterial || 'standard') === mKey ? ' blue' : '');
      mb.style.cssText = 'padding:5px 8px;font-size:11px;text-transform:capitalize;';
      mb.textContent = mKey;
      mb.onclick = () => {
        it.customMaterial = mKey;
        applyBuildingMaterial(it.uid, mKey);
        saveLocal();
        matRow.querySelectorAll('button').forEach(x => x.classList.remove('blue'));
        mb.classList.add('blue');
        showToast(`Finish: ${mKey}`);
      };
      matRow.appendChild(mb);
    });
    container.appendChild(matRow);

    // Decoration / object resize controls (saved persistently)
    const def = Cat.getItem(it.id);
    if (def && (def.type === 'decoration' || def.type === 'fountain' || def.cat === 'trees' || def.cat === 'lights' || def.cat === 'benches' || def.cat === 'trash_bins')) {
      const szRow = document.createElement('div');
      szRow.style.cssText = 'display:flex;gap:6px;align-items:center;width:100%;margin-top:6px;';
      const szLbl = document.createElement('span');
      szLbl.style.cssText = 'font-size:12px;color:#cbd5e1;font-weight:700;';
      const curSc = Number(it.customScale) || 1;
      szLbl.textContent = `Size: ${curSc.toFixed(1)}x`;
      const btnSm = document.createElement('button');
      btnSm.type = 'button'; btnSm.className = 'mini-btn'; btnSm.textContent = '－';
      const btnRs = document.createElement('button');
      btnRs.type = 'button'; btnRs.className = 'mini-btn'; btnRs.textContent = '1.0x';
      const btnLg = document.createElement('button');
      btnLg.type = 'button'; btnLg.className = 'mini-btn'; btnLg.textContent = '＋';
      const applyScale = next => {
        const clamped = Math.max(0.6, Math.min(1.8, Math.round(next * 10) / 10));
        it.customScale = clamped;
        const m = itemMeshes.get(it.uid);
        if (m) m.scale.setScalar(clamped * ((it.level && it.level > 1) ? 1 + (it.level - 1) * 0.08 : 1));
        szLbl.textContent = `Size: ${clamped.toFixed(1)}x`;
        saveLocal();
      };
      btnSm.onclick = () => applyScale((Number(it.customScale) || 1) - 0.2);
      btnRs.onclick = () => applyScale(1.0);
      btnLg.onclick = () => applyScale((Number(it.customScale) || 1) + 0.2);
      szRow.append(szLbl, btnSm, btnRs, btnLg);
      container.appendChild(szRow);
    }

    // Custom sign text button
    const signBtn = document.createElement('button');
    signBtn.type = 'button';
    signBtn.className = 'mini-btn';
    signBtn.style.marginTop = '6px';
    signBtn.textContent = it.customSign ? `🪧 Sign: ${it.customSign}` : '🪧 Custom Sign';
    signBtn.onclick = () => {
      const txt = window.prompt('Enter custom sign text (leave blank to clear):', it.customSign || '');
      if (txt === null) return;
      it.customSign = txt.trim().slice(0, 24);
      signBtn.textContent = it.customSign ? `🪧 Sign: ${it.customSign}` : '🪧 Custom Sign';
      saveLocal();
      showToast('Sign text saved!');
    };
    container.appendChild(signBtn);
  }

  function applyBuildingMaterial(uid, matKey) {
    const mesh = itemMeshes.get(uid);
    if (!mesh) return;
    const presets = {
      standard: { roughness: 0.72, metalness: 0.08 },
      stone:    { roughness: 0.96, metalness: 0.02 },
      gloss:    { roughness: 0.18, metalness: 0.15 },
      metal:    { roughness: 0.30, metalness: 0.78 }
    };
    const p = presets[matKey] || presets.standard;
    mesh.traverse(obj => {
      if (obj.isMesh && obj.material && typeof obj.material.roughness === 'number') {
        obj.material.roughness = p.roughness;
        obj.material.metalness = p.metalness;
        obj.material.needsUpdate = true;
      }
    });
  }

  // ---------- VEHICLE GARAGE & CUSTOMIZATION ----------
  const VEHICLES = [
    { id: 'cruiser', name: 'City Cruiser', icon: '🚗', price: 0,     cruise: 12.5, max: 19.5, desc: 'Balanced everyday park & city car.' },
    { id: 'coupe',   name: 'Sport Coupe',  icon: '🏎️', price: 3500,  cruise: 16.0, max: 25.0, desc: 'Fast & sleek for visiting friends.' },
    { id: 'buggy',   name: 'Electric Buggy', icon: '🚙', price: 6000, cruise: 14.5, max: 22.5, desc: 'Quiet zero-emission park tourer.' },
    { id: 'limo',    name: 'VIP Limo',     icon: '🚘', price: 15000, cruise: 18.0, max: 28.0, desc: 'Prestige ride with top speed.' }
  ];
  const VEHICLE_COLORS = [
    { name: 'Teal', hex: '#0f766e' },
    { name: 'Crimson', hex: '#dc2626' },
    { name: 'Royal Blue', hex: '#2563eb' },
    { name: 'Gold', hex: '#d97706' },
    { name: 'Emerald', hex: '#059669' },
    { name: 'Midnight', hex: '#1e293b' }
  ];
  function getSelectedVehicleStats() {
    return VEHICLES.find(v => v.id === state.selectedVehicle) || VEHICLES[0];
  }
  function applyVehicleColor(hex) {
    if (!playerCar) return;
    playerCar.traverse(o => {
      if (o.isMesh && o.material && o.material.color && o.geometry && o.geometry.type === 'BoxGeometry') {
        const c = o.material.color;
        if (o.position.y > 0.3 && o.position.y < 1.15) c.set(hex);
      }
    });
  }
  function renderGarageModal() {
    const vBox = document.getElementById('garage-vehicles');
    const cBox = document.getElementById('garage-colors');
    if (!vBox || !cBox) return;
    vBox.innerHTML = '';
    const unlocked = Array.isArray(state.unlockedVehicles) ? state.unlockedVehicles : ['cruiser'];
    VEHICLES.forEach(v => {
      const owns = unlocked.includes(v.id);
      const active = state.selectedVehicle === v.id;
      const row = document.createElement('div');
      row.className = 'veh-row' + (active ? ' is-me' : '');
      row.innerHTML = `
        <div>
          <div style="font-weight:800;">${v.icon} ${v.name}${active ? ' ✓' : ''}</div>
          <div style="font-size:12px;color:#94a3b8;">${v.desc} · Top Speed ${v.max}</div>
        </div>
        <button class="mini-btn ${active ? 'green' : (owns ? 'blue' : '')}">${active ? 'Equipped' : (owns ? 'Select' : `Buy $${v.price.toLocaleString()}`)}</button>`;
      row.querySelector('button').onclick = () => {
        if (owns) {
          state.selectedVehicle = v.id;
          saveLocal();
          renderGarageModal();
          showToast(`Selected ${v.name}!`);
        } else if (state.money >= v.price) {
          state.money -= v.price;
          state.unlockedVehicles = [...unlocked, v.id];
          state.selectedVehicle = v.id;
          saveLocal();
          updateHUD();
          renderGarageModal();
          showToast(`Unlocked ${v.name}!`);
        } else {
          showToast(`Need $${v.price.toLocaleString()} to unlock ${v.name}.`);
        }
      };
      vBox.appendChild(row);
    });
    cBox.innerHTML = '';
    VEHICLE_COLORS.forEach(col => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch-btn' + (state.vehicleColor === col.hex ? ' active' : '');
      b.style.background = col.hex;
      b.title = col.name;
      b.onclick = () => {
        state.vehicleColor = col.hex;
        applyVehicleColor(col.hex);
        saveLocal();
        renderGarageModal();
        showToast(`Paint: ${col.name}`);
      };
      cBox.appendChild(b);
    });
  }

  // ---------- AI COMPETITORS, LEADERBOARD & ACHIEVEMENTS ----------
  function createDefaultAICompetitors() {
    return [
      { id: 'ai_sun', name: 'Sunburst Kingdom', rides: 3, shops: 2, visitors: 12, cash: 8500, profit: 420, rating: 48, price: 18 },
      { id: 'ai_aqua', name: 'AquaSplash World', rides: 2, shops: 2, visitors: 9,  cash: 9200, profit: 310, rating: 44, price: 16 },
      { id: 'ai_star', name: 'Starlight Thrills', rides: 4, shops: 1, visitors: 15, cash: 7800, profit: 510, rating: 52, price: 22 },
      { id: 'ai_dino', name: 'DinoLand Resort',  rides: 2, shops: 3, visitors: 11, cash: 10200, profit: 390, rating: 46, price: 15 }
    ];
  }
  if (!Array.isArray(state.aiCompetitors) || !state.aiCompetitors.length) {
    state.aiCompetitors = createDefaultAICompetitors();
  }
  let lbSort = 'score';
  let aiTickAccum = 0;
  function tickAICompetitors(dt) {
    aiTickAccum += dt;
    if (aiTickAccum < 5.0) return;
    aiTickAccum = 0;
    state.aiCompetitors.forEach(ai => {
      const targetVis = Math.max(4, Math.round(ai.rides * 4.5 + ai.shops * 2.5 + (ai.rating - 30) * 0.25 - Math.max(0, ai.price - 20) * 0.6));
      ai.visitors = Math.max(2, ai.visitors + Math.sign(targetVis - ai.visitors) * (Math.random() < 0.7 ? 1 : 0));
      const income = Math.round(ai.visitors * (ai.price * 0.35 + ai.rides * 1.6 + ai.shops * 1.2));
      const expenses = Math.round(ai.rides * 18 + ai.shops * 10);
      const net = income - expenses;
      ai.profit = Math.round(ai.profit * 0.8 + net * 0.8);
      ai.cash += net;
      if (ai.cash >= 5500 && Math.random() < 0.28) {
        if (ai.rides <= ai.shops + 1) ai.rides++;
        else ai.shops++;
        ai.cash -= 2400;
        ai.rating = Math.min(98, ai.rating + 3);
      } else {
        ai.rating = Math.max(30, Math.min(98, ai.rating + (net > 0 ? 0.4 : -0.3)));
      }
    });
    // Weekly competition cash reward every 7 days
    if (state.day >= (state.lastWeeklyRewardDay || 0) + 7) {
      state.lastWeeklyRewardDay = state.day;
      const rows = getLeaderboardRows('score');
      const myRank = rows.findIndex(r => r.isMe) + 1;
      const bonus = myRank === 1 ? 2500 : myRank === 2 ? 1200 : myRank === 3 ? 600 : 250;
      state.money += bonus;
      showToast(`🏆 Weekly Result: Rank #${myRank}! Earned $${bonus.toLocaleString()}!`);
      updateHUD();
      saveLocal();
    }
  }
  function getLeaderboardRows(sortBy = 'score') {
    const myProfit = Math.round((state.dailyIncome.tickets + state.dailyIncome.rides + state.dailyIncome.food + state.dailyIncome.shops) - (state.dailyExpenses.upkeep + state.dailyExpenses.salaries + (state.dailyExpenses.electricity || 0) + (state.dailyExpenses.cleaning || 0)));
    const rows = [
      {
        name: state.parkName || 'My Park',
        visitors: visitors.length,
        profit: myProfit,
        rating: Math.round(state.ratingScore || 10),
        rides: state.items.length,
        isMe: true
      },
      ...state.aiCompetitors.map(ai => ({
        name: ai.name,
        visitors: ai.visitors,
        profit: ai.profit,
        rating: Math.round(ai.rating),
        rides: ai.rides + ai.shops,
        isMe: false
      }))
    ];
    rows.forEach(r => { r.score = Math.round(r.visitors * 10 + r.rating * 5 + Math.max(0, r.profit) * 0.2); });
    rows.sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0));
    return rows;
  }

  const ACHIEVEMENTS = [
    { id: 'first_10',   label: 'Welcome Crowd',     desc: 'Host 10+ visitors',          reward: 1000, check: () => visitors.length >= 10 },
    { id: 'build_10',   label: 'Park Builder',      desc: 'Place 10+ buildings/rides',  reward: 1500, check: () => state.items.length >= 10 },
    { id: 'rich_25k',   label: 'Rising Tycoon',     desc: 'Reach $25,000 cash',         reward: 2000, check: () => state.money >= 25000 },
    { id: 'star_50',    label: 'Guest Favorite',    desc: 'Reach rating score 50+',     reward: 2500, check: () => (state.ratingScore || 0) >= 50 },
    { id: 'persuade_3', label: 'Master Persuader',  desc: 'Persuade 3+ visitors',       reward: 1200, check: () => (state.persuadedCount || 0) >= 3 },
    { id: 'rank_1',     label: 'Top Park Champion', desc: 'Hold #1 on Leaderboard',     reward: 3500, check: () => getLeaderboardRows('score')[0]?.isMe }
  ];
  function checkAchievements() {
    if (!Array.isArray(state.achievements)) state.achievements = [];
    ACHIEVEMENTS.forEach(a => {
      if (!state.achievements.includes(a.id) && a.check()) {
        state.achievements.push(a.id);
        state.money += a.reward;
        showToast(`🎖️ Trophy Unlocked: ${a.label} (+$${a.reward.toLocaleString()})`);
        saveLocal();
      }
    });
  }
  function renderCompeteModal() {
    const info = document.getElementById('compete-week-info');
    const lb = document.getElementById('compete-leaderboard');
    const ach = document.getElementById('compete-achievements');
    if (!lb || !ach) return;
    const daysLeft = Math.max(1, 7 - (state.day - (state.lastWeeklyRewardDay || 0)));
    if (info) info.textContent = `Weekly Competition · Day ${state.day} · Rewards in ${daysLeft} day(s) (#1 wins $2,500)`;
    const rows = getLeaderboardRows(lbSort);
    lb.innerHTML = '';
    rows.forEach((r, idx) => {
      const div = document.createElement('div');
      div.className = 'lb-row' + (r.isMe ? ' is-me' : '');
      div.innerHTML = `
        <div>
          <div style="font-weight:800;">#${idx + 1} ${escapeHtml(r.name)}${r.isMe ? ' (YOU)' : ''}</div>
          <div style="font-size:12px;color:#94a3b8;">👥 ${r.visitors} · 💰 $${r.profit} · ⭐ ${r.rating} · 🎡 ${r.rides}</div>
        </div>
        <div style="font-weight:900;color:#fde047;">${r.score} pts</div>`;
      lb.appendChild(div);
    });
    ach.innerHTML = '';
    const unlocked = Array.isArray(state.achievements) ? state.achievements : [];
    ACHIEVEMENTS.forEach(a => {
      const done = unlocked.includes(a.id);
      const row = document.createElement('div');
      row.className = 'ach-row';
      row.innerHTML = `<div><strong>${done ? '🏆' : '🔒'} ${a.label}</strong><div style="font-size:11px;color:#94a3b8;">${a.desc}</div></div><span style="color:${done ? '#4ade80' : '#94a3b8'};font-weight:800;">+$${a.reward.toLocaleString()}</span>`;
      ach.appendChild(row);
    });
  }

  // ---------- VISITOR INTERACTION & PERSUASION ----------
  const VISITOR_GROUPS = ['Family', 'Teenager', 'Couple', 'Child', 'Friend Group'];
  const VISITOR_PREFS = ['Roller Coasters', 'Water Rides', 'Food & Cafes', 'Family Rides', 'Gift Shops'];
  let activeTalkVisitor = null;

  function ensureVisitorProfile(v) {
    if (!v.profile) {
      v.profile = {
        name: ['Alex', 'Maya', 'Omar', 'Lina', 'Noah', 'Sara', 'Leo', 'Zara'][Math.floor(Math.random() * 8)],
        group: VISITOR_GROUPS[Math.floor(Math.random() * VISITOR_GROUPS.length)],
        pref: VISITOR_PREFS[Math.floor(Math.random() * VISITOR_PREFS.length)],
        budget: 45 + Math.floor(Math.random() * 140),
        persuaded: false
      };
    }
    return v.profile;
  }

  function findNearestVisitor(maxDist = 6.5) {
    let best = null, bestD = maxDist;
    for (let i = 0; i < visitors.length; i++) {
      const v = visitors[i];
      if (!v || !v.mesh) continue;
      const d = Math.hypot(v.mesh.position.x - playerState.x, v.mesh.position.z - playerState.z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  function updateNearbyVisitorPrompt() {
    const btn = document.getElementById('btn-talk-visitor');
    if (!btn) return;
    const near = (!state.driving && !playerRideSession) ? findNearestVisitor(6.5) : null;
    btn.style.display = near ? 'block' : 'none';
    btn._targetVisitor = near;
  }

  function openVisitorTalkModal(v) {
    activeTalkVisitor = v;
    const prof = ensureVisitorProfile(v);
    const pEl = document.getElementById('visitor-talk-profile');
    const rEl = document.getElementById('visitor-talk-response');
    const oEl = document.getElementById('visitor-talk-options');
    if (!pEl || !rEl || !oEl) return;
    pEl.innerHTML = `<strong>${prof.name}</strong> · ${prof.group}<div style="font-size:12px;color:#94a3b8;margin-top:4px;">Loves: ${prof.pref} · Budget: $${prof.budget}</div>`;
    rEl.textContent = prof.persuaded ? `"Thanks again! I'm already heading to enjoy ${state.parkName}!"` : `"Hey there! Looking for a fun park to visit today."`;
    const offers = [
      { label: '🎤 Pitch Park Highlights (Free)', cost: 0, base: 0.35 + Math.min(0.4, (state.ratingScore || 10) / 150) + Math.min(0.2, state.items.length * 0.02), bonusCash: 0 },
      { label: '🏷️ Offer 25% Discount Coupon (-$15)', cost: 15, base: 0.65, bonusCash: 10 },
      { label: '🎟️ Offer Free Entry Ticket (-$35)', cost: 35, base: 0.88, bonusCash: 25 },
      { label: '👑 VIP Promo Pack (-$60)', cost: 60, base: 0.98, bonusCash: 60 }
    ];
    oEl.innerHTML = '';
    offers.forEach(off => {
      const b = document.createElement('button');
      b.className = 'talk-opt-btn';
      b.textContent = off.label;
      b.onclick = () => {
        if (prof.persuaded) { rEl.textContent = `"I'm already sold! See you at the rides!"`; return; }
        if (state.money < off.cost) { rEl.textContent = `Not enough cash ($${off.cost} needed).`; return; }
        state.money -= off.cost;
        updateHUD();
        if (Math.random() <= off.base) {
          prof.persuaded = true;
          prof.budget += off.bonusCash;
          state.persuadedCount = (state.persuadedCount || 0) + 1;
          // Direct this REAL 3D visitor straight to the park entrance!
          if (!state.isOpen) { state.isOpen = true; state.parkStatus = 'open'; }
          v.state = 'entering';
          v.targetX = (Math.random() - 0.5) * 3;
          v.targetZ = state.parkHalf - 4;
          rEl.textContent = `"Deal! ${state.parkName} sounds awesome — I'm heading inside now!"`;
          showToast(`🤝 ${prof.name} accepted and is heading into your park!`);
          saveLocal();
        } else {
          rEl.textContent = `"Hmm, maybe later! Try a better offer or add more rides."`;
        }
      };
      oEl.appendChild(b);
    });
    document.getElementById('modal-visitor-talk').classList.add('show');
  }

  // ---------- WIRE NEW MENU & MODAL BUTTONS ----------
  const btnNewGame = document.getElementById('btn-menu-new-game');
  const btnCreatePark = document.getElementById('btn-menu-create-park');
  const btnMenuSaves = document.getElementById('btn-menu-saves');
  const btnMenuSettings = document.getElementById('btn-menu-settings');
  const btnConfirmNew = document.getElementById('btn-confirm-new-park');
  const btnSavesCreate = document.getElementById('btn-saves-create-new');
  const btnCompete = document.getElementById('btn-compete');
  const btnGarage = document.getElementById('btn-garage');
  const btnTalk = document.getElementById('btn-talk-visitor');

  if (btnNewGame) btnNewGame.onclick = () => document.getElementById('modal-new-park').classList.add('show');
  if (btnCreatePark) btnCreatePark.onclick = () => document.getElementById('modal-new-park').classList.add('show');
  if (btnSavesCreate) btnSavesCreate.onclick = () => { document.getElementById('modal-saves').classList.remove('show'); document.getElementById('modal-new-park').classList.add('show'); };
  if (btnMenuSaves) btnMenuSaves.onclick = () => { renderSavesModal(); document.getElementById('modal-saves').classList.add('show'); };
  if (btnMenuSettings) btnMenuSettings.onclick = () => document.getElementById('modal-settings').classList.add('show');
  if (btnConfirmNew) btnConfirmNew.onclick = () => {
    const name = document.getElementById('new-park-name').value.trim() || 'Grand Vista Park';
    const mapTheme = document.getElementById('new-park-map').value || 'sunny';
    createFreshPark({ name, mapTheme, budget: Cat.STARTING_MONEY });
  };
  if (btnCompete) btnCompete.onclick = () => { renderCompeteModal(); document.getElementById('modal-compete').classList.add('show'); };
  document.querySelectorAll('[data-lb-sort]').forEach(b => {
    b.onclick = () => {
      lbSort = b.getAttribute('data-lb-sort') || 'score';
      document.querySelectorAll('[data-lb-sort]').forEach(x => x.classList.toggle('blue', x === b));
      renderCompeteModal();
    };
  });
  if (btnGarage) btnGarage.onclick = () => { renderGarageModal(); document.getElementById('modal-garage').classList.add('show'); };
  if (btnTalk) btnTalk.onclick = () => {
    const target = btnTalk._targetVisitor || findNearestVisitor(7.5);
    if (target) openVisitorTalkModal(target);
  };


  // ---------- SEASONAL EVENTS, WEATHER & 3D FIREWORKS ----------
  let rainPoints = null;
  const activeBursts = [];

  function ensureRainSystem() {
    if (rainPoints) return rainPoints;
    const count = isLowEndDevice ? 60 : (isTouchLite ? 140 : 320);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 120;
      pos[i * 3 + 1] = Math.random() * 40;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.35, transparent: true, opacity: 0.65 });
    rainPoints = new THREE.Points(geo, mat);
    rainPoints.visible = false;
    scene.add(rainPoints);
    return rainPoints;
  }

  function applyWeatherMode(mode) {
    state.weather = mode === 'rain' ? 'rain' : 'clear';
    const rp = ensureRainSystem();
    rp.visible = state.weather === 'rain';
  }

  function launchFireworksShow() {
    if (state.money < 150) return showToast('Need $150 to launch fireworks!');
    state.money -= 150;
    updateHUD();
    const palette = [0xfacc15, 0xfb7185, 0x38bdf8, 0x4ade80, 0xc084fc];
    for (let b = 0; b < 3; b++) {
      const count = isLowEndDevice ? 12 : (isTouchLite ? 24 : 44);
      const pos = new Float32Array(count * 3);
      const vel = [];
      const ox = (Math.random() - 0.5) * 28;
      const oy = 18 + Math.random() * 14;
      const oz = (Math.random() - 0.5) * 20;
      for (let i = 0; i < count; i++) {
        pos[i * 3] = ox; pos[i * 3 + 1] = oy; pos[i * 3 + 2] = oz;
        const a = Math.random() * Math.PI * 2;
        const p = Math.random() * Math.PI - Math.PI / 2;
        const spd = 6 + Math.random() * 8;
        vel.push(Math.cos(a) * Math.cos(p) * spd, Math.sin(p) * spd, Math.sin(a) * Math.cos(p) * spd);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color: palette[(b + Math.floor(Math.random() * palette.length)) % palette.length], size: 0.7, transparent: true, opacity: 1 });
      const pts = new THREE.Points(geo, mat);
      scene.add(pts);
      activeBursts.push({ pts, geo, mat, vel, life: 1.8 });
    }
    state.marketingBonus = (state.marketingBonus || 0) + 3;
    if (typeof ParkAudio !== 'undefined') ParkAudio.sfx('build');
    saveLocal();
    showToast('🎆 Fireworks launched! (+3 Reputation boost)');
  }

  function updateWeatherAndFireworks(dt) {
    if (rainPoints && rainPoints.visible) {
      const arr = rainPoints.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 22 * dt;
        if (arr[i + 1] < 0) arr[i + 1] = 38;
      }
      rainPoints.geometry.attributes.position.needsUpdate = true;
    }
    for (let bi = activeBursts.length - 1; bi >= 0; bi--) {
      const b = activeBursts[bi];
      b.life -= dt;
      if (b.life <= 0) {
        scene.remove(b.pts);
        b.geo.dispose();
        b.mat.dispose();
        activeBursts.splice(bi, 1);
        continue;
      }
      const arr = b.geo.attributes.position.array;
      for (let i = 0; i < b.vel.length; i += 3) {
        b.vel[i + 1] -= 6.5 * dt;
        arr[i] += b.vel[i] * dt;
        arr[i + 1] += b.vel[i + 1] * dt;
        arr[i + 2] += b.vel[i + 2] * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.mat.opacity = Math.max(0, b.life / 1.8);
    }
  }

  // ---------- MARKETING & ADVERTISING SYSTEM + 3D CITY BILLBOARDS ----------
  const AD_AGENCIES = [
    { id: 'local',   name: 'Sunburst Local Media',  costMult: 1.0,  effMult: 1.0  },
    { id: 'metro',   name: 'MetroReach Agency',     costMult: 1.35, effMult: 1.35 },
    { id: 'premier', name: 'Starlight Global Ads',  costMult: 1.75, effMult: 1.75 }
  ];
  const AD_CAMPAIGNS = [
    { id: 'entrance_signs',      label: 'Park Entrance Ads',           cost: 250,  days: 3, boost: 0.12, rep: 6,  expectedPerDay: 5,  zone: 'entrance' },
    { id: 'roadside_billboards', label: 'Roadside Billboards',         cost: 650,  days: 5, boost: 0.22, rep: 12, expectedPerDay: 9,  zone: 'roadside' },
    { id: 'highway_signs',       label: 'City Street & Highway Signs', cost: 1100, days: 7, boost: 0.30, rep: 18, expectedPerDay: 13, zone: 'highway'  },
    { id: 'social_media',        label: 'Social Media Campaign',       cost: 450,  days: 4, boost: 0.18, rep: 10, expectedPerDay: 8,  zone: 'digital'  },
    { id: 'tv_radio',            label: 'TV & Radio Advertising',      cost: 1900, days: 6, boost: 0.40, rep: 24, expectedPerDay: 18, zone: 'broadcast'},
    { id: 'event_promo',         label: 'Special Event Promotion',     cost: 1400, days: 5, boost: 0.35, rep: 22, expectedPerDay: 15, zone: 'event'    }
  ];
  let selectedAdAgencyId = 'local';
  let selectedAdCampaignId = 'roadside_billboards';
  const cityBillboards = []; // { group, screenMat, zone }

  function getActiveMarketingBoost() {
    const camps = Array.isArray(state.marketingCampaigns) ? state.marketingCampaigns : [];
    let boost = 0;
    let rep = 0;
    camps.forEach(c => {
      if ((c.remainingDays || 0) > 0) {
        boost += (c.boost || 0) * (c.level || 1);
        rep += (c.rep || 0) * (c.level || 1);
      }
    });
    if (state.adSlotContracts && typeof state.adSlotContracts === 'object') {
      Object.values(state.adSlotContracts).forEach(c => {
        if (c && c.status === 'active' && c.role === 'agency' && (c.remainingDays || 0) > 0) {
          boost += (c.boost || 0.12);
          rep += (c.rep || 8);
        }
      });
    }
    return {
      arrivalMult: Math.min(2.2, 1 + boost),
      repBonus: Math.min(45, Math.round(rep)),
      activeCount: camps.filter(c => (c.remainingDays || 0) > 0).length
    };
  }

  function recordAdVisitorArrival(ticketFee) {
    const camps = Array.isArray(state.marketingCampaigns) ? state.marketingCampaigns.filter(c => (c.remainingDays || 0) > 0) : [];
    if (!camps.length) return;
    // Attribute arrival to an active campaign weighted by its boost
    const totalW = camps.reduce((s, c) => s + (c.boost || 0.1) * (c.level || 1), 0);
    let r = Math.random() * (totalW + 0.5);
    for (const c of camps) {
      r -= (c.boost || 0.1) * (c.level || 1);
      if (r <= 0) {
        c.actualVisitors = (c.actualVisitors || 0) + 1;
        c.revenueGenerated = (c.revenueGenerated || 0) + Math.max(0, ticketFee || 0) + 14;
        return;
      }
    }
  }

  function createBillboardTexture(title, subtitle, active, accentColor) {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (active) {
      const grad = ctx.createLinearGradient(0, 0, 512, 256);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, accentColor || '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, 496, 240);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NOW OPEN • VISIT TODAY!', 256, 62);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(String(title || 'Grand Vista Park').slice(0, 22), 256, 136);
      ctx.fillStyle = '#bae6fd';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(String(subtitle || 'THRILLS • RIDES • FUN').slice(0, 32), 256, 198);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 512, 256);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, 492, 236);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('AD SPACE AVAILABLE', 256, 118);
      ctx.fillStyle = '#64748b';
      ctx.font = '20px sans-serif';
      ctx.fillText('Launch a Marketing Campaign', 256, 162);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  const AD_SPONSOR_COMPANIES = [
    { id: 'fizzpop',       name: 'FizzPop Drinks',       role: 'sponsor', tagline: 'REFRESHING FIZZ ALL DAY!',  color: '#e11d48', basePrice: 950,  days: 5, boost: 0,    rep: 4,  minMult: 1.0, maxMult: 1.24 },
    { id: 'sunbank',       name: 'SunBank Finance',      role: 'sponsor', tagline: 'SMART SAVINGS • SUNBANK',   color: '#0284c7', basePrice: 1650, days: 7, boost: 0,    rep: 6,  minMult: 1.0, maxMult: 1.22 },
    { id: 'turboev',       name: 'TurboEV Motors',       role: 'sponsor', tagline: 'DRIVE ELECTRIC • TURBOEV',  color: '#059669', basePrice: 2400, days: 7, boost: 0,    rep: 8,  minMult: 1.0, maxMult: 1.20 },
    { id: 'local_ads',     name: 'Sunburst Local Media', role: 'agency',  tagline: 'NOW OPEN • VISIT TODAY!',   color: '#d97706', basePrice: 450,  days: 4, boost: 0.18, rep: 10, minMult: 0.74, maxMult: 1.0 },
    { id: 'metro_ads',     name: 'MetroReach Agency',    role: 'agency',  tagline: 'BEST RIDES IN THE CITY!',   color: '#7c3aed', basePrice: 900,  days: 5, boost: 0.28, rep: 16, minMult: 0.76, maxMult: 1.0 },
    { id: 'starlight_ads', name: 'Starlight Global Ads', role: 'agency',  tagline: 'MUST-SEE THEME PARK!',      color: '#0f766e', basePrice: 1600, days: 7, boost: 0.42, rep: 24, minMult: 0.78, maxMult: 1.0 }
  ];
  const AD_SLOTS = [
    { id: 'entrance_west', name: 'Entrance West Billboard',   zone: 'entrance', x: -14, y: 0, z: 72,   ry: 0.25,  isBanner: false },
    { id: 'entrance_east', name: 'Entrance East Billboard',   zone: 'entrance', x:  14, y: 0, z: 72,   ry: -0.25, isBanner: false },
    { id: 'roadside_west', name: 'Street West Billboard',     zone: 'roadside', x: -30, y: 0, z: 82,   ry: 0.12,  isBanner: false },
    { id: 'roadside_east', name: 'Street East Billboard',     zone: 'roadside', x:  30, y: 0, z: 82,   ry: -0.12, isBanner: false },
    { id: 'highway_west',  name: 'Highway West Giant Sign',   zone: 'highway',  x: -56, y: 0, z: 84,   ry: 0.18,  isBanner: false },
    { id: 'highway_east',  name: 'Highway East Giant Sign',   zone: 'highway',  x:  56, y: 0, z: 84,   ry: -0.18, isBanner: false },
    { id: 'fence_west',    name: 'Park Fence Banner (West)',  zone: 'fence',    x: -11, y: 0, z: 20.6, ry: 0,     isBanner: true  },
    { id: 'fence_east',    name: 'Park Fence Banner (East)',  zone: 'fence',    x:  11, y: 0, z: 20.6, ry: 0,     isBanner: true  }
  ];

  function isAdSpotClear(cx, cz, clearance, parkHalf, isBanner) {
    // Keep fence banners strictly OUTSIDE the south boundary; keep billboards outside all building footprints
    if (!isBanner && Math.abs(cx) < parkHalf + 1.5 && cz < parkHalf + 3.5 && cz > -parkHalf - 3.5) {
      return false;
    }
    // Keep main entrance gate corridor wide open for visitors
    if (Math.abs(cx) < 8.5 && cz > parkHalf - 4 && cz < parkHalf + 14) {
      return false;
    }
    const items = Array.isArray(state.items) ? state.items : [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const def = Cat.getItem(it.id);
      const sx = (def && def.size ? def.size[0] : 4) * 0.5;
      const sz = (def && def.size ? def.size[1] : 4) * 0.5;
      if (Math.abs(cx - it.x) < sx + clearance && Math.abs(cz - it.z) < sz + clearance) {
        return false;
      }
    }
    return true;
  }

  function findClearAdSpot(targetX, targetZ, clearance, parkHalf, isBanner, pushSignX) {
    if (isAdSpotClear(targetX, targetZ, clearance, parkHalf, isBanner)) {
      return { x: targetX, z: targetZ };
    }
    const dirX = pushSignX || (targetX < 0 ? -1 : 1);
    for (let ring = 1; ring <= 14; ring++) {
      const step = ring * 3.5;
      const candidates = [
        { x: targetX + dirX * step, z: targetZ },
        { x: targetX, z: targetZ + step },
        { x: targetX + dirX * step, z: targetZ + step * 0.6 },
        { x: targetX - dirX * step * 0.5, z: targetZ + step }
      ];
      for (const c of candidates) {
        if (isAdSpotClear(c.x, c.z, clearance, parkHalf, isBanner)) {
          return c;
        }
      }
    }
    // Guaranteed safe fallback outside south-east/south-west perimeter
    return { x: dirX * (parkHalf + clearance + 6), z: Math.max(targetZ, parkHalf + clearance + 6) };
  }

  function repositionAdBillboardsForLand(halfOverride) {
    const parkHalf = Math.max(20, Number(halfOverride || state.parkHalf || (LAND_EXPANSIONS[state.expansionLevel || 0]?.half) || 20));
    const slotGoals = {
      fence_west:    { x: -Math.max(11, Math.round(parkHalf * 0.44)), z: parkHalf + 1.0,                                 ry: 0,     clear: 2.6, isBanner: true,  dir: -1 },
      fence_east:    { x:  Math.max(11, Math.round(parkHalf * 0.44)), z: parkHalf + 1.0,                                 ry: 0,     clear: 2.6, isBanner: true,  dir:  1 },
      entrance_west: { x: -Math.max(14, Math.round(parkHalf * 0.46)), z: Math.max(parkHalf + 11, 72),                    ry: 0.25,  clear: 5.5, isBanner: false, dir: -1 },
      entrance_east: { x:  Math.max(14, Math.round(parkHalf * 0.46)), z: Math.max(parkHalf + 11, 72),                    ry: -0.25, clear: 5.5, isBanner: false, dir:  1 },
      roadside_west: { x: -Math.max(30, Math.round(parkHalf * 0.85)), z: Math.max(parkHalf + 18, CITY_AVENUE_Z - 4),     ry: 0.12,  clear: 5.5, isBanner: false, dir: -1 },
      roadside_east: { x:  Math.max(30, Math.round(parkHalf * 0.85)), z: Math.max(parkHalf + 18, CITY_AVENUE_Z - 4),     ry: -0.12, clear: 5.5, isBanner: false, dir:  1 },
      highway_west:  { x: -Math.max(56, Math.round(parkHalf * 1.15)), z: Math.max(parkHalf + 22, CITY_AVENUE_Z - 2),     ry: 0.18,  clear: 6.0, isBanner: false, dir: -1 },
      highway_east:  { x:  Math.max(56, Math.round(parkHalf * 1.15)), z: Math.max(parkHalf + 22, CITY_AVENUE_Z - 2),     ry: -0.18, clear: 6.0, isBanner: false, dir:  1 }
    };
    const placed = [];
    AD_SLOTS.forEach(sp => {
      const g = slotGoals[sp.id];
      if (!g) return;
      let pos = findClearAdSpot(g.x, g.z, g.clear, parkHalf, g.isBanner, g.dir);
      // Avoid stacking two billboards on top of each other
      for (let k = 0; k < 6; k++) {
        const clash = placed.some(p => Math.hypot(p.x - pos.x, p.z - pos.z) < (g.isBanner ? 7.2 : 10.5));
        if (!clash) break;
        pos = { x: pos.x + g.dir * 8.5, z: pos.z + 2.5 };
      }
      placed.push(pos);
      sp.x = Math.round(pos.x * 10) / 10;
      sp.z = Math.round(pos.z * 10) / 10;
      sp.ry = g.ry;
      const bb = cityBillboards.find(b => b.id === sp.id);
      if (bb && bb.group) {
        bb.group.position.set(sp.x, 0, sp.z);
        bb.group.rotation.y = sp.ry;
      }
    });
  }

  function initCityBillboards() {
    if (cityBillboards.length > 0) return;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 });
    AD_SLOTS.forEach(sp => {
      const grp = new THREE.Group();
      grp.position.set(sp.x, sp.y || 0, sp.z);
      grp.rotation.y = sp.ry;
      grp.userData.adSlotId = sp.id;
      const screenMat = new THREE.MeshBasicMaterial({ map: createBillboardTexture('', '', false) });
      if (sp.isBanner) {
        const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 6), poleMat);
        p1.position.set(-3.2, 1.6, 0);
        const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.2, 6), poleMat);
        p2.position.set(3.2, 1.6, 0);
        const board = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.2), frameMat);
        board.position.set(0, 2.3, 0);
        const front = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.9), screenMat);
        front.position.set(0, 2.3, 0.12);
        const back = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.9), screenMat);
        back.position.set(0, 2.3, -0.12);
        back.rotation.y = Math.PI;
        grp.add(p1, p2, board, front, back);
      } else {
        const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 6.2, 8), poleMat);
        p1.position.set(-2.4, 3.1, 0);
        const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 6.2, 8), poleMat);
        p2.position.set(2.4, 3.1, 0);
        const board = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.9, 0.45), frameMat);
        board.position.set(0, 7.6, 0);
        const front = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 4.4), screenMat);
        front.position.set(0, 7.6, 0.25);
        const back = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 4.4), screenMat);
        back.position.set(0, 7.6, -0.25);
        back.rotation.y = Math.PI;
        grp.add(p1, p2, board, front, back);
      }
      grp.traverse(obj => { obj.userData = obj.userData || {}; obj.userData.adSlotId = sp.id; });
      scene.add(grp);
      cityBillboards.push({ id: sp.id, group: grp, screenMat, zone: sp.zone, isBanner: sp.isBanner });
    });
  }

  function updateCityBillboards() {
    if (!cityBillboards.length) initCityBillboards();
    const slotMap = (state.adSlotContracts && typeof state.adSlotContracts === 'object') ? state.adSlotContracts : {};
    const camps = Array.isArray(state.marketingCampaigns) ? state.marketingCampaigns.filter(c => (c.remainingDays || 0) > 0) : [];
    const zoneColors = { entrance: '#059669', roadside: '#0284c7', highway: '#7c3aed', digital: '#db2777', broadcast: '#d97706', event: '#dc2626', fence: '#0ea5e9' };
    cityBillboards.forEach(bb => {
      const slotDeal = slotMap[bb.id];
      let title = '', sub = '', active = false, color = '';
      if (slotDeal && slotDeal.status === 'active') {
        active = true;
        title = slotDeal.role === 'sponsor' ? slotDeal.companyName : (state.parkName || 'Grand Vista Park');
        sub = slotDeal.tagline || (slotDeal.role === 'sponsor' ? 'OFFICIAL PARK SPONSOR' : 'OPEN NOW • VISIT TODAY!');
        color = slotDeal.color || zoneColors[bb.zone] || '#0284c7';
      } else {
        const matched = camps.find(c => c.zone === bb.zone) || camps.find(c => c.zone === 'broadcast' || c.zone === 'event') || null;
        if (matched) {
          active = true;
          title = state.parkName || 'Grand Vista Park';
          sub = matched.label.toUpperCase();
          color = zoneColors[matched.zone] || '#0284c7';
        }
      }
      const texKey = `${active ? 1 : 0}|${title}|${sub}|${color}`;
      if (bb._lastTexKey === texKey) return; // Skip redundant GPU texture upload!
      bb._lastTexKey = texKey;
      const oldMap = bb.screenMat.map;
      bb.screenMat.map = createBillboardTexture(title, sub, active, color);
      bb.screenMat.needsUpdate = true;
      if (oldMap && oldMap.dispose) oldMap.dispose();
    });
  }

  // ---------- INTERACTIVE SPONSORSHIP, NEGOTIATION & PAYMENT MODAL ----------
  let adsModalTab = 'slots';
  let activeAdSlotId = 'entrance_west';
  let activeAdDraft = null; // { slotId, companyId, role, companyName, tagline, color, originalPrice, currentPrice, offerInput, days, boost, rep, status, round, log }

  function startAdDraft(slotId, companyId) {
    const comp = AD_SPONSOR_COMPANIES.find(c => c.id === companyId) || AD_SPONSOR_COMPANIES[0];
    const slot = AD_SLOTS.find(s => s.id === slotId) || AD_SLOTS[0];
    activeAdSlotId = slot.id;
    activeAdDraft = {
      slotId: slot.id,
      slotName: slot.name,
      companyId: comp.id,
      companyName: comp.name,
      role: comp.role,
      tagline: comp.tagline,
      color: comp.color,
      originalPrice: comp.basePrice,
      currentPrice: comp.basePrice,
      offerInput: comp.role === 'agency' ? Math.round(comp.basePrice * 0.85) : Math.round(comp.basePrice * 1.12),
      days: comp.days,
      boost: comp.boost,
      rep: comp.rep,
      minMult: comp.minMult,
      maxMult: comp.maxMult,
      status: 'pending', // 'pending' | 'negotiating' | 'accepted' | 'rejected' | 'paid' | 'active'
      round: 0,
      log: [`Initial offer from ${comp.name}: $${comp.basePrice.toLocaleString()} (${comp.days} days).`]
    };
  }

  function submitAdNegotiation(offerAmt) {
    if (!activeAdDraft) return;
    const d = activeAdDraft;
    const offer = Math.max(50, Math.round(Number(offerAmt) || d.offerInput || d.currentPrice));
    d.round += 1;
    if (d.role === 'agency') {
      const floor = Math.round(d.originalPrice * d.minMult);
      if (offer >= floor) {
        d.currentPrice = offer;
        d.status = 'accepted';
        d.log.push(`Round ${d.round}: You offered $${offer.toLocaleString()} — ACCEPTED! Click "Pay Now" to activate.`);
      } else if (offer < Math.round(d.originalPrice * 0.5) || d.round >= 3) {
        d.status = 'rejected';
        d.log.push(`Round ${d.round}: Offer $${offer.toLocaleString()} was too low — REJECTED.`);
      } else {
        const counter = Math.round((d.currentPrice + Math.max(offer, floor)) / 2);
        d.currentPrice = counter;
        d.offerInput = counter;
        d.status = 'negotiating';
        d.log.push(`Round ${d.round}: You offered $${offer.toLocaleString()}. Counter-offer: $${counter.toLocaleString()}.`);
      }
    } else {
      const ceil = Math.round(d.originalPrice * d.maxMult);
      if (offer <= ceil) {
        d.currentPrice = offer;
        d.status = 'accepted';
        d.log.push(`Round ${d.round}: You asked $${offer.toLocaleString()} — ACCEPTED! Click "Activate Deal" to start earning.`);
      } else if (offer > Math.round(d.originalPrice * 1.6) || d.round >= 3) {
        d.status = 'rejected';
        d.log.push(`Round ${d.round}: Ask $${offer.toLocaleString()} exceeded budget — REJECTED.`);
      } else {
        const counter = Math.round((d.currentPrice + Math.min(offer, ceil)) / 2);
        d.currentPrice = counter;
        d.offerInput = counter;
        d.status = 'negotiating';
        d.log.push(`Round ${d.round}: You asked $${offer.toLocaleString()}. Counter-offer: $${counter.toLocaleString()}.`);
      }
    }
  }

  function completeAcceptedAdDeal() {
    if (!activeAdDraft || activeAdDraft.status !== 'accepted') return false;
    const d = activeAdDraft;
    if (!state.adSlotContracts || typeof state.adSlotContracts !== 'object') state.adSlotContracts = {};
    if (!Array.isArray(state.adTransactions)) state.adTransactions = [];
    if (d.role === 'agency') {
      if (state.money < d.currentPrice) {
        showToast(`Need $${d.currentPrice.toLocaleString()} in-game money to pay!`);
        return false;
      }
      state.money -= d.currentPrice;
      state.adTransactions.push({ ts: Date.now(), day: state.day, type: 'expense', label: `${d.companyName} (${d.slotName})`, amount: d.currentPrice });
    } else {
      const advance = Math.round(d.currentPrice * 0.2);
      state.money += advance;
      state.adTransactions.push({ ts: Date.now(), day: state.day, type: 'income', label: `${d.companyName} Advance (${d.slotName})`, amount: advance });
    }
    const dailyPayout = d.role === 'sponsor' ? Math.round((d.currentPrice * 0.8) / d.days) : 0;
    state.adSlotContracts[d.slotId] = {
      slotId: d.slotId,
      slotName: d.slotName,
      companyId: d.companyId,
      companyName: d.companyName,
      role: d.role,
      tagline: d.tagline,
      color: d.color,
      originalPrice: d.originalPrice,
      finalPrice: d.currentPrice,
      dailyPayout,
      durationDays: d.days,
      remainingDays: d.days,
      boost: d.boost,
      rep: d.rep,
      status: 'active'
    };
    d.status = 'active';
    d.log.push(d.role === 'agency'
      ? `Paid $${d.currentPrice.toLocaleString()} (in-game). Ad is now ACTIVE on ${d.slotName}!`
      : `Deal signed! Received 20% advance. Sponsor ad is now ACTIVE (+$${dailyPayout}/day)!`);
    updateCityBillboards();
    saveLocal();
    updateHUD();
    showToast(d.role === 'agency' ? `✅ Ad live on ${d.slotName}!` : `💼 Sponsor live on ${d.slotName}!`);
    return true;
  }

  function renderAdsModal() {
    const body = document.getElementById('ads-modal-body');
    if (!body) return;
    document.querySelectorAll('[data-ad-tab]').forEach(b => {
      b.classList.toggle('blue', b.getAttribute('data-ad-tab') === adsModalTab);
    });
    const slotMap = (state.adSlotContracts && typeof state.adSlotContracts === 'object') ? state.adSlotContracts : {};

    if (adsModalTab === 'slots') {
      body.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;">
        ${AD_SLOTS.map(sp => {
          const active = slotMap[sp.id];
          const badge = active ? `<span style="color:#4ade80;font-weight:700;">ACTIVE</span>` : `<span style="color:#94a3b8;">EMPTY</span>`;
          return `<div class="panel-box" style="padding:10px;border:1px solid ${sp.id===activeAdSlotId?'#38bdf8':'rgba(148,163,184,0.2)'};">
            <div style="display:flex;justify-content:space-between;font-size:12px;"><strong>${sp.name}</strong>${badge}</div>
            <div style="font-size:11px;color:#cbd5e1;margin:5px 0;">${active ? `${escapeHtml(active.companyName)} • ${active.remainingDays}d left${active.role==='sponsor'?' • +$'+active.dailyPayout+'/d':''}` : 'No ad placed yet. Tap to choose a company.'}</div>
            <button class="mini-btn blue" data-pick-slot="${sp.id}" style="width:100%;min-height:44px;font-size:13px;">${active ? 'Manage Spot' : 'Place Ad / Sponsor'}</button>
          </div>`;
        }).join('')}
      </div>`;
      body.querySelectorAll('[data-pick-slot]').forEach(b => b.onclick = () => {
        activeAdSlotId = b.getAttribute('data-pick-slot');
        adsModalTab = 'deal';
        if (!activeAdDraft || activeAdDraft.slotId !== activeAdSlotId) {
          startAdDraft(activeAdSlotId, AD_SPONSOR_COMPANIES[0].id);
        }
        renderAdsModal();
      });
      return;
    }

    if (adsModalTab === 'ledger') {
      const txs = Array.isArray(state.adTransactions) ? [...state.adTransactions].reverse() : [];
      const income = txs.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount || 0), 0);
      const expense = txs.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0);
      const net = income - expense;
      body.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px;">
          <div class="panel-box"><div class="label">Ad Income</div><div class="val" style="color:#4ade80;">+$${income.toLocaleString()}</div></div>
          <div class="panel-box"><div class="label">Ad Spend</div><div class="val" style="color:#f87171;">-$${expense.toLocaleString()}</div></div>
          <div class="panel-box"><div class="label">Net Profit</div><div class="val" style="color:${net>=0?'#4ade80':'#f87171'};">${net>=0?'+':''}$${net.toLocaleString()}</div></div>
        </div>
        <div class="panel-box">
          <div class="label" style="margin-bottom:6px;">Deals &amp; Payment History</div>
          ${txs.length ? txs.slice(0, 30).map(t => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.15);font-size:12px;">
            <span>Day ${t.day || 1}: ${escapeHtml(t.label)}</span>
            <strong style="color:${t.type==='income'?'#4ade80':'#f87171'};">${t.type==='income'?'+':'-'}$${(t.amount||0).toLocaleString()}</strong>
          </div>`).join('') : '<div style="font-size:12px;color:#94a3b8;">No transactions recorded yet.</div>'}
        </div>`;
      return;
    }

    // DEAL & NEGOTIATE TAB
    const slot = AD_SLOTS.find(s => s.id === activeAdSlotId) || AD_SLOTS[0];
    const existing = slotMap[slot.id];
    if (!activeAdDraft || activeAdDraft.slotId !== slot.id) {
      startAdDraft(slot.id, existing ? existing.companyId : AD_SPONSOR_COMPANIES[0].id);
    }
    const d = activeAdDraft;
    const statusLabels = { pending: 'Pending', negotiating: 'Negotiating', accepted: 'Accepted', rejected: 'Rejected', paid: 'Paid', active: 'Active' };
    const statusColors = { pending: '#facc15', negotiating: '#38bdf8', accepted: '#4ade80', rejected: '#f87171', paid: '#22d3ee', active: '#4ade80' };
    const isAgency = d.role === 'agency';
    body.innerHTML = `
      <div class="panel-box" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <div><div class="label">Selected Spot</div><strong>${slot.name}</strong></div>
          <div style="text-align:right;"><div class="label">Your Balance</div><strong style="color:#4ade80;">$${Math.round(state.money).toLocaleString()}</strong></div>
        </div>
        ${existing ? `<div style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.35);font-size:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span>Live: <strong>${escapeHtml(existing.companyName)}</strong> • Holder: <strong>${escapeHtml(existing.holderName || state.parkName)}</strong> • Bid: <strong>$${(existing.finalPrice||0).toLocaleString()}</strong> (${existing.remainingDays}d left)</span>
            <button class="mini-btn red" id="btn-ad-remove-slot" style="min-height:40px;">Remove Ad</button>
          </div>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center;">
            <input type="number" class="input-field" id="inp-ad-outbid" value="${Math.max((existing.finalPrice||0)+200, Math.round((existing.finalPrice||0)*1.1))}" style="flex:1;min-width:110px;min-height:42px;font-size:14px;" />
            <button type="button" class="mini-btn green" id="btn-ad-outbid" style="min-height:42px;font-size:13px;">🏆 Place Higher Bid</button>
          </div>
        </div>` : ''}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
        ${AD_SPONSOR_COMPANIES.map(c => `<button type="button" class="mini-btn ${c.id===d.companyId?'blue':''}" data-pick-comp="${c.id}" style="min-height:48px;text-align:left;padding:6px 10px;line-height:1.25;">
          <div style="font-size:12px;font-weight:700;">${c.role==='sponsor'?'💼':'📣'} ${c.name}</div>
          <div style="font-size:10px;opacity:0.85;">${c.role==='sponsor'?'Pays you +$'+c.basePrice:'Cost $'+c.basePrice} • ${c.days}d</div>
        </button>`).join('')}
      </div>
      <div class="panel-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong>${escapeHtml(d.companyName)}</strong>
          <span style="padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(15,23,42,0.8);color:${statusColors[d.status]||'#fff'};border:1px solid ${statusColors[d.status]||'#64748b'};">${statusLabels[d.status]||d.status}</span>
        </div>
        <div style="font-size:12px;color:#cbd5e1;display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px;">
          <div>Original Price: <strong>$${d.originalPrice.toLocaleString()}</strong></div>
          <div>Current Terms: <strong style="color:#fde047;">$${d.currentPrice.toLocaleString()}</strong></div>
          <div>Duration: <strong>${d.days} days</strong></div>
          <div>${isAgency ? `Expected Boost: <strong>+${Math.round(d.boost*100)}% guests</strong>` : `Expected Payout: <strong style="color:#4ade80;">+$${Math.round(d.currentPrice/d.days)}/day</strong>`}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          <button type="button" class="mini-btn" id="btn-ad-step-down" style="min-height:44px;min-width:52px;">-5%</button>
          <input type="number" class="input-field" id="inp-ad-offer" value="${d.offerInput}" style="flex:1;min-width:110px;min-height:44px;font-size:15px;" />
          <button type="button" class="mini-btn" id="btn-ad-step-up" style="min-height:44px;min-width:52px;">+5%</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:8px;">
          <button type="button" class="mini-btn green" id="btn-ad-accept" style="min-height:46px;font-size:13px;" ${(d.status==='active'||d.status==='rejected')?'disabled':''}>✅ Accept</button>
          <button type="button" class="mini-btn blue" id="btn-ad-negotiate" style="min-height:46px;font-size:13px;" ${(d.status==='accepted'||d.status==='active'||d.status==='rejected')?'disabled':''}>🤝 Negotiate</button>
          <button type="button" class="mini-btn red" id="btn-ad-reject" style="min-height:46px;font-size:13px;">✕ Reject</button>
        </div>
        ${d.status === 'accepted' ? `<button type="button" class="act-btn place" id="btn-ad-pay-now" style="width:100%;min-height:50px;font-size:15px;margin-bottom:8px;">${isAgency ? `💳 Pay Now ($${d.currentPrice.toLocaleString()} In-Game)` : `✍️ Activate Sponsor Deal (+$${d.currentPrice.toLocaleString()})`}</button>` : ''}
        <div style="background:rgba(15,23,42,0.65);border-radius:8px;padding:8px;max-height:110px;overflow:auto;font-size:11px;color:#cbd5e1;">
          ${d.log.map(line => `<div style="margin-bottom:3px;">• ${escapeHtml(line)}</div>`).join('')}
        </div>
      </div>`;

    const outbidBtn = body.querySelector('#btn-ad-outbid');
    if (outbidBtn) outbidBtn.onclick = () => {
      const inpOb = body.querySelector('#inp-ad-outbid');
      if (placeCompetitiveAdBid(slot.id, inpOb ? Number(inpOb.value) : 0)) renderAdsModal();
    };
    const rmBtn = body.querySelector('#btn-ad-remove-slot');
    if (rmBtn) rmBtn.onclick = () => { delete state.adSlotContracts[slot.id]; updateCityBillboards(); saveLocal(); renderAdsModal(); showToast('Ad removed from spot.'); };
    body.querySelectorAll('[data-pick-comp]').forEach(b => b.onclick = () => { startAdDraft(slot.id, b.getAttribute('data-pick-comp')); renderAdsModal(); });
    const inp = body.querySelector('#inp-ad-offer');
    if (inp) inp.onchange = () => { d.offerInput = Math.max(50, Math.round(Number(inp.value) || d.currentPrice)); };
    const dn = body.querySelector('#btn-ad-step-down');
    if (dn) dn.onclick = () => { d.offerInput = Math.max(50, Math.round(d.offerInput * 0.95)); renderAdsModal(); };
    const up = body.querySelector('#btn-ad-step-up');
    if (up) up.onclick = () => { d.offerInput = Math.max(50, Math.round(d.offerInput * 1.05)); renderAdsModal(); };
    const acc = body.querySelector('#btn-ad-accept');
    if (acc) acc.onclick = () => { d.status = 'accepted'; d.log.push(`You accepted $${d.currentPrice.toLocaleString()}. No money deducted until you press Pay Now!`); renderAdsModal(); };
    const neg = body.querySelector('#btn-ad-negotiate');
    if (neg) neg.onclick = () => { const v = inp ? Number(inp.value) : d.offerInput; submitAdNegotiation(v); renderAdsModal(); };
    const rej = body.querySelector('#btn-ad-reject');
    if (rej) rej.onclick = () => { startAdDraft(slot.id, d.companyId); renderAdsModal(); showToast('Offer rejected. No money deducted.'); };
    const pay = body.querySelector('#btn-ad-pay-now');
    if (pay) pay.onclick = () => { if (completeAcceptedAdDeal()) renderAdsModal(); };
  }

  function placeCompetitiveAdBid(slotId, bidAmount) {
    const slot = AD_SLOTS.find(s => s.id === slotId) || AD_SLOTS[0];
    if (!state.adSlotContracts || typeof state.adSlotContracts !== 'object') state.adSlotContracts = {};
    const cur = state.adSlotContracts[slot.id];
    const minReq = cur ? Math.max((cur.finalPrice || 0) + 200, Math.round((cur.finalPrice || 0) * 1.1)) : 200;
    const bid = Math.round(Number(bidAmount) || 0);
    if (bid < minReq) {
      showToast(`Bid must be at least $${minReq.toLocaleString()} to outbid!`);
      return false;
    }
    if (state.money < bid) {
      showToast(`Need $${bid.toLocaleString()} in-game money to place this bid!`);
      return false;
    }
    const prevName = cur ? (cur.holderName || 'Previous Holder') : '';
    state.money -= bid;
    if (!Array.isArray(state.adTransactions)) state.adTransactions = [];
    state.adTransactions.push({ ts: Date.now(), day: state.day, type: 'expense', label: `Competitive Bid: ${slot.name}`, amount: bid });
    const nextContract = {
      slotId: slot.id,
      slotName: slot.name,
      companyId: cur ? cur.companyId : 'local_ads',
      companyName: cur ? cur.companyName : (state.parkName || 'Grand Vista Park'),
      role: cur ? cur.role : 'agency',
      holderId: state.playerId,
      holderName: state.parkName || 'Grand Vista Park',
      tagline: cur ? cur.tagline : 'OFFICIAL SPONSOR',
      color: cur ? cur.color : '#059669',
      originalPrice: cur ? cur.originalPrice : bid,
      finalPrice: bid,
      dailyPayout: cur && cur.role === 'sponsor' ? Math.round((bid * 0.8) / Math.max(1, cur.durationDays || 5)) : 0,
      durationDays: cur ? (cur.durationDays || 5) : 5,
      remainingDays: cur ? Math.max(3, cur.durationDays || 5) : 5,
      boost: cur ? (cur.boost || 0.2) : 0.2,
      rep: cur ? (cur.rep || 12) : 12,
      status: 'active'
    };
    state.adSlotContracts[slot.id] = nextContract;
    if (socket && socket.connected && roomInfo) {
      socket.emit('ad:bid', {
        slotId: slot.id,
        bidAmount: bid,
        companyName: nextContract.companyName,
        holderName: nextContract.holderName,
        holderId: state.playerId,
        tagline: nextContract.tagline,
        color: nextContract.color,
        days: nextContract.durationDays
      });
    }
    updateCityBillboards();
    saveLocal();
    updateHUD();
    showToast(prevName ? `🏆 You outbid ${prevName} on ${slot.name} ($${bid.toLocaleString()})!` : `✅ Won ${slot.name} for $${bid.toLocaleString()}!`);
    return true;
  }

  function openAdsModal(slotId, tab) {
    if (slotId) activeAdSlotId = slotId;
    if (tab) adsModalTab = tab;
    renderAdsModal();
    const m = document.getElementById('modal-ads');
    if (m) m.classList.add('show');
  }

  const btnAdsHud = document.getElementById('btn-ads');
  if (btnAdsHud) btnAdsHud.onclick = () => openAdsModal(activeAdSlotId, 'slots');
  document.querySelectorAll('[data-ad-tab]').forEach(b => b.onclick = () => {
    adsModalTab = b.getAttribute('data-ad-tab') || 'slots';
    renderAdsModal();
  });

  // Initialize city billboards immediately so they are always visible in the 3D world
  initCityBillboards();
  repositionAdBillboardsForLand(state.parkHalf);
  updateCityBillboards();

  // ---------- EVENTS, MARKETING, LOANS & CHARACTER PANEL ----------
  function renderManageExpansionPanel() {
    let box = document.getElementById('manage-expansion-panel');
    if (!box) {
      box = document.createElement('div');
      box.id = 'manage-expansion-panel';
      box.className = 'panel-box';
      box.style.marginTop = '12px';
      const pnl = document.getElementById('pnl-report');
      if (pnl && pnl.parentElement && pnl.parentElement.parentElement) {
        pnl.parentElement.parentElement.appendChild(box);
      } else {
        return;
      }
    }
    const seasons = [
      ['regular', 'Regular'], ['summer', 'Summer'], ['halloween', 'Halloween'],
      ['christmas', 'Christmas'], ['newyear', 'New Year']
    ];
    const agency = AD_AGENCIES.find(a => a.id === selectedAdAgencyId) || AD_AGENCIES[0];
    const campDef = AD_CAMPAIGNS.find(c => c.id === selectedAdCampaignId) || AD_CAMPAIGNS[0];
    const previewCost = Math.round(campDef.cost * agency.costMult);
    const previewExpected = Math.round(campDef.expectedPerDay * campDef.days * agency.effMult);
    const boostInfo = getActiveMarketingBoost();
    const activeContracts = Array.isArray(state.marketingCampaigns) ? state.marketingCampaigns : [];
    const contractsHtml = activeContracts.length ? activeContracts.map(c => {
      const actual = c.actualVisitors || 0;
      const rev = c.revenueGenerated || 0;
      const roi = c.cost > 0 ? Math.round(((rev - c.cost) / c.cost) * 100) : 0;
      const effPct = c.expectedVisitors > 0 ? Math.min(200, Math.round((actual / c.expectedVisitors) * 100)) : 0;
      const renewCost = Math.round(c.cost * 0.85);
      const upgCost = Math.round(c.cost * 0.65);
      return `<div style="border:1px solid rgba(148,163,184,0.25);border-radius:8px;padding:7px;margin-top:6px;background:rgba(15,23,42,0.55);font-size:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${escapeHtml(c.label)} (Lv.${c.level || 1})</strong>
          <span style="color:#38bdf8;">${c.remainingDays}/${c.durationDays} days left</span>
        </div>
        <div style="color:#94a3b8;font-size:11px;margin:2px 0;">${escapeHtml(c.agencyName)} • Cost: $${c.cost.toLocaleString()}</div>
        <div style="color:#e2e8f0;font-size:11px;">Expected: +${c.expectedVisitors} • Actual: <strong style="color:#4ade80;">+${actual}</strong> • Eff: ${effPct}% • ROI: <strong style="color:${roi>=0?'#4ade80':'#f87171'};">${roi>=0?'+':''}${roi}%</strong></div>
        <div style="display:flex;gap:4px;margin-top:5px;flex-wrap:wrap;">
          <button class="mini-btn" data-ad-renew="${c.uid}">Renew ($${renewCost})</button>
          <button class="mini-btn blue" data-ad-upg="${c.uid}">Upgrade ($${upgCost})</button>
          <button class="mini-btn red" data-ad-cancel="${c.uid}">Cancel</button>
        </div>
      </div>`;
    }).join('') : '<div style="font-size:11px;color:#94a3b8;margin-top:4px;">No active ad contracts. Sign one to light up city billboards!</div>';

    box.innerHTML = `
      <div class="label" style="margin-bottom:6px;">🎉 Seasonal Events &amp; Weather</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        ${seasons.map(([k, lbl]) => `<button class="mini-btn ${(state.seasonEvent||'regular')===k?'blue':''}" data-season="${k}">${lbl}</button>`).join('')}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        <button class="mini-btn ${(state.weather||'clear')==='clear'?'blue':''}" data-weather="clear">☀️ Clear</button>
        <button class="mini-btn ${state.weather==='rain'?'blue':''}" data-weather="rain">🌧️ Rain</button>
        <button class="mini-btn green" id="btn-launch-fireworks">🎆 Fireworks ($150)</button>
      </div>
      <div class="label" style="margin-bottom:6px;">📣 Marketing &amp; Advertising (Boost: ${boostInfo.arrivalMult.toFixed(2)}× • Rep +${boostInfo.repBonus + (state.marketingBonus || 0)})</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">
        <select class="input-field" id="sel-ad-agency" style="font-size:12px;padding:6px;">
          ${AD_AGENCIES.map(a => `<option value="${a.id}" ${a.id===selectedAdAgencyId?'selected':''}>${a.name} (${a.effMult}×)</option>`).join('')}
        </select>
        <select class="input-field" id="sel-ad-campaign" style="font-size:12px;padding:6px;">
          ${AD_CAMPAIGNS.map(c => `<option value="${c.id}" ${c.id===selectedAdCampaignId?'selected':''}>${c.label}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;font-size:11px;color:#cbd5e1;">
        <span>Cost: <strong>$${previewCost.toLocaleString()}</strong> • ${campDef.days} days • Est. +${previewExpected} guests</span>
        <button class="mini-btn green" id="btn-sign-ad-contract">Sign Contract</button>
      </div>
      <div style="margin-bottom:10px;">${contractsHtml}</div>
      <div class="label" style="margin-bottom:6px;">🏦 Bank Loan (Owed: $${Math.round(state.loanBalance||0).toLocaleString()})</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button class="mini-btn" data-loan="5000:450">Borrow $5K</button>
        <button class="mini-btn" data-loan="15000:1250">Borrow $15K</button>
        ${(state.loanBalance||0) > 0 ? `<button class="mini-btn red" id="btn-pay-loan">Pay Off ($${Math.round(state.loanBalance).toLocaleString()})</button>` : ''}
      </div>
    `;
    box.querySelectorAll('[data-season]').forEach(b => b.onclick = () => {
      state.seasonEvent = b.getAttribute('data-season');
      const mapMood = { halloween: 'desert', christmas: 'alpine', newyear: 'alpine', summer: 'coastal', regular: state.mapTheme || 'sunny' };
      if (typeof applyMapTheme === 'function') applyMapTheme(mapMood[state.seasonEvent] || state.mapTheme);
      saveLocal();
      renderManageExpansionPanel();
      showToast(`Event active: ${state.seasonEvent}`);
    });
    box.querySelectorAll('[data-weather]').forEach(b => b.onclick = () => {
      applyWeatherMode(b.getAttribute('data-weather'));
      saveLocal();
      renderManageExpansionPanel();
    });
    const fwBtn = box.querySelector('#btn-launch-fireworks');
    if (fwBtn) fwBtn.onclick = launchFireworksShow;

    const selAg = box.querySelector('#sel-ad-agency');
    if (selAg) selAg.onchange = () => { selectedAdAgencyId = selAg.value; renderManageExpansionPanel(); };
    const selCp = box.querySelector('#sel-ad-campaign');
    if (selCp) selCp.onchange = () => { selectedAdCampaignId = selCp.value; renderManageExpansionPanel(); };
    const signBtn = box.querySelector('#btn-sign-ad-contract');
    if (signBtn) signBtn.onclick = () => {
      const ag = AD_AGENCIES.find(a => a.id === selectedAdAgencyId) || AD_AGENCIES[0];
      const cp = AD_CAMPAIGNS.find(c => c.id === selectedAdCampaignId) || AD_CAMPAIGNS[0];
      const cost = Math.round(cp.cost * ag.costMult);
      if (state.money < cost) return showToast(`Need $${cost.toLocaleString()} for ${cp.label}.`);
      state.money -= cost;
      if (!Array.isArray(state.marketingCampaigns)) state.marketingCampaigns = [];
      state.marketingCampaigns.push({
        uid: 'ad_' + Date.now() + '_' + Math.floor(Math.random() * 999),
        id: cp.id,
        label: cp.label,
        zone: cp.zone,
        agencyName: ag.name,
        cost,
        level: 1,
        durationDays: cp.days,
        remainingDays: cp.days,
        boost: cp.boost * ag.effMult,
        rep: Math.round(cp.rep * ag.effMult),
        expectedVisitors: Math.round(cp.expectedPerDay * cp.days * ag.effMult),
        actualVisitors: 0,
        revenueGenerated: 0
      });
      updateCityBillboards();
      saveLocal();
      updateHUD();
      renderManageExpansionPanel();
      showToast(`📣 Signed ${cp.label} with ${ag.name}! Billboards updated.`);
    };
    box.querySelectorAll('[data-ad-renew]').forEach(b => b.onclick = () => {
      const c = (state.marketingCampaigns || []).find(x => x.uid === b.getAttribute('data-ad-renew'));
      if (!c) return;
      const cost = Math.round(c.cost * 0.85);
      if (state.money < cost) return showToast(`Need $${cost.toLocaleString()} to renew.`);
      state.money -= cost;
      c.remainingDays += c.durationDays;
      c.cost += cost;
      updateCityBillboards();
      saveLocal();
      updateHUD();
      renderManageExpansionPanel();
      showToast(`Renewed ${c.label} (+${c.durationDays} days)!`);
    });
    box.querySelectorAll('[data-ad-upg]').forEach(b => b.onclick = () => {
      const c = (state.marketingCampaigns || []).find(x => x.uid === b.getAttribute('data-ad-upg'));
      if (!c) return;
      if ((c.level || 1) >= 3) return showToast('Contract already at max level (Lv.3).');
      const cost = Math.round(c.cost * 0.65);
      if (state.money < cost) return showToast(`Need $${cost.toLocaleString()} to upgrade.`);
      state.money -= cost;
      c.level = (c.level || 1) + 1;
      c.remainingDays += 2;
      c.expectedVisitors = Math.round(c.expectedVisitors * 1.45);
      c.cost += cost;
      updateCityBillboards();
      saveLocal();
      updateHUD();
      renderManageExpansionPanel();
      showToast(`Upgraded ${c.label} to Lv.${c.level}!`);
    });
    box.querySelectorAll('[data-ad-cancel]').forEach(b => b.onclick = () => {
      const uid = b.getAttribute('data-ad-cancel');
      state.marketingCampaigns = (state.marketingCampaigns || []).filter(x => x.uid !== uid);
      updateCityBillboards();
      saveLocal();
      renderManageExpansionPanel();
      showToast('Ad contract cancelled.');
    });

    box.querySelectorAll('[data-loan]').forEach(b => b.onclick = () => {
      const [amt, pay] = b.getAttribute('data-loan').split(':').map(Number);
      if ((state.loanBalance || 0) >= 25000) return showToast('Maximum loan balance reached.');
      state.money += amt;
      state.loanBalance = (state.loanBalance || 0) + Math.round(amt * 1.1);
      state.loanPayment = Math.max(state.loanPayment || 0, pay);
      saveLocal();
      updateHUD();
      renderManageExpansionPanel();
      showToast(`🏦 Loan approved: +$${amt.toLocaleString()} (10% interest)`);
    });
    const payBtn = box.querySelector('#btn-pay-loan');
    if (payBtn) payBtn.onclick = () => {
      if (state.money < state.loanBalance) return showToast('Not enough cash to pay off loan.');
      state.money -= state.loanBalance;
      state.loanBalance = 0;
      state.loanPayment = 0;
      saveLocal();
      updateHUD();
      renderManageExpansionPanel();
      showToast('Loan paid off in full!');
    };
  }

  // Player character shirt color customization inside Settings modal
  (function injectCharacterColorPicker() {
    const m = document.querySelector('#modal-settings .modal-card');
    if (!m || document.getElementById('char-color-box')) return;
    const box = document.createElement('div');
    box.id = 'char-color-box';
    box.className = 'panel-box';
    box.style.marginTop = '10px';
    box.innerHTML = '<div class="label" style="margin-bottom:6px;">🧍 Player Character Outfit Color</div><div style="display:flex;gap:8px;flex-wrap:wrap;" id="char-color-swatches"></div>';
    const sw = box.querySelector('#char-color-swatches');
    ['#2563eb', '#dc2626', '#059669', '#7c3aed', '#d97706', '#0f172a'].forEach(hex => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (state.shirtColor === hex ? ' active' : '');
      btn.style.background = hex;
      btn.onclick = () => {
        state.shirtColor = hex;
        if (playerMesh && playerMesh.userData && playerMesh.userData.rig && playerMesh.userData.rig.torso && playerMesh.userData.rig.torso.material) {
          playerMesh.userData.rig.torso.material.color.set(hex);
        }
        sw.querySelectorAll('.swatch-btn').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        safeSet('gv_shirt_color', hex);
        if (typeof sendMoveNow === 'function') sendMoveNow();
        showToast('Character outfit updated!');
      };
      sw.appendChild(btn);
    });
    m.appendChild(box);
  })();

  // Start REAL asset preloading immediately while keeping the full-screen loading screen visible
  if (overlayEl) {
    overlayEl.classList.add('show');
    overlayEl.style.display = 'flex';
  }
  if (loadBox) loadBox.style.display = 'block';
  if (startBox) startBox.style.display = 'none';
  requestAnimationFrame(gatedLoop);
  runProgressivePreload().catch(() => {
    if (typeof window.__bootError === 'function') {
      window.__bootError('Unexpected error while initializing park assets. Tap Retry.');
    }
  });
})();
