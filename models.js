'use strict';

// Detailed semi-realistic procedural 3D models for characters, rides, buildings & scenery.
// Consistent scale: 1 unit = 1 meter. Human character ≈ 1.72m tall, facing +Z.
window.ParkModels = (function () {
  const T = window.ParkTextures;

  function std(color, roughness = 0.65, metalness = 0.08, extra = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  }

  function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true, receive = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  function addSign(parent, text, w, h, x, y, z, bg = '#1e293b', fg = '#fde047') {
    const mat = new THREE.MeshStandardMaterial({
      map: T.signTexture(text, bg, fg),
      roughness: 0.4,
      emissive: new THREE.Color(bg),
      emissiveIntensity: 0.12
    });
    const m = addMesh(parent, new THREE.BoxGeometry(w, h, 0.12), mat, x, y, z, 0, 0, 0, false, false);
    return m;
  }

  // ---------- HUMAN CHARACTER (Player, Visitors, Friends, Employees) ----------
  // Faces +Z locally. Coordinates: feet at y = 0, head top ≈ 1.72m.
  function createHuman(opts = {}) {
    const gender = opts.gender || (Math.random() > 0.5 ? 'male' : 'female');
    const skinTones = [0xf5d0b5, 0xe8bc98, 0xd49c74, 0xae724a, 0x7c4f31];
    const hairColors = [0x1c1917, 0x452c1e, 0x7c5333, 0xb88a44, 0x9a3412];
    const shirtColor = opts.shirtColor || (gender === 'female' ? '#ec4899' : '#2563eb');
    const pantsColor = opts.pantsColor || (gender === 'female' ? '#334155' : '#1e293b');
    const skin = opts.skinColor || skinTones[Math.floor(Math.random() * skinTones.length)];
    const hair = opts.hairColor || hairColors[Math.floor(Math.random() * hairColors.length)];

    const group = new THREE.Group();
    const skinMat = std(skin, 0.72, 0.02);
    const shirtMat = std(shirtColor, 0.78, 0.04);
    const pantsMat = std(pantsColor, 0.85, 0.02);
    const shoeMat = std(0x1f2937, 0.65, 0.08);
    const hairMat = std(hair, 0.82, 0.03);
    const whiteMat = std(0xf8fafc, 0.4, 0.0);
    const darkEye = std(0x0f172a, 0.25, 0.1);

    // Body root for slight bobbing during walk/run
    const body = new THREE.Group();
    group.add(body);

    // Hips / pelvis
    addMesh(body, new THREE.CylinderGeometry(0.145, 0.155, 0.18, 12), pantsMat, 0, 0.86, 0);

    // Torso (slightly tapered for natural proportions)
    const torsoTop = gender === 'female' ? 0.14 : 0.175;
    const torsoBot = gender === 'female' ? 0.12 : 0.14;
    addMesh(body, new THREE.CylinderGeometry(torsoTop, torsoBot, 0.48, 12), shirtMat, 0, 1.16, 0);

    // Neck
    addMesh(body, new THREE.CylinderGeometry(0.055, 0.06, 0.12, 10), skinMat, 0, 1.43, 0);

    // Head pivot
    const head = new THREE.Group();
    head.position.set(0, 1.56, 0);
    body.add(head);

    // Skull
    addMesh(head, new THREE.SphereGeometry(0.135, 16, 14), skinMat, 0, 0.0, 0);
    // Hair cap
    addMesh(head, new THREE.SphereGeometry(0.142, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat, 0, 0.02, -0.015);
    if (gender === 'female') {
      // Back hair length
      addMesh(head, new THREE.CylinderGeometry(0.11, 0.135, 0.22, 10), hairMat, 0, -0.08, -0.07);
    }
    // Optional cap/hat for employees or player
    if (opts.hatColor) {
      const hatMat = std(opts.hatColor, 0.6, 0.08);
      addMesh(head, new THREE.CylinderGeometry(0.14, 0.15, 0.08, 14), hatMat, 0, 0.1, 0);
      addMesh(head, new THREE.BoxGeometry(0.17, 0.025, 0.12), hatMat, 0, 0.07, 0.1);
    }

    // Face features on +Z side (so you can clearly see forward direction)
    addMesh(head, new THREE.SphereGeometry(0.019, 8, 8), whiteMat, -0.048, 0.02, 0.12, 0, 0, 0, false, false);
    addMesh(head, new THREE.SphereGeometry(0.019, 8, 8), whiteMat, 0.048, 0.02, 0.12, 0, 0, 0, false, false);
    addMesh(head, new THREE.SphereGeometry(0.011, 8, 8), darkEye, -0.048, 0.02, 0.135, 0, 0, 0, false, false);
    addMesh(head, new THREE.SphereGeometry(0.011, 8, 8), darkEye, 0.048, 0.02, 0.135, 0, 0, 0, false, false);
    // Nose
    addMesh(head, new THREE.SphereGeometry(0.015, 8, 8), skinMat, 0, -0.012, 0.134, 0, 0, 0, false, false);
    // Smile
    addMesh(head, new THREE.TorusGeometry(0.028, 0.006, 6, 12, Math.PI), std(0xb91c1c, 0.6, 0), 0, -0.045, 0.12, Math.PI, 0, 0, false, false);

    // Shoulder / Arm pivots (swing around X axis)
    function makeArm(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (torsoTop + 0.045), 1.35, 0);
      addMesh(pivot, new THREE.SphereGeometry(0.055, 10, 10), shirtMat, 0, 0, 0);
      addMesh(pivot, new THREE.CylinderGeometry(0.046, 0.04, 0.28, 10), shirtMat, 0, -0.15, 0);
      addMesh(pivot, new THREE.CylinderGeometry(0.036, 0.032, 0.25, 10), skinMat, 0, -0.4, 0);
      addMesh(pivot, new THREE.SphereGeometry(0.04, 10, 10), skinMat, 0, -0.54, 0);
      body.add(pivot);
      return pivot;
    }

    // Hip / Leg + Knee pivots (real 2-segment skeletal leg for realistic sitting & walking!)
    function makeLeg(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.088, 0.80, 0);
      // Thigh
      addMesh(pivot, new THREE.CylinderGeometry(0.068, 0.055, 0.36, 10), pantsMat, 0, -0.18, 0);
      // Knee pivot at bottom of thigh
      const knee = new THREE.Group();
      knee.position.set(0, -0.36, 0);
      // Calf / lower leg
      addMesh(knee, new THREE.CylinderGeometry(0.052, 0.044, 0.36, 10), pantsMat, 0, -0.18, 0);
      // Shoe extends toward +Z (forward!)
      addMesh(knee, new THREE.BoxGeometry(0.095, 0.075, 0.20), shoeMat, 0, -0.39, 0.045);
      pivot.add(knee);
      body.add(pivot);
      return { hip: pivot, knee };
    }

    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    const leftLegObj = makeLeg(-1);
    const rightLegObj = makeLeg(1);

    group.userData.rig = {
      body, head, leftArm, rightArm,
      leftLeg: leftLegObj.hip, rightLeg: rightLegObj.hip,
      leftKnee: leftLegObj.knee, rightKnee: rightLegObj.knee,
      phase: Math.random() * Math.PI * 2
    };
    return group;
  }

  // Coordinated forward walk / run / idle / sit animation
  // Positive rotation.x swings a downward-hanging limb BACKWARD (-Z); negative swings FORWARD (+Z).
  function animateHuman(mesh, speed, dt, isSitting = false) {
    const rig = mesh.userData.rig;
    if (!rig) return;

    if (isSitting) {
      rig.phase += dt * 1.4;
      const breath = Math.sin(rig.phase) * 0.012;
      // Hip pivot is at y=0.80 -> -0.26 places hips at y=0.54 (right on top of the 0.52m chair seat!)
      rig.body.position.y = -0.26 + breath;
      rig.body.rotation.x = -0.05;
      // Thighs forward, knees bent 90 deg downward so shoes rest naturally near the floor!
      rig.leftLeg.rotation.x = -Math.PI * 0.48;
      rig.rightLeg.rotation.x = -Math.PI * 0.48;
      if (rig.leftKnee) rig.leftKnee.rotation.x = Math.PI * 0.48;
      if (rig.rightKnee) rig.rightKnee.rotation.x = Math.PI * 0.48;
      rig.leftArm.rotation.x = -0.38;
      rig.rightArm.rotation.x = -0.38;
      rig.head.rotation.y = Math.sin(rig.phase * 0.45) * 0.14;
      return;
    }

    if (speed > 0.15) {
      const isRunning = speed > 5.0;
      const freq = isRunning ? 11.5 : 7.8;
      const legAmp = isRunning ? 0.78 : 0.48;
      const armAmp = isRunning ? 0.72 : 0.42;

      rig.phase += dt * freq * Math.min(1.4, Math.max(0.55, speed / (isRunning ? 7.5 : 4.2)));
      const s = Math.sin(rig.phase);
      const bob = Math.abs(Math.cos(rig.phase)) * (isRunning ? 0.06 : 0.032);

      rig.body.position.y = bob;
      // Coordinated opposite arm/leg swing
      rig.leftLeg.rotation.x = -s * legAmp;
      rig.rightLeg.rotation.x = s * legAmp;
      rig.leftArm.rotation.x = s * armAmp;
      rig.rightArm.rotation.x = -s * armAmp;
      rig.body.rotation.x = 0;
      if (rig.leftKnee) rig.leftKnee.rotation.x = Math.max(0, s) * (isRunning ? 0.55 : 0.28);
      if (rig.rightKnee) rig.rightKnee.rotation.x = Math.max(0, -s) * (isRunning ? 0.55 : 0.28);
      rig.head.rotation.y = Math.sin(rig.phase * 0.5) * 0.04;
    } else {
      // Smoothly return to idle standing
      const k = Math.min(1, dt * 10);
      rig.body.position.y += (0 - rig.body.position.y) * k;
      rig.body.rotation.x *= (1 - k);
      rig.leftLeg.rotation.x *= (1 - k);
      rig.rightLeg.rotation.x *= (1 - k);
      if (rig.leftKnee) rig.leftKnee.rotation.x *= (1 - k);
      if (rig.rightKnee) rig.rightKnee.rotation.x *= (1 - k);
      rig.leftArm.rotation.x *= (1 - k);
      rig.rightArm.rotation.x *= (1 - k);
      rig.head.rotation.y *= (1 - k);
    }
  }

  // ---------- EMOJI REACTION SPRITE ----------
  function createEmojiSprite(emoji = '🙂') {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.62, 0.62, 1);
    sprite.userData = { canvas: c, ctx, tex, currentEmoji: '' };
    updateEmojiSprite(sprite, emoji);
    return sprite;
  }

  function updateEmojiSprite(sprite, emoji) {
    if (!sprite || sprite.userData.currentEmoji === emoji) return;
    sprite.userData.currentEmoji = emoji;
    const { ctx, tex } = sprite.userData;
    ctx.clearRect(0, 0, 128, 128);
    // Soft white pill halo
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '72px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 64, 70);
    tex.needsUpdate = true;
  }

  function createNameTag(text, bg = 'rgba(15,23,42,0.78)', fg = '#ffffff') {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.beginPath();
    // Universal rounded rectangle (works on all Android WebViews, including older Tab A8)
    const rx = 12, ry = 10, rw = 232, rh = 44, rr = 22;
    ctx.moveTo(rx + rr, ry);
    ctx.lineTo(rx + rw - rr, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rr);
    ctx.lineTo(rx + rw, ry + rh - rr);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rr, ry + rh);
    ctx.lineTo(rx + rr, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rr);
    ctx.lineTo(rx, ry + rr);
    ctx.quadraticCurveTo(rx, ry, rx + rr, ry);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 16), 128, 33);
    const tex = new THREE.CanvasTexture(c);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sprite.scale.set(1.8, 0.45, 1);
    return sprite;
  }

  // ---------- BUILDING & RIDE MODEL BUILDERS ----------
  function buildModel(modelId) {
    const g = new THREE.Group();
    const anim = {}; // animated references stored on g.userData.anim

    switch (modelId) {
      case 'coaster_mini':
      case 'coaster_mega': {
        const isMega = modelId === 'coaster_mega';
        const rx = isMega ? 9.5 : 6.8;
        const rz = isMega ? 6.5 : 4.8;
        const h1 = isMega ? 11.5 : 7.0;
        const h2 = isMega ? 6.2 : 3.8;
        const railColor = isMega ? 0xef4444 : 0x0ea5e9;
        const pillarColor = isMega ? 0xf8fafc : 0xe2e8f0;

        // Concrete foundation pad
        addMesh(g, new THREE.BoxGeometry(isMega ? 21 : 15, 0.25, isMega ? 15 : 11), std(0x94a3b8, 0.9, 0.05), 0, 0.125, 0, 0, 0, 0, false, true);

        // Station house
        addMesh(g, new THREE.BoxGeometry(4.2, 2.2, 2.6), std(0xffffff, 0.65, 0.05, { map: T.plaster('#f1f5f9') }), -rx * 0.45, 1.3, rz * 0.72);
        addMesh(g, new THREE.ConeGeometry(3.2, 1.3, 4), std(railColor, 0.55, 0.1, { map: T.roofTiles(isMega ? '#991b1b' : '#0369a1') }), -rx * 0.45, 3.05, rz * 0.72, 0, Math.PI / 4, 0);
        addSign(g, isMega ? 'HYPER COASTER' : 'JUNIOR COASTER', 3.4, 0.7, -rx * 0.45, 2.4, rz * 0.72 + 1.35, '#0f172a', isMega ? '#fde047' : '#7dd3fc');

        // Smooth closed 3D roller coaster spline
        const pts = [
          new THREE.Vector3(-rx * 0.8, 1.6, rz * 0.72),
          new THREE.Vector3(-rx * 0.2, 1.6, rz * 0.72),
          new THREE.Vector3(rx * 0.45, h1 * 0.55, rz * 0.75),
          new THREE.Vector3(rx * 0.85, h1, rz * 0.2),
          new THREE.Vector3(rx * 0.72, h1 * 0.35, -rz * 0.7),
          new THREE.Vector3(0, h2, -rz * 0.85),
          new THREE.Vector3(-rx * 0.68, h1 * 0.72, -rz * 0.65),
          new THREE.Vector3(-rx * 0.92, h2 * 0.55, 0)
        ];
        const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
        const tubeGeo = new THREE.TubeGeometry(curve, isMega ? 96 : 72, 0.18, 8, true);
        addMesh(g, tubeGeo, std(railColor, 0.35, 0.65));

        // Parallel rail glow ribbon
        const railGeo2 = new THREE.TubeGeometry(curve, isMega ? 80 : 60, 0.08, 6, true);
        const rail2 = addMesh(g, railGeo2, std(0xfef08a, 0.3, 0.5, { emissive: 0xfacc15, emissiveIntensity: 0.2 }));
        rail2.position.y += 0.22;

        // Vertical steel support columns along curve
        const supMat = std(pillarColor, 0.45, 0.55);
        const numSupports = isMega ? 16 : 12;
        for (let i = 0; i < numSupports; i++) {
          const p = curve.getPointAt(i / numSupports);
          if (p.y > 0.6) {
            addMesh(g, new THREE.CylinderGeometry(0.11, 0.16, p.y, 8), supMat, p.x, p.y / 2, p.z);
          }
        }

        // Animated coaster train (3 linked cars)
        const train = [];
        const carMat = std(isMega ? 0xfacc15 : 0xf43f5e, 0.32, 0.45);
        for (let c = 0; c < 4; c++) {
          const car = new THREE.Group();
          addMesh(car, new THREE.BoxGeometry(0.95, 0.55, 1.4), carMat, 0, 0.35, 0);
          addMesh(car, new THREE.BoxGeometry(0.82, 0.26, 0.5), std(0x1e293b, 0.25, 0.6), 0, 0.58, 0.32);
          g.add(car);
          train.push(car);
        }
        anim.type = 'coaster';
        anim.curve = curve;
        anim.train = train;
        anim.t = 0;
        anim.speed = isMega ? 0.14 : 0.11;
        anim.seats = [];
        train.forEach(car => {
          anim.seats.push({ node: car, offset: [-0.22, 0.25, -0.1], rotY: 0 });
          anim.seats.push({ node: car, offset: [0.22, 0.25, -0.1], rotY: 0 });
        });
        break;
      }

      case 'ferris_wheel': {
        const radius = 5.4;
        const hubY = 6.9;

        // Base platform + fence
        addMesh(g, new THREE.CylinderGeometry(4.2, 4.6, 0.35, 16), std(0xe2e8f0, 0.78, 0.1), 0, 0.175, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.BoxGeometry(2.6, 2.2, 2.0), std(0xffffff, 0.65, 0.05, { map: T.brick('#94a3b8') }), 0, 1.2, 3.3);
        addSign(g, 'PANORAMA WHEEL', 3.4, 0.65, 0, 2.65, 4.35, '#1e3a8a', '#fde047');

        // A-frame twin steel supports
        const legMat = std(0xf8fafc, 0.4, 0.6);
        [-1.3, 1.3].forEach(side => {
          addMesh(g, new THREE.CylinderGeometry(0.14, 0.22, 8.2, 10), legMat, side, hubY / 2, -2.5, -0.35, 0, 0);
          addMesh(g, new THREE.CylinderGeometry(0.14, 0.22, 8.2, 10), legMat, side, hubY / 2, 2.5, 0.35, 0, 0);
        });

        // Rotating wheel group
        const wheel = new THREE.Group();
        wheel.position.set(0, hubY, 0);
        g.add(wheel);

        const rimMat = std(0x3b82f6, 0.35, 0.6, { emissive: 0x1d4ed8, emissiveIntensity: 0.2 });
        [-0.75, 0.75].forEach(xOff => {
          const rim = addMesh(wheel, new THREE.TorusGeometry(radius, 0.14, 10, 36), rimMat, xOff, 0, 0, 0, Math.PI / 2, 0);
          void rim;
        });

        // Hub axle
        addMesh(wheel, new THREE.CylinderGeometry(0.45, 0.45, 2.8, 16), std(0xfacc15, 0.35, 0.65), 0, 0, 0, 0, 0, Math.PI / 2);

        const cabins = [];
        const cabColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6, 0xec4899];
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const cy = Math.sin(ang) * radius;
          const cz = Math.cos(ang) * radius;

          // Spokes
          const spk = addMesh(wheel, new THREE.CylinderGeometry(0.055, 0.055, radius * 2, 6), legMat, 0, 0, 0, ang, 0, 0);
          void spk;

          // Cabin pivot stays upright as wheel turns
          const cabPivot = new THREE.Group();
          cabPivot.position.set(0, cy, cz);
          const cabMat = std(cabColors[i % cabColors.length], 0.4, 0.2);
          addMesh(cabPivot, new THREE.BoxGeometry(1.15, 1.0, 1.05), cabMat, 0, -0.65, 0);
          // Glass windows
          addMesh(cabPivot, new THREE.BoxGeometry(1.2, 0.42, 0.85), std(0xbae6fd, 0.15, 0.6, { transparent: true, opacity: 0.72 }), 0, -0.45, 0, 0, 0, 0, false, false);
          // Roof cap
          addMesh(cabPivot, new THREE.CylinderGeometry(0.75, 0.82, 0.18, 4), std(0xf8fafc, 0.4, 0.2), 0, -0.1, 0, 0, Math.PI / 4, 0);
          wheel.add(cabPivot);
          cabins.push(cabPivot);
        }

        anim.type = 'ferris';
        anim.wheel = wheel;
        anim.cabins = cabins;
        anim.seats = [];
        cabins.forEach(cab => {
          anim.seats.push({ node: cab, offset: [-0.24, -0.82, 0], rotY: Math.PI / 2 });
          anim.seats.push({ node: cab, offset: [ 0.24, -0.82, 0], rotY: Math.PI / 2 });
        });
        break;
      }

      case 'drop_tower': {
        addMesh(g, new THREE.CylinderGeometry(3.2, 3.5, 0.35, 16), std(0x64748b, 0.85, 0.1), 0, 0.175, 0, 0, 0, 0, false, true);
        // Lattice tower
        addMesh(g, new THREE.BoxGeometry(1.25, 17, 1.25), std(0xf8fafc, 0.35, 0.7), 0, 8.6, 0);
        for (let y = 1.5; y < 16.5; y += 2.0) {
          addMesh(g, new THREE.BoxGeometry(1.45, 0.18, 1.45), std(0xef4444, 0.4, 0.4), 0, y, 0);
        }
        // Beacon crown
        addMesh(g, new THREE.CylinderGeometry(1.2, 0.9, 0.9, 12), std(0xfacc15, 0.35, 0.5, { emissive: 0xf59e0b, emissiveIntensity: 0.35 }), 0, 17.5, 0);
        addSign(g, 'SKY DROP', 2.8, 0.65, 0, 2.2, 2.6, '#7f1d1d', '#fde047');

        // Moving gondola ring
        const gondola = new THREE.Group();
        gondola.position.y = 1.6;
        addMesh(gondola, new THREE.TorusGeometry(1.45, 0.25, 10, 16), std(0x2563eb, 0.35, 0.45), 0, 0, 0, Math.PI / 2, 0, 0);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          addMesh(gondola, new THREE.BoxGeometry(0.5, 0.7, 0.42), std(0xfef08a, 0.4, 0.2), Math.cos(a) * 1.48, 0.15, Math.sin(a) * 1.48, 0, -a + Math.PI / 2, 0);
        }
        g.add(gondola);
        anim.type = 'drop';
        anim.gondola = gondola;
        anim.t = 0;
        anim.seats = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          anim.seats.push({
            node: gondola,
            offset: [Math.cos(a) * 1.5, -0.05, Math.sin(a) * 1.5],
            rotY: -a + Math.PI / 2
          });
        }
        break;
      }

      case 'swing_ride': {
        addMesh(g, new THREE.CylinderGeometry(4.0, 4.3, 0.3, 20), std(0xd6d3d1, 0.85, 0.05), 0, 0.15, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.CylinderGeometry(0.65, 0.9, 5.2, 16), std(0xffffff, 0.5, 0.2, { map: T.plaster('#e0f2fe') }), 0, 2.75, 0);

        const crown = new THREE.Group();
        crown.position.y = 5.4;
        g.add(crown);
        addMesh(crown, new THREE.ConeGeometry(4.1, 1.8, 16), std(0xffffff, 0.45, 0.1, { map: T.awning('#e11d48', '#fef3c7') }), 0, 0.8, 0);
        addMesh(crown, new THREE.CylinderGeometry(4.1, 4.1, 0.32, 16), std(0xfacc15, 0.35, 0.4, { emissive: 0xd97706, emissiveIntensity: 0.2 }), 0, -0.08, 0);

        const swings = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const sw = new THREE.Group();
          sw.position.set(Math.cos(a) * 3.55, -0.2, Math.sin(a) * 3.55);
          addMesh(sw, new THREE.CylinderGeometry(0.025, 0.025, 3.2, 6), std(0x94a3b8, 0.3, 0.8), 0, -1.6, 0, 0, 0, 0, false, false);
          addMesh(sw, new THREE.BoxGeometry(0.52, 0.4, 0.48), std(i % 2 === 0 ? 0x2563eb : 0xec4899, 0.45, 0.15), 0, -3.2, 0);
          crown.add(sw);
          swings.push({ sw, a });
        }
        anim.type = 'swing';
        anim.crown = crown;
        anim.swings = swings;
        anim.seats = swings.map(({ sw, a }) => ({
          node: sw,
          offset: [0, -3.35, 0],
          rotY: -a + Math.PI / 2
        }));
        break;
      }

      case 'carousel': {
        addMesh(g, new THREE.CylinderGeometry(3.8, 4.0, 0.38, 20), std(0xfef3c7, 0.6, 0.1), 0, 0.19, 0, 0, 0, 0, false, true);
        const spinner = new THREE.Group();
        spinner.position.y = 0.38;
        g.add(spinner);

        addMesh(spinner, new THREE.CylinderGeometry(0.55, 0.65, 3.8, 16), std(0xfacc15, 0.35, 0.55), 0, 1.9, 0);
        addMesh(spinner, new THREE.ConeGeometry(4.0, 1.9, 16), std(0xffffff, 0.45, 0.1, { map: T.awning('#2563eb', '#fef9c3') }), 0, 4.6, 0);
        addMesh(spinner, new THREE.CylinderGeometry(3.95, 3.95, 0.28, 20), std(0xf59e0b, 0.35, 0.5, { emissive: 0xd97706, emissiveIntensity: 0.2 }), 0, 3.65, 0);

        const horses = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const x = Math.cos(a) * 2.55;
          const z = Math.sin(a) * 2.55;
          addMesh(spinner, new THREE.CylinderGeometry(0.04, 0.04, 3.6, 6), std(0xfacc15, 0.25, 0.8), x, 1.8, z);
          const horse = new THREE.Group();
          horse.position.set(x, 1.0, z);
          horse.rotation.y = -a;
          const hColor = i % 2 === 0 ? 0xffffff : 0xd97706;
          addMesh(horse, new THREE.BoxGeometry(0.45, 0.42, 0.95), std(hColor, 0.5, 0.08), 0, 0, 0);
          addMesh(horse, new THREE.BoxGeometry(0.26, 0.42, 0.3), std(hColor, 0.5, 0.08), 0, 0.28, 0.38, -0.45, 0, 0);
          addMesh(horse, new THREE.BoxGeometry(0.48, 0.12, 0.4), std(0xdc2626, 0.6, 0.1), 0, 0.22, -0.05);
          spinner.add(horse);
          horses.push({ horse, phase: i * 0.9 });
        }
        anim.type = 'carousel';
        anim.spinner = spinner;
        anim.horses = horses;
        anim.seats = horses.map(h => ({
          node: h.horse,
          offset: [0, 0.12, -0.05],
          rotY: 0
        }));
        break;
      }

      case 'bumper_cars': {
        addMesh(g, new THREE.BoxGeometry(9.6, 0.3, 7.6), std(0x334155, 0.4, 0.5), 0, 0.15, 0, 0, 0, 0, false, true);
        // Corner pillars & illuminated canopy
        const pMat = std(0xe2e8f0, 0.4, 0.5);
        [[-4.4, -3.4], [4.4, -3.4], [-4.4, 3.4], [4.4, 3.4]].forEach(([x, z]) => {
          addMesh(g, new THREE.CylinderGeometry(0.18, 0.22, 3.8, 10), pMat, x, 2.0, z);
        });
        addMesh(g, new THREE.BoxGeometry(9.8, 0.45, 7.8), std(0x4f46e5, 0.4, 0.3, { emissive: 0x312e81, emissiveIntensity: 0.25 }), 0, 4.0, 0);
        addSign(g, 'BUMPER ARENA', 3.6, 0.7, 0, 4.05, 3.96, '#1e1b4b', '#67e8f9');

        const cars = [];
        const cc = [0xef4444, 0x22c55e, 0xfacc15, 0x06b6d4, 0xf43f5e, 0xa855f7];
        for (let i = 0; i < 6; i++) {
          const car = new THREE.Group();
          addMesh(car, new THREE.TorusGeometry(0.55, 0.16, 8, 14), std(0x0f172a, 0.85, 0.1), 0, 0.28, 0, Math.PI / 2, 0, 0);
          addMesh(car, new THREE.BoxGeometry(0.95, 0.38, 1.15), std(cc[i], 0.3, 0.4), 0, 0.42, 0);
          addMesh(car, new THREE.CylinderGeometry(0.025, 0.025, 2.6, 6), std(0xcbd5e1, 0.3, 0.8), 0, 1.6, -0.38);
          g.add(car);
          cars.push({ car, phase: i * 1.1, rx: 3.1, rz: 2.1 });
        }
        anim.type = 'bumper';
        anim.cars = cars;
        anim.seats = cars.map(b => ({ node: b.car, offset: [0, 0.25, -0.05], rotY: 0 }));
        break;
      }

      case 'water_slide': {
        // Splash pool
        addMesh(g, new THREE.BoxGeometry(11.4, 0.35, 8.4), std(0xe2e8f0, 0.7, 0.1), 0, 0.175, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.BoxGeometry(10.6, 0.12, 7.6), std(0xffffff, 0.15, 0.15, { map: T.water(), transparent: true, opacity: 0.9 }), 0, 0.36, 0, 0, 0, 0, false, true);
        // Stair tower
        addMesh(g, new THREE.BoxGeometry(2.2, 6.2, 2.2), std(0x0284c7, 0.55, 0.15), -3.8, 3.2, -2.0);
        addMesh(g, new THREE.ConeGeometry(2.1, 1.3, 4), std(0xfacc15, 0.45, 0.1), -3.8, 6.95, -2.0, 0, Math.PI / 4, 0);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-3.2, 5.8, -1.8),
          new THREE.Vector3(-1.0, 4.9, 1.8),
          new THREE.Vector3(2.2, 3.6, 2.1),
          new THREE.Vector3(3.8, 2.2, -0.6),
          new THREE.Vector3(1.8, 0.95, -2.1),
          new THREE.Vector3(-0.6, 0.55, -0.2)
        ]);
        addMesh(g, new THREE.TubeGeometry(curve, 52, 0.55, 12, false), std(0x06b6d4, 0.22, 0.15));
        addSign(g, 'LAGOON SLIDE', 3.2, 0.65, -3.8, 6.0, -0.85, '#0369a1', '#fef08a');

        const raft = addMesh(g, new THREE.TorusGeometry(0.45, 0.16, 8, 12), std(0xfacc15, 0.4, 0.1), 0, 0, 0, Math.PI / 2, 0, 0);
        anim.type = 'slide';
        anim.curve = curve;
        anim.raft = raft;
        anim.t = 0;
        anim.seats = [
          { node: raft, offset: [0, -0.05,  0.0],  rotY: 0 },
          { node: raft, offset: [-0.22, -0.05, -0.35], rotY: 0 },
          { node: raft, offset: [ 0.22, -0.05, -0.35], rotY: 0 },
          { node: raft, offset: [0, -0.05,  0.42], rotY: 0 },
          { node: raft, offset: [-0.22, -0.05,  0.22], rotY: 0 },
          { node: raft, offset: [ 0.22, -0.05,  0.22], rotY: 0 }
        ];
        break;
      }

      case 'boat_ride': {
        // Lagoon basin + lush island
        addMesh(g, new THREE.BoxGeometry(11.4, 0.3, 9.4), std(0xd6d3d1, 0.85, 0.05), 0, 0.15, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.BoxGeometry(10.8, 0.14, 8.8), std(0xffffff, 0.12, 0.18, { map: T.water(), transparent: true, opacity: 0.92 }), 0, 0.32, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.CylinderGeometry(2.1, 2.6, 0.9, 14), std(0x65a30d, 0.9, 0), 0, 0.65, 0);
        // Little palm on island
        addMesh(g, new THREE.CylinderGeometry(0.14, 0.22, 2.8, 8), std(0x78350f, 0.9, 0), 0, 2.2, 0);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          addMesh(g, new THREE.BoxGeometry(0.4, 0.08, 1.8), std(0x16a34a, 0.8, 0), Math.cos(a) * 0.7, 3.6, Math.sin(a) * 0.7, 0.35, -a + Math.PI / 2, 0);
        }
        const boats = [];
        [0xf59e0b, 0xef4444, 0x3b82f6, 0x10b981].forEach((c, i) => {
          const boat = new THREE.Group();
          addMesh(boat, new THREE.BoxGeometry(1.1, 0.38, 2.1), std(c, 0.45, 0.1), 0, 0.48, 0);
          addMesh(boat, new THREE.BoxGeometry(0.85, 0.16, 1.3), std(0xfef3c7, 0.65, 0.05), 0, 0.68, 0);
          g.add(boat);
          boats.push({ boat, phase: i * ((Math.PI * 2) / 4) });
        });
        anim.type = 'boat';
        anim.boats = boats;
        anim.seats = [];
        boats.forEach(b => {
          anim.seats.push({ node: b.boat, offset: [0, 0.35, 0.35], rotY: 0 });
          anim.seats.push({ node: b.boat, offset: [0, 0.35, -0.35], rotY: 0 });
        });
        break;
      }

      case 'tea_cups': {
        addMesh(g, new THREE.CylinderGeometry(3.3, 3.5, 0.28, 20), std(0xfce7f3, 0.55, 0.1), 0, 0.14, 0, 0, 0, 0, false, true);
        const plate = new THREE.Group();
        plate.position.y = 0.28;
        g.add(plate);
        addMesh(plate, new THREE.CylinderGeometry(0.65, 0.85, 1.6, 12), std(0xf59e0b, 0.45, 0.25), 0, 0.8, 0);
        const cups = [];
        [0xec4899, 0x38bdf8, 0xfacc15, 0x4ade80, 0xc084fc, 0xfb7185].forEach((c, i) => {
          const a = (i / 6) * Math.PI * 2;
          const cup = new THREE.Group();
          cup.position.set(Math.cos(a) * 2.15, 0.0, Math.sin(a) * 2.15);
          addMesh(cup, new THREE.CylinderGeometry(0.68, 0.48, 0.72, 12), std(c, 0.35, 0.15), 0, 0.36, 0);
          addMesh(cup, new THREE.TorusGeometry(0.24, 0.06, 6, 10), std(c, 0.35, 0.15), 0.68, 0.42, 0);
          plate.add(cup);
          cups.push(cup);
        });
        anim.type = 'teacups';
        anim.plate = plate;
        anim.cups = cups;
        anim.seats = cups.map(cup => ({ node: cup, offset: [0, 0.08, 0], rotY: 0 }));
        break;
      }

      // ---------- COMPACT REALISTIC SHOPS, CAFÉS, RESTAURANTS, FACILITIES ----------
      case 'shop_gift':
      case 'shop_balloon':
      case 'cafe_coffee':
      case 'cafe_gelato':
      case 'restaurant_diner':
      case 'restaurant_pizza': {
        const cfg = {
          shop_gift: { w: 4.0, d: 3.0, h: 2.8, wall: T.plaster('#fef9c3'), roof: '#0284c7', awn: ['#0284c7', '#ffffff'], title: 'GIFT SHOP' },
          shop_balloon: { w: 2.6, d: 2.2, h: 2.4, wall: T.plaster('#fce7f3'), roof: '#db2777', awn: ['#ec4899', '#fef08a'], title: 'BALLOONS' },
          cafe_coffee: { w: 4.2, d: 3.2, h: 2.9, wall: T.brick('#8b5e3c'), roof: '#78350f', awn: ['#15803d', '#fef9c3'], title: 'COFFEE SHOP' },
          cafe_gelato: { w: 3.6, d: 2.8, h: 2.7, wall: T.plaster('#e0f2fe'), roof: '#0ea5e9', awn: ['#38bdf8', '#fdf2f8'], title: 'ICE CREAM' },
          restaurant_diner: { w: 5.8, d: 4.2, h: 3.2, wall: T.brick('#991b1b'), roof: '#451a03', awn: ['#dc2626', '#fff7ed'], title: 'BURGER SHOP' },
          restaurant_pizza: { w: 6.0, d: 4.2, h: 3.3, wall: T.plaster('#ffedd5'), roof: '#c2410c', awn: ['#16a34a', '#dc2626'], title: 'PIZZA' }
        }[modelId];

        addMesh(g, new THREE.BoxGeometry(cfg.w + 0.3, 0.16, cfg.d + 0.3), std(0xd6d3d1, 0.85, 0.05), 0, 0.08, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d), std(0xffffff, 0.78, 0.04, { map: cfg.wall }), 0, cfg.h / 2 + 0.16, 0);
        // Pitched tiled roof
        addMesh(g, new THREE.ConeGeometry(Math.max(cfg.w, cfg.d) * 0.78, 1.35, 4), std(0xffffff, 0.72, 0.05, { map: T.roofTiles(cfg.roof) }), 0, cfg.h + 0.82, 0, 0, Math.PI / 4, 0);
        // Striped front awning
        addMesh(g, new THREE.BoxGeometry(cfg.w * 0.92, 0.14, 1.0), std(0xffffff, 0.7, 0.02, { map: T.awning(cfg.awn[0], cfg.awn[1]) }), 0, cfg.h * 0.68, cfg.d / 2 + 0.44, 0.25, 0, 0);
        // Glowing service window + door
        addMesh(g, new THREE.BoxGeometry(cfg.w * 0.46, 1.1, 0.08), std(0xfef08a, 0.2, 0.1, { emissive: 0xfde047, emissiveIntensity: 0.28 }), -cfg.w * 0.16, 1.35, cfg.d / 2 + 0.03, 0, 0, 0, false, false);
        addMesh(g, new THREE.BoxGeometry(0.95, 1.9, 0.1), std(0x451a03, 0.6, 0.1), cfg.w * 0.28, 1.1, cfg.d / 2 + 0.03);
        // Signboard
        addSign(g, cfg.title, Math.min(3.4, cfg.w * 0.88), 0.56, 0, cfg.h - 0.18, cfg.d / 2 + 0.08, '#0f172a', '#fde047');

        if (modelId === 'shop_balloon') {
          [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xec4899].forEach((c, i) => {
            addMesh(g, new THREE.SphereGeometry(0.24, 10, 10), std(c, 0.25, 0.1), -0.8 + i * 0.4, 3.2 + (i % 2) * 0.35, 0.4);
          });
        }
        break;
      }

      case 'toilet':
      case 'first_aid':
      case 'security_post':
      case 'info_kiosk':
      case 'staff_office': {
        const cfg = {
          toilet: { w: 3.6, d: 2.8, h: 2.6, col: '#e2e8f0', roof: '#0284c7', title: 'RESTROOMS' },
          first_aid: { w: 4.2, d: 3.2, h: 2.8, col: '#ffffff', roof: '#dc2626', title: 'FIRST AID' },
          security_post: { w: 3.2, d: 2.8, h: 2.7, col: '#cbd5e1', roof: '#1e3a8a', title: 'SECURITY' },
          info_kiosk: { w: 3.4, d: 3.4, h: 2.7, col: '#fef3c7', roof: '#0d9488', title: 'INFO' },
          staff_office: { w: 4.8, d: 3.6, h: 2.9, col: '#f1f5f9', roof: '#475569', title: 'STAFF OFFICE' }
        }[modelId];

        addMesh(g, new THREE.BoxGeometry(cfg.w + 0.25, 0.15, cfg.d + 0.25), std(0x94a3b8, 0.85, 0.05), 0, 0.075, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.BoxGeometry(cfg.w, cfg.h, cfg.d), std(0xffffff, 0.72, 0.05, { map: T.plaster(cfg.col) }), 0, cfg.h / 2 + 0.15, 0);
        addMesh(g, new THREE.BoxGeometry(cfg.w + 0.4, 0.35, cfg.d + 0.4), std(cfg.roof, 0.55, 0.15), 0, cfg.h + 0.32, 0);
        addMesh(g, new THREE.BoxGeometry(0.95, 1.9, 0.1), std(0x334155, 0.5, 0.2), 0, 1.1, cfg.d / 2 + 0.03);
        addSign(g, cfg.title, Math.min(2.8, cfg.w * 0.8), 0.52, 0, cfg.h + 0.15, cfg.d / 2 + 0.24, cfg.roof, '#ffffff');
        if (modelId === 'first_aid') {
          addMesh(g, new THREE.BoxGeometry(0.9, 0.24, 0.12), std(0xdc2626, 0.4, 0.1), 0, cfg.h + 0.85, cfg.d / 2);
          addMesh(g, new THREE.BoxGeometry(0.24, 0.9, 0.12), std(0xdc2626, 0.4, 0.1), 0, cfg.h + 0.85, cfg.d / 2);
        }
        break;
      }

      case 'entrance_gate': {
        // Continuous stone entrance plaza firmly grounded at y = 0
        addMesh(g, new THREE.BoxGeometry(10.6, 0.16, 4.8), std(0xffffff, 0.82, 0.04, { map: T.stonePath() }), 0, 0.06, 0, 0, 0, 0, false, true);
        // Twin ticket booths with doors, windows & tiled roofs
        [-3.8, 3.8].forEach(x => {
          addMesh(g, new THREE.BoxGeometry(2.2, 2.5, 2.2), std(0xffffff, 0.72, 0.05, { map: T.plaster('#fef9c3') }), x, 1.38, 0);
          addMesh(g, new THREE.ConeGeometry(1.82, 1.15, 4), std(0xffffff, 0.65, 0.05, { map: T.roofTiles('#b91c1c') }), x, 3.18, 0, 0, Math.PI / 4, 0);
          addMesh(g, new THREE.BoxGeometry(1.25, 0.95, 0.1), std(0xbae6fd, 0.18, 0.4), x, 1.5, 1.12);
          addMesh(g, new THREE.BoxGeometry(0.75, 1.75, 0.08), std(0x78350f, 0.6, 0.1), x, 1.0, -1.12);
          addSign(g, 'TICKETS', 1.65, 0.38, x, 2.48, 1.14, '#7f1d1d', '#fef08a');
        });
        // Archway pillars & center lane divider with low turnstile barriers
        [-2.35, 2.35].forEach(x => {
          addMesh(g, new THREE.BoxGeometry(0.75, 4.8, 0.75), std(0xffffff, 0.65, 0.08, { map: T.brick('#9a3412') }), x, 2.48, 0);
        });
        // Divider between ENTRANCE (left) and EXIT (right)
        addMesh(g, new THREE.BoxGeometry(0.18, 1.0, 2.6), std(0x475569, 0.5, 0.55), 0, 0.62, 0);
        // Side barriers flanking outer booths
        [-2.35, 2.35].forEach(x => {
          addMesh(g, new THREE.BoxGeometry(0.14, 0.92, 2.1), std(0x94a3b8, 0.4, 0.6), x * 0.96, 0.58, 0);
        });
        // Overhead grand archway banner
        addMesh(g, new THREE.BoxGeometry(5.9, 1.08, 0.85), std(0x1e3a8a, 0.4, 0.25), 0, 5.15, 0);
        anim.parkSignMesh = addSign(g, 'GRAND VISTA PARK', 5.3, 0.76, 0, 5.15, 0.46, '#1e3a8a', '#fde047');
        // Clear ENTRANCE (green) and EXIT (red) lane signs on both faces
        addSign(g, 'ENTRANCE', 1.85, 0.46, -1.2, 3.85, 0.44, '#065f46', '#6ee7b7');
        addSign(g, 'EXIT', 1.85, 0.46, 1.2, 3.85, 0.44, '#991b1b', '#fca5a5');
        addSign(g, 'EXIT', 1.85, 0.46, 1.2, 3.85, -0.44, '#991b1b', '#fca5a5');
        // Movable ENTRANCE lane barrier arm (lifts up when open, lowers horizontally when PARK FULL)
        const barrierPivot = new THREE.Group();
        barrierPivot.position.set(-2.15, 0.96, 1.05);
        addMesh(barrierPivot, new THREE.BoxGeometry(1.9, 0.12, 0.12), std(0xdc2626, 0.4, 0.2), 0.95, 0, 0);
        addMesh(barrierPivot, new THREE.BoxGeometry(0.45, 0.13, 0.13), std(0xffffff, 0.4, 0.1), 0.55, 0, 0);
        addMesh(barrierPivot, new THREE.BoxGeometry(0.45, 0.13, 0.13), std(0xffffff, 0.4, 0.1), 1.35, 0, 0);
        barrierPivot.rotation.z = Math.PI * 0.46; // lifted open by default
        g.add(barrierPivot);

        // Two physical hinged iron gate panels across the wide entrance opening
        const gateIronMat = std(0x1e293b, 0.38, 0.72);
        const gateGoldMat = std(0xfacc15, 0.3, 0.78);
        const leftGatePivot = new THREE.Group();
        leftGatePivot.position.set(-2.05, 0.16, 0.0);
        addMesh(leftGatePivot, new THREE.BoxGeometry(1.88, 0.12, 0.10), gateIronMat, 0.94, 0.25, 0);
        addMesh(leftGatePivot, new THREE.BoxGeometry(1.88, 0.12, 0.10), gateIronMat, 0.94, 1.85, 0);
        for (let bx = 0.22; bx <= 1.72; bx += 0.36) {
          addMesh(leftGatePivot, new THREE.BoxGeometry(0.08, 1.9, 0.08), gateIronMat, bx, 1.05, 0);
          addMesh(leftGatePivot, new THREE.SphereGeometry(0.07, 6, 6), gateGoldMat, bx, 2.08, 0, 0, 0, 0, false, false);
        }
        g.add(leftGatePivot);

        const rightGatePivot = new THREE.Group();
        rightGatePivot.position.set(2.05, 0.16, 0.0);
        addMesh(rightGatePivot, new THREE.BoxGeometry(1.88, 0.12, 0.10), gateIronMat, -0.94, 0.25, 0);
        addMesh(rightGatePivot, new THREE.BoxGeometry(1.88, 0.12, 0.10), gateIronMat, -0.94, 1.85, 0);
        for (let bx = -0.22; bx >= -1.72; bx -= 0.36) {
          addMesh(rightGatePivot, new THREE.BoxGeometry(0.08, 1.9, 0.08), gateIronMat, bx, 1.05, 0);
          addMesh(rightGatePivot, new THREE.SphereGeometry(0.07, 6, 6), gateGoldMat, bx, 2.08, 0, 0, 0, 0, false, false);
        }
        g.add(rightGatePivot);

        anim.type = 'entrance';
        anim.barrierPivot = barrierPivot;
        anim.leftGatePivot = leftGatePivot;
        anim.rightGatePivot = rightGatePivot;
        break;
      }

      case 'path_stone': {
        addMesh(g, new THREE.BoxGeometry(3.0, 0.08, 3.0), std(0xffffff, 0.88, 0.02, { map: T.stonePath() }), 0, 0.04, 0, 0, 0, 0, false, true);
        break;
      }

      case 'path_road': {
        addMesh(g, new THREE.BoxGeometry(4.0, 0.09, 4.0), std(0xffffff, 0.9, 0.02, { map: T.asphalt() }), 0, 0.045, 0, 0, 0, 0, false, true);
        break;
      }

      case 'fountain_grand': {
        addMesh(g, new THREE.CylinderGeometry(2.25, 2.35, 0.45, 20), std(0xe2e8f0, 0.6, 0.1), 0, 0.225, 0);
        addMesh(g, new THREE.CylinderGeometry(2.0, 2.0, 0.12, 20), std(0xffffff, 0.12, 0.2, { map: T.water(), transparent: true, opacity: 0.92 }), 0, 0.44, 0, 0, 0, 0, false, true);
        addMesh(g, new THREE.CylinderGeometry(0.32, 0.45, 1.6, 12), std(0xf8fafc, 0.5, 0.1), 0, 1.0, 0);
        addMesh(g, new THREE.CylinderGeometry(0.95, 0.35, 0.28, 16), std(0xf8fafc, 0.5, 0.1), 0, 1.7, 0);
        const jet = addMesh(g, new THREE.ConeGeometry(0.55, 1.35, 12), std(0xbae6fd, 0.15, 0.2, { transparent: true, opacity: 0.72 }), 0, 2.25, 0, Math.PI, 0, 0, false, false);
        anim.type = 'fountain';
        anim.jet = jet;
        break;
      }

      case 'tree_oak': {
        addMesh(g, new THREE.CylinderGeometry(0.22, 0.34, 2.1, 10), std(0x78350f, 0.92, 0), 0, 1.05, 0);
        const leaf1 = std(0x16a34a, 0.85, 0);
        const leaf2 = std(0x22c55e, 0.85, 0);
        addMesh(g, new THREE.SphereGeometry(1.25, 12, 10), leaf1, 0, 2.75, 0);
        addMesh(g, new THREE.SphereGeometry(0.95, 10, 8), leaf2, 0.65, 2.45, 0.45);
        addMesh(g, new THREE.SphereGeometry(0.9, 10, 8), leaf2, -0.65, 2.5, -0.35);
        addMesh(g, new THREE.SphereGeometry(0.85, 10, 8), leaf1, 0.1, 3.55, -0.2);
        break;
      }

      case 'tree_palm': {
        addMesh(g, new THREE.CylinderGeometry(0.14, 0.26, 4.4, 10), std(0x92400e, 0.9, 0), 0, 2.2, 0, 0.08, 0, 0);
        const frondMat = std(0x15803d, 0.78, 0);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          addMesh(g, new THREE.BoxGeometry(0.45, 0.08, 2.1), frondMat, Math.cos(a) * 0.85, 4.25, Math.sin(a) * 0.85, 0.42, -a + Math.PI / 2, 0);
        }
        break;
      }

      case 'flower_bed': {
        addMesh(g, new THREE.BoxGeometry(2.5, 0.35, 1.4), std(0xd6d3d1, 0.85, 0.05), 0, 0.175, 0);
        addMesh(g, new THREE.BoxGeometry(2.2, 0.38, 1.1), std(0x3f6212, 0.95, 0), 0, 0.2, 0);
        const fc = [0xef4444, 0xfacc15, 0xec4899, 0xa855f7, 0xf97316];
        for (let i = 0; i < 12; i++) {
          const x = -0.85 + (i % 4) * 0.56 + (Math.random() - 0.5) * 0.15;
          const z = -0.32 + Math.floor(i / 4) * 0.32;
          addMesh(g, new THREE.SphereGeometry(0.14, 8, 8), std(fc[i % fc.length], 0.7, 0), x, 0.48, z, 0, 0, 0, false, false);
        }
        break;
      }

      case 'lamp_post': {
        addMesh(g, new THREE.CylinderGeometry(0.06, 0.12, 3.2, 8), std(0x1e293b, 0.4, 0.75), 0, 1.6, 0);
        const bulb = addMesh(g, new THREE.SphereGeometry(0.24, 12, 10), std(0xfef08a, 0.2, 0.1, { emissive: 0xfde047, emissiveIntensity: 0.4 }), 0, 3.35, 0, 0, 0, 0, false, false);
        anim.type = 'lamp';
        anim.bulb = bulb;
        break;
      }

      case 'bench_wood': {
        addMesh(g, new THREE.BoxGeometry(1.9, 0.1, 0.55), std(0xffffff, 0.75, 0, { map: T.wood() }), 0, 0.48, 0);
        addMesh(g, new THREE.BoxGeometry(1.9, 0.42, 0.08), std(0xffffff, 0.75, 0, { map: T.wood() }), 0, 0.72, -0.24, -0.15, 0, 0);
        [-0.78, 0.78].forEach(x => {
          addMesh(g, new THREE.BoxGeometry(0.1, 0.48, 0.5), std(0x1e293b, 0.4, 0.75), x, 0.24, 0);
        });
        break;
      }

      case 'trash_bin': {
        addMesh(g, new THREE.CylinderGeometry(0.28, 0.24, 0.82, 12), std(0x15803d, 0.55, 0.2), 0, 0.41, 0);
        addMesh(g, new THREE.CylinderGeometry(0.31, 0.31, 0.12, 12), std(0x1e293b, 0.45, 0.6), 0, 0.84, 0);
        break;
      }

      case 'deco_arch': {
        [-2.1, 2.1].forEach(x => {
          addMesh(g, new THREE.CylinderGeometry(0.2, 0.25, 3.6, 10), std(0xf8fafc, 0.6, 0.1), x, 1.8, 0);
        });
        addMesh(g, new THREE.TorusGeometry(2.1, 0.22, 10, 24, Math.PI), std(0xec4899, 0.5, 0.1), 0, 3.55, 0);
        break;
      }

      case 'deco_statue': {
        addMesh(g, new THREE.CylinderGeometry(0.95, 1.15, 1.1, 8), std(0xf1f5f9, 0.45, 0.15), 0, 0.55, 0);
        const star = addMesh(g, new THREE.OctahedronGeometry(0.75, 0), std(0xfacc15, 0.22, 0.85, { emissive: 0xd97706, emissiveIntensity: 0.2 }), 0, 2.05, 0);
        anim.type = 'statue';
        anim.star = star;
        break;
      }

      // ---------- NEW COASTER, THRILL, FAMILY, WATER, KIDS & UNIQUE ATTRACTION MODELS ----------
      case 'coaster_wooden': {
        const m = buildModel('coaster_mini');
        m.scale.set(1.12, 1.15, 1.1);
        m.traverse(o => { if (o.isMesh && o.material && o.material.color && o.geometry.type === 'TubeGeometry') o.material = std(0x92400e, 0.78, 0.05); });
        return m;
      }
      case 'coaster_steel': {
        const m = buildModel('coaster_mega');
        m.scale.set(1.0, 1.18, 1.0);
        m.traverse(o => { if (o.isMesh && o.material && o.geometry.type === 'TubeGeometry') o.material = std(0x0284c7, 0.25, 0.72); });
        return m;
      }
      case 'coaster_inverted': {
        const m = buildModel('coaster_mega');
        m.scale.set(0.95, 1.12, 0.98);
        m.traverse(o => { if (o.isMesh && o.material && o.geometry.type === 'TubeGeometry') o.material = std(0x7c3aed, 0.28, 0.65); });
        return m;
      }
      case 'coaster_launched': {
        const m = buildModel('coaster_mega');
        m.scale.set(1.06, 1.25, 1.0);
        if (m.userData.anim) m.userData.anim.speed = 0.26;
        m.traverse(o => { if (o.isMesh && o.material && o.geometry.type === 'TubeGeometry') o.material = std(0xdc2626, 0.22, 0.75); });
        return m;
      }
      case 'coaster_water': {
        const m = buildModel('coaster_mini');
        m.scale.set(1.1, 1.05, 1.08);
        addMesh(m, new THREE.BoxGeometry(15, 0.22, 11), std(0x0ea5e9, 0.12, 0.15, 0x0369a1, 0.18), 0, 0.06, 0, 0, 0, 0, false, true);
        return m;
      }
      case 'giant_drop_tower': {
        const m = buildModel('drop_tower');
        m.scale.set(1.15, 1.38, 1.15);
        return m;
      }
      case 'launch_tower': {
        const m = buildModel('drop_tower');
        m.scale.set(1.1, 1.3, 1.1);
        m.traverse(o => { if (o.isMesh && o.material && o.position.y > 6) o.material = std(0xef4444, 0.35, 0.45); });
        return m;
      }
      case 'mini_drop': {
        const m = buildModel('drop_tower');
        m.scale.set(0.68, 0.52, 0.68);
        return m;
      }
      case 'giant_swing': {
        const m = buildModel('swing_ride');
        m.scale.set(1.22, 1.25, 1.22);
        return m;
      }
      case 'flying_chairs': {
        const m = buildModel('swing_ride');
        m.scale.set(0.95, 0.92, 0.95);
        return m;
      }
      case 'giant_observation_wheel': {
        const m = buildModel('ferris_wheel');
        m.scale.set(1.42, 1.48, 1.3);
        return m;
      }
      case 'mini_ferris': {
        const m = buildModel('ferris_wheel');
        m.scale.set(0.62, 0.62, 0.62);
        return m;
      }
      case 'log_flume': {
        const m = buildModel('water_slide');
        m.scale.set(1.12, 0.92, 1.05);
        return m;
      }
      case 'river_rapids': {
        const m = buildModel('boat_ride');
        m.scale.set(1.22, 1.05, 1.22);
        return m;
      }
      case 'splash_ride': {
        const m = buildModel('boat_ride');
        m.scale.set(1.08, 1.0, 1.08);
        return m;
      }
      case 'pendulum_ride': {
        const base = addMesh(g, new THREE.CylinderGeometry(4.6, 5.0, 0.4, 24), std(0x334155, 0.65, 0.2), 0, 0.2, 0);
        // 4 A-frame support legs
        const legMat = std(0x475569, 0.4, 0.55);
        [[-3.2, -2.8], [3.2, -2.8], [-3.2, 2.8], [3.2, 2.8]].forEach(([lx, lz]) => {
          const leg = addMesh(g, new THREE.CylinderGeometry(0.28, 0.36, 10.6, 8), legMat, lx * 0.52, 5.1, lz * 0.52);
          leg.rotation.z = lx > 0 ? 0.32 : -0.32;
          leg.rotation.x = lz > 0 ? -0.28 : 0.28;
        });
        const pivot = new THREE.Group();
        pivot.position.set(0, 9.6, 0);
        g.add(pivot);
        addMesh(pivot, new THREE.CylinderGeometry(0.26, 0.26, 7.2, 10), std(0xe11d48, 0.3, 0.5), 0, -3.6, 0);
        const gondola = new THREE.Group();
        gondola.position.set(0, -7.2, 0);
        pivot.add(gondola);
        addMesh(gondola, new THREE.TorusGeometry(2.1, 0.38, 10, 20), std(0x0ea5e9, 0.32, 0.45), 0, 0, 0, Math.PI / 2, 0, 0);
        const seats = [];
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          const s = new THREE.Group();
          s.position.set(Math.cos(ang) * 2.1, 0.22, Math.sin(ang) * 2.1);
          s.rotation.y = -ang + Math.PI / 2;
          gondola.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'pendulum', pivot, gondola, t: 0, seats });
        break;
      }
      case 'mini_train':
      case 'kiddie_train': {
        const isKid = modelId === 'kiddie_train';
        const rx = isKid ? 3.2 : 4.8;
        const rz = isKid ? 2.4 : 3.6;
        // Track bed & rails
        const pts = [];
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * rx, 0.14, Math.sin(a) * rz));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true);
        addMesh(g, new THREE.TubeGeometry(curve, 36, 0.24, 6, true), std(0x475569, 0.55, 0.4), 0, 0, 0);
        const cars = [];
        const seats = [];
        const numCars = isKid ? 4 : 6; // kiddie_train=8 seats, mini_train=12 seats
        const colors = [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b];
        for (let i = 0; i < numCars; i++) {
          const car = new THREE.Group();
          addMesh(car, new THREE.BoxGeometry(0.95, i === 0 ? 1.0 : 0.66, 1.5), std(colors[i % colors.length], 0.45, 0.2), 0, 0.48, 0);
          if (i === 0) addMesh(car, new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8), std(0x1f2937, 0.5, 0.5), 0, 1.18, 0.45);
          g.add(car);
          cars.push(car);
          for (let k = 0; k < 2; k++) {
            const s = new THREE.Group();
            s.position.set(0, 0.56, k === 0 ? 0.34 : -0.34);
            car.add(s);
            seats.push(s);
          }
        }
        Object.assign(anim, { type: 'train', curve, cars, t: 0, speed: isKid ? 0.11 : 0.14, seats });
        break;
      }
      case 'playground': {
        // Soft safety mat floor
        addMesh(g, new THREE.BoxGeometry(7.6, 0.16, 6.6), std(0xfde68a, 0.9, 0), 0, 0.08, 0, 0, 0, 0, false, true);
        // Play tower with roof & ladder
        addMesh(g, new THREE.BoxGeometry(2.1, 2.1, 2.1), std(0xd97706, 0.75, 0.05), -1.8, 1.15, -0.8);
        addMesh(g, new THREE.ConeGeometry(1.85, 1.45, 4), std(0xdc2626, 0.65, 0), -1.8, 2.9, -0.8, 0, Math.PI / 4, 0);
        // Ladder rails on back of tower
        addMesh(g, new THREE.BoxGeometry(0.1, 2.1, 0.1), std(0x78350f, 0.7, 0.1), -2.2, 1.15, -1.95);
        addMesh(g, new THREE.BoxGeometry(0.1, 2.1, 0.1), std(0x78350f, 0.7, 0.1), -1.4, 1.15, -1.95);
        for (let r = 0; r < 5; r++) {
          addMesh(g, new THREE.BoxGeometry(0.85, 0.08, 0.08), std(0xf59e0b, 0.6, 0.1), -1.8, 0.4 + r * 0.4, -1.95);
        }
        // Slide chute
        const sl = addMesh(g, new THREE.BoxGeometry(0.95, 0.14, 2.9), std(0x0ea5e9, 0.28, 0.1), -1.8, 1.0, 1.25);
        sl.rotation.x = 0.56;
        // Spinning merry-go-round platform with 6 seated stations
        const spinner = new THREE.Group();
        spinner.position.set(1.9, 0.16, 0.8);
        g.add(spinner);
        addMesh(spinner, new THREE.CylinderGeometry(1.5, 1.5, 0.16, 16), std(0x10b981, 0.4, 0.2), 0, 0.08, 0);
        addMesh(spinner, new THREE.CylinderGeometry(0.12, 0.12, 1.1, 8), std(0xfacc15, 0.35, 0.3), 0, 0.62, 0);
        const seats = [];
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const s = new THREE.Group();
          s.position.set(Math.cos(a) * 1.05, 0.16, Math.sin(a) * 1.05);
          s.rotation.y = -a;
          addMesh(s, new THREE.BoxGeometry(0.36, 0.12, 0.36), std(i % 2 === 0 ? 0xf97316 : 0x38bdf8, 0.4, 0.1), 0, 0.04, 0);
          spinner.add(s);
          seats.push(s);
        }
        // 2 animated climb-and-slide child stations
        const slideRiders = [];
        for (let i = 0; i < 2; i++) {
          const sr = new THREE.Group();
          sr.userData.playMode = 'playing';
          sr.position.set(-1.8 + (i === 0 ? -0.18 : 0.18), 0.18, 2.5);
          g.add(sr);
          slideRiders.push({ node: sr, phase: i * 0.5, xOff: i === 0 ? -0.18 : 0.18 });
          seats.push(sr);
        }
        // Compact A-frame Swing Set with 2 swinging seats
        const swingFrame = new THREE.Group();
        swingFrame.position.set(1.75, 0.16, -2.05);
        g.add(swingFrame);
        addMesh(swingFrame, new THREE.CylinderGeometry(0.08, 0.08, 2.7, 8), std(0xef4444, 0.45, 0.25), 0, 2.1, 0, 0, 0, Math.PI / 2);
        [-1.3, 1.3].forEach(lx => {
          const l1 = addMesh(swingFrame, new THREE.CylinderGeometry(0.06, 0.07, 2.35, 8), std(0xeab308, 0.5, 0.2), lx, 1.08, -0.5);
          l1.rotation.x = 0.26;
          const l2 = addMesh(swingFrame, new THREE.CylinderGeometry(0.06, 0.07, 2.35, 8), std(0xeab308, 0.5, 0.2), lx, 1.08, 0.5);
          l2.rotation.x = -0.26;
        });
        const swingPivots = [];
        [-0.55, 0.55].forEach((sx, idx) => {
          const piv = new THREE.Group();
          piv.position.set(sx, 2.08, 0);
          swingFrame.add(piv);
          addMesh(piv, new THREE.CylinderGeometry(0.02, 0.02, 1.45, 6), std(0x94a3b8, 0.3, 0.8), -0.18, -0.72, 0);
          addMesh(piv, new THREE.CylinderGeometry(0.02, 0.02, 1.45, 6), std(0x94a3b8, 0.3, 0.8), 0.18, -0.72, 0);
          addMesh(piv, new THREE.BoxGeometry(0.46, 0.07, 0.3), std(idx === 0 ? 0x2563eb : 0xec4899, 0.4, 0.1), 0, -1.45, 0);
          const seatNode = new THREE.Group();
          seatNode.position.set(0, -1.42, 0);
          piv.add(seatNode);
          swingPivots.push({ pivot: piv, phase: idx * Math.PI * 0.7 });
          seats.push(seatNode);
        });
        Object.assign(anim, { type: 'playground', spinner, slideRiders, swingPivots, t: 0, seats });
        break;
      }
      case 'haunted_house':
      case 'dark_ride':
      case 'cinema_4d':
      case 'fun_house':
      case 'mirror_maze':
      case 'motion_simulator': {
        const themes = {
          haunted_house:    { w: 7.4, h: 5.2, d: 6.4, wall: 0x312e81, roof: 0x1e1b4b, glow: 0xa855f7 },
          dark_ride:        { w: 8.2, h: 4.8, d: 7.0, wall: 0x1e293b, roof: 0x0f172a, glow: 0x38bdf8 },
          cinema_4d:        { w: 8.4, h: 5.4, d: 7.2, wall: 0x991b1b, roof: 0x450a0a, glow: 0xfacc15 },
          fun_house:        { w: 6.8, h: 4.4, d: 5.8, wall: 0xec4899, roof: 0xf59e0b, glow: 0x22d3ee },
          mirror_maze:      { w: 6.0, h: 4.0, d: 5.6, wall: 0x7dd3fc, roof: 0x0284c7, glow: 0xe0f2fe },
          motion_simulator: { w: 7.2, h: 4.8, d: 6.4, wall: 0x0f766e, roof: 0x134e4a, glow: 0x34d399 }
        };
        const th = themes[modelId];
        addMesh(g, new THREE.BoxGeometry(th.w, th.h, th.d), std(th.wall, 0.55, 0.25), 0, th.h / 2, 0);
        addMesh(g, new THREE.ConeGeometry(th.w * 0.58, 2.1, 4), std(th.roof, 0.65, 0.15), 0, th.h + 1.0, 0, 0, Math.PI / 4, 0);
        // Illuminated marquee beacon that rotates/pulses when boarded!
        const beacon = new THREE.Group();
        beacon.position.set(0, th.h + 1.2, th.d * 0.35);
        g.add(beacon);
        addMesh(beacon, new THREE.OctahedronGeometry(0.65, 0), std(th.glow, 0.2, 0.4, th.glow, 0.9), 0, 0, 0);
        // Front entrance arch
        addMesh(g, new THREE.BoxGeometry(2.6, 2.6, 0.5), std(0x0f172a, 0.5, 0.3), 0, 1.3, th.d / 2 + 0.1);
        const seats = [];
        for (let i = 0; i < 14; i++) {
          const s = new THREE.Group();
          s.position.set(-1.8 + (i % 5) * 0.9, 0.4, th.d * 0.24 + Math.floor(i / 5) * 0.58);
          g.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'dark_attraction', beacon, t: 0, seats });
        break;
      }
      case 'pirate_ship': {
        addMesh(g, new THREE.BoxGeometry(10.6, 0.35, 6.6), std(0x475569, 0.85, 0.1), 0, 0.175, 0);
        const legMat = std(0x78350f, 0.65, 0.15);
        [[-2.2, -2.5], [2.2, -2.5], [-2.2, 2.5], [2.2, 2.5]].forEach(([lx, lz]) => {
          const leg = addMesh(g, new THREE.CylinderGeometry(0.22, 0.3, 8.8, 8), legMat, lx * 0.45, 4.1, lz);
          leg.rotation.z = lx > 0 ? 0.36 : -0.36;
        });
        const pivot = new THREE.Group();
        pivot.position.set(0, 7.6, 0);
        g.add(pivot);
        addMesh(pivot, new THREE.CylinderGeometry(0.18, 0.18, 5.6, 8), std(0x94a3b8, 0.35, 0.6), 0, 0, 0, Math.PI / 2, 0, 0);
        // Suspension arms
        [-1.8, 1.8].forEach(az => addMesh(pivot, new THREE.CylinderGeometry(0.12, 0.12, 5.2, 8), std(0xd97706, 0.4, 0.4), 0, -2.6, az));
        const ship = new THREE.Group();
        ship.position.set(0, -5.2, 0);
        pivot.add(ship);
        // Hull
        addMesh(ship, new THREE.BoxGeometry(7.2, 1.15, 2.2), std(0x92400e, 0.65, 0.1), 0, 0.4, 0);
        addMesh(ship, new THREE.ConeGeometry(1.45, 2.2, 4), std(0x78350f, 0.65, 0.1), -4.5, 0.75, 0, 0, Math.PI / 4, Math.PI / 2);
        addMesh(ship, new THREE.ConeGeometry(1.45, 2.2, 4), std(0x78350f, 0.65, 0.1), 4.5, 0.75, 0, 0, Math.PI / 4, -Math.PI / 2);
        // Center mast & billowing sail
        addMesh(ship, new THREE.CylinderGeometry(0.11, 0.14, 3.8, 8), std(0x451a03, 0.7, 0.1), 0, 2.3, 0);
        addMesh(ship, new THREE.BoxGeometry(0.12, 2.2, 2.3), std(0xfef3c7, 0.8, 0.05), 0.1, 2.8, 0);
        const seats = [];
        for (let i = 0; i < 12; i++) {
          const s = new THREE.Group();
          s.position.set(-2.75 + (i % 6) * 1.1, 1.0, i < 6 ? -0.55 : 0.55);
          ship.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'pirate_ship', pivot, t: 0, seats });
        break;
      }
      case 'spinning_coaster': {
        const m = buildModel('coaster_mini');
        m.traverse(o => {
          if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xe11d48) {
            o.material = o.material.clone();
            o.material.color.setHex(0x9333ea);
          }
        });
        if (m.userData.anim) {
          m.userData.anim.speed = 0.2;
          m.userData.anim.spinCars = true;
        }
        return m;
      }
      case 'sky_loop': {
        addMesh(g, new THREE.BoxGeometry(17.6, 0.35, 11.4), std(0x334155, 0.85, 0.1), 0, 0.175, 0);
        // Giant vertical illuminated loop ring
        const loopTrack = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.35, 10, 32), std(0xef4444, 0.3, 0.55));
        loopTrack.position.set(0, 6.2, 0);
        loopTrack.castShadow = true;
        g.add(loopTrack);
        const innerTrack = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.18, 8, 28), std(0xfacc15, 0.3, 0.5));
        innerTrack.position.set(0, 6.2, 0);
        g.add(innerTrack);
        // Twin steel A-frame supports
        [[-5.6, -2.5], [5.6, -2.5], [-5.6, 2.5], [5.6, 2.5]].forEach(([lx, lz]) => {
          addMesh(g, new THREE.CylinderGeometry(0.24, 0.34, 7.6, 8), std(0x64748b, 0.45, 0.55), lx * 0.82, 3.8, lz);
        });
        // Station platform
        addMesh(g, new THREE.BoxGeometry(6.5, 1.2, 3.2), std(0x1e293b, 0.6, 0.25), 0, 0.8, 3.8);
        const rotor = new THREE.Group();
        rotor.position.set(0, 6.2, 0);
        g.add(rotor);
        const seats = [];
        for (let i = 0; i < 4; i++) {
          const ang = i * 0.18;
          const car = new THREE.Group();
          car.position.set(Math.cos(ang) * 4.9, Math.sin(ang) * 4.9, 0);
          car.rotation.z = ang + Math.PI / 2;
          addMesh(car, new THREE.BoxGeometry(1.15, 0.65, 1.5), std(0xfacc15, 0.3, 0.45), 0, 0, 0);
          rotor.add(car);
          for (let j = 0; j < 2; j++) {
            const s = new THREE.Group();
            s.position.set(0, 0.35, j === 0 ? -0.35 : 0.35);
            car.add(s);
            seats.push(s);
          }
        }
        Object.assign(anim, { type: 'sky_loop', rotor, t: 0, seats });
        break;
      }
      case 'flying_saucers': {
        addMesh(g, new THREE.CylinderGeometry(4.4, 4.6, 0.35, 24), std(0x0f172a, 0.55, 0.3), 0, 0.175, 0);
        addMesh(g, new THREE.TorusGeometry(4.1, 0.14, 8, 28), std(0x22d3ee, 0.2, 0.5, 0x22d3ee, 0.6), 0, 0.38, 0, Math.PI / 2, 0, 0);
        const hub = new THREE.Group();
        hub.position.set(0, 0.35, 0);
        g.add(hub);
        addMesh(hub, new THREE.CylinderGeometry(0.6, 1.1, 3.2, 12), std(0x4f46e5, 0.35, 0.4), 0, 1.6, 0);
        addMesh(hub, new THREE.OctahedronGeometry(0.7, 0), std(0x38bdf8, 0.2, 0.4, 0x38bdf8, 0.9), 0, 3.8, 0);
        const pods = [];
        const seats = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const pod = new THREE.Group();
          pod.position.set(Math.cos(a) * 2.95, 0.55, Math.sin(a) * 2.95);
          addMesh(pod, new THREE.CylinderGeometry(0.78, 0.92, 0.34, 14), std(i % 2 === 0 ? 0x06b6d4 : 0xa855f7, 0.3, 0.45), 0, 0, 0);
          addMesh(pod, new THREE.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), std(0xe0f2fe, 0.15, 0.2), 0, 0.18, 0);
          hub.add(pod);
          pods.push(pod);
          const s = new THREE.Group();
          s.position.set(0, 0.28, 0);
          pod.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'flying_saucers', hub, pods, t: 0, seats });
        break;
      }
      case 'splash_battle':
      case 'mini_log_flume': {
        const isBattle = modelId === 'splash_battle';
        const rx = isBattle ? 5.2 : 4.4;
        const rz = isBattle ? 4.3 : 3.4;
        addMesh(g, new THREE.CylinderGeometry(rx + 0.4, rx + 0.6, 0.55, 24), std(0xcbd5e1, 0.85, 0.05), 0, 0.275, 0).scale.set(1, 1, rz / rx);
        addMesh(g, new THREE.CylinderGeometry(rx - 0.1, rx - 0.1, 0.45, 24), std(0x0ea5e9, 0.15, 0.1, { map: T.water() }), 0, 0.36, 0).scale.set(1, 1, rz / rx);
        // Central island or splash chute
        if (isBattle) {
          addMesh(g, new THREE.CylinderGeometry(1.5, 1.9, 1.1, 12), std(0xd97706, 0.8, 0.1), 0, 0.65, 0);
          addMesh(g, new THREE.ConeGeometry(0.85, 2.2, 8), std(0x38bdf8, 0.2, 0.2, 0x38bdf8, 0.4), 0, 2.2, 0);
        } else {
          addMesh(g, new THREE.BoxGeometry(3.2, 2.2, 1.6), std(0x78350f, 0.7, 0.1), 0, 1.2, -1.2);
          addMesh(g, new THREE.BoxGeometry(1.8, 0.35, 3.6), std(0x38bdf8, 0.2, 0.2), 0, 1.4, 0.6, 0.52, 0, 0);
        }
        const ring = new THREE.Group();
        ring.position.set(0, 0.62, 0);
        g.add(ring);
        const seats = [];
        const boatCount = isBattle ? 4 : 3;
        for (let i = 0; i < boatCount; i++) {
          const a = (i / boatCount) * Math.PI * 2;
          const boat = new THREE.Group();
          boat.position.set(Math.cos(a) * (rx * 0.66), 0, Math.sin(a) * (rz * 0.66));
          boat.rotation.y = -a;
          addMesh(boat, new THREE.BoxGeometry(1.3, 0.45, 2.0), std(isBattle ? 0xf97316 : 0x78350f, 0.45, 0.15), 0, 0.1, 0);
          ring.add(boat);
          for (let j = 0; j < 2; j++) {
            const s = new THREE.Group();
            s.position.set(0, 0.32, j === 0 ? -0.4 : 0.4);
            boat.add(s);
            seats.push(s);
          }
        }
        Object.assign(anim, { type: 'splash_battle', ring, t: 0, seats });
        break;
      }
      case 'haunted_train': {
        addMesh(g, new THREE.BoxGeometry(11.6, 0.28, 8.6), std(0x1e1b4b, 0.9, 0.05), 0, 0.14, 0);
        const pts = [];
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * 4.5, 0.42, Math.sin(a) * 3.1));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true);
        const trackMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.16, 6, true), std(0x64748b, 0.5, 0.5));
        g.add(trackMesh);
        // Haunted gothic arch & pumpkins
        addMesh(g, new THREE.BoxGeometry(1.2, 3.2, 1.0), std(0x312e81, 0.7, 0.15), -2.2, 1.6, -3.1);
        addMesh(g, new THREE.BoxGeometry(1.2, 3.2, 1.0), std(0x312e81, 0.7, 0.15), 2.2, 1.6, -3.1);
        addMesh(g, new THREE.BoxGeometry(5.6, 0.7, 1.1), std(0x4c1d95, 0.6, 0.2, 0xa855f7, 0.4), 0, 3.2, -3.1);
        addMesh(g, new THREE.SphereGeometry(0.45, 8, 8), std(0xf97316, 0.6, 0.1, 0xf97316, 0.55), 0, 0.6, 0);
        const cars = [];
        const seats = [];
        for (let i = 0; i < 4; i++) {
          const car = new THREE.Group();
          addMesh(car, new THREE.BoxGeometry(1.05, 0.85, 1.6), std(i === 0 ? 0x1e293b : 0x581c87, 0.5, 0.25), 0, 0.42, 0);
          if (i === 0) addMesh(car, new THREE.CylinderGeometry(0.18, 0.24, 0.7, 8), std(0x0f172a, 0.4, 0.6), 0, 1.1, 0.45);
          g.add(car);
          cars.push(car);
          for (let j = 0; j < 2; j++) {
            const s = new THREE.Group();
            s.position.set(0, 0.5, j === 0 ? -0.35 : 0.35);
            car.add(s);
            seats.push(s);
          }
        }
        Object.assign(anim, { type: 'train', curve, cars, t: 0, speed: 0.13, seats });
        break;
      }
      case 'enterprise_ride': {
        addMesh(g, new THREE.CylinderGeometry(4.9, 5.2, 0.38, 24), std(0x334155, 0.8, 0.15), 0, 0.19, 0);
        addMesh(g, new THREE.BoxGeometry(2.0, 2.2, 2.6), std(0x475569, 0.5, 0.45), 0, 1.2, 0);
        const tiltPivot = new THREE.Group();
        tiltPivot.position.set(0, 2.3, 0);
        g.add(tiltPivot);
        const wheel = new THREE.Group();
        tiltPivot.add(wheel);
        addMesh(wheel, new THREE.TorusGeometry(3.8, 0.26, 8, 24), std(0xf43f5e, 0.3, 0.5), 0, 0, 0, Math.PI / 2, 0, 0);
        const seats = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const spoke = addMesh(wheel, new THREE.CylinderGeometry(0.08, 0.08, 3.8, 6), std(0xe2e8f0, 0.3, 0.6), Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9);
          spoke.rotation.z = Math.PI / 2;
          spoke.rotation.y = -a;
          const pod = new THREE.Group();
          pod.position.set(Math.cos(a) * 3.8, 0, Math.sin(a) * 3.8);
          addMesh(pod, new THREE.BoxGeometry(0.85, 0.65, 1.0), std(i % 2 === 0 ? 0xfacc15 : 0x38bdf8, 0.3, 0.4), 0, 0, 0);
          wheel.add(pod);
          seats.push(pod);
        }
        Object.assign(anim, { type: 'enterprise', tiltPivot, wheel, t: 0, seats });
        break;
      }
      case 'top_spin': {
        addMesh(g, new THREE.BoxGeometry(9.6, 0.35, 7.6), std(0x1e293b, 0.85, 0.15), 0, 0.175, 0);
        // Twin support towers
        [-3.4, 3.4].forEach(tx => {
          addMesh(g, new THREE.BoxGeometry(1.1, 6.2, 1.8), std(0x475569, 0.45, 0.5), tx, 3.1, 0);
        });
        const armPivot = new THREE.Group();
        armPivot.position.set(0, 5.4, 0);
        g.add(armPivot);
        [-2.75, 2.75].forEach(ax => {
          addMesh(armPivot, new THREE.BoxGeometry(0.45, 4.4, 0.55), std(0xe11d48, 0.35, 0.45), ax, -2.0, 0);
        });
        const gondolaPivot = new THREE.Group();
        gondolaPivot.position.set(0, -4.0, 0);
        armPivot.add(gondolaPivot);
        addMesh(gondolaPivot, new THREE.BoxGeometry(5.2, 0.75, 1.25), std(0x0ea5e9, 0.3, 0.45), 0, 0, 0);
        const seats = [];
        for (let i = 0; i < 10; i++) {
          const s = new THREE.Group();
          s.position.set(-2.15 + (i % 5) * 1.07, 0.45, i < 5 ? -0.3 : 0.3);
          gondolaPivot.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'top_spin', armPivot, gondolaPivot, t: 0, seats });
        break;
      }
      case 'sky_swing': {
        addMesh(g, new THREE.CylinderGeometry(4.4, 4.8, 0.4, 20), std(0x334155, 0.8, 0.15), 0, 0.2, 0);
        addMesh(g, new THREE.CylinderGeometry(0.75, 1.25, 13.5, 12), std(0xf8fafc, 0.4, 0.35), 0, 6.8, 0);
        addMesh(g, new THREE.OctahedronGeometry(1.1, 0), std(0xfacc15, 0.25, 0.45, 0xfacc15, 0.6), 0, 14.2, 0);
        const carriage = new THREE.Group();
        carriage.position.set(0, 6.5, 0);
        g.add(carriage);
        addMesh(carriage, new THREE.TorusGeometry(2.8, 0.22, 8, 24), std(0x0ea5e9, 0.3, 0.45), 0, 0, 0, Math.PI / 2, 0, 0);
        const seats = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const ch = new THREE.Group();
          ch.position.set(Math.cos(a) * 3.1, -1.3, Math.sin(a) * 3.1);
          addMesh(ch, new THREE.CylinderGeometry(0.04, 0.04, 1.6, 4), std(0xcbd5e1, 0.3, 0.6), 0, 0.8, 0);
          addMesh(ch, new THREE.BoxGeometry(0.65, 0.55, 0.65), std(i % 2 === 0 ? 0xf43f5e : 0x22c55e, 0.35, 0.25), 0, 0, 0);
          carriage.add(ch);
          seats.push(ch);
        }
        Object.assign(anim, { type: 'sky_swing', carriage, t: 0, seats });
        break;
      }
      case 'water_playground': {
        addMesh(g, new THREE.BoxGeometry(9.6, 0.26, 8.6), std(0x38bdf8, 0.15, 0.1, { map: T.water() }), 0, 0.13, 0);
        addMesh(g, new THREE.BoxGeometry(3.0, 2.8, 3.0), std(0xfacc15, 0.45, 0.1), 0, 1.5, -0.8);
        // Twin mini slides
        addMesh(g, new THREE.BoxGeometry(1.0, 0.25, 3.2), std(0xef4444, 0.35, 0.15), -1.8, 1.2, 0.8, 0.48, -0.35, 0);
        addMesh(g, new THREE.BoxGeometry(1.0, 0.25, 3.2), std(0x22c55e, 0.35, 0.15), 1.8, 1.2, 0.8, 0.48, 0.35, 0);
        const spinner = new THREE.Group();
        spinner.position.set(0, 3.9, -0.8);
        g.add(spinner);
        addMesh(spinner, new THREE.CylinderGeometry(0.65, 0.48, 1.0, 12), std(0xf97316, 0.35, 0.2), 0, 0, 0);
        const seats = [];
        const waterSlides = [];
        for (let i = 0; i < 2; i++) {
          const s = new THREE.Group();
          s.userData.playMode = 'playing';
          const side = i === 0 ? -1.8 : 1.8;
          s.position.set(side, 0.3, 2.2);
          g.add(s);
          waterSlides.push({ node: s, side, phase: i * 0.5 });
          seats.push(s);
        }
        const splashRiders = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = i % 2 === 0 ? 3.2 : 2.5;
          const s = new THREE.Group();
          s.userData.playMode = 'playing';
          s.position.set(Math.cos(a) * r, 0.26, Math.sin(a) * (r * 0.85));
          g.add(s);
          splashRiders.push({ node: s, angle: a, radius: r, phase: i * 0.8 });
          seats.push(s);
        }
        Object.assign(anim, { type: 'water_playground', spinner, waterSlides, splashRiders, t: 0, seats });
        break;
      }
      case 'interactive_dark_ride': {
        addMesh(g, new THREE.BoxGeometry(9.8, 5.2, 7.8), std(0x0f172a, 0.45, 0.35), 0, 2.6, 0);
        addMesh(g, new THREE.BoxGeometry(10.2, 0.4, 8.2), std(0x06b6d4, 0.25, 0.4, 0x06b6d4, 0.6), 0, 5.2, 0);
        addMesh(g, new THREE.BoxGeometry(3.2, 2.9, 0.55), std(0x1e293b, 0.4, 0.4), 0, 1.45, 4.0);
        const beacon = new THREE.Group();
        beacon.position.set(0, 6.4, 3.0);
        g.add(beacon);
        addMesh(beacon, new THREE.TorusGeometry(0.9, 0.16, 8, 20), std(0xf43f5e, 0.2, 0.4, 0xf43f5e, 0.9), 0, 0, 0);
        addMesh(beacon, new THREE.SphereGeometry(0.32, 10, 8), std(0x22d3ee, 0.2, 0.4, 0x22d3ee, 0.95), 0, 0, 0);
        const seats = [];
        for (let i = 0; i < 8; i++) {
          const s = new THREE.Group();
          s.position.set(-1.5 + (i % 4) * 1.0, 0.4, 2.4 + Math.floor(i / 4) * 0.7);
          g.add(s);
          seats.push(s);
        }
        Object.assign(anim, { type: 'dark_attraction', beacon, t: 0, seats });
        break;
      }
      default: {
        // Fallback detailed kiosk
        addMesh(g, new THREE.BoxGeometry(2.8, 2.4, 2.8), std(0xffffff, 0.7, 0.05, { map: T.plaster('#e2e8f0') }), 0, 1.2, 0);
        addMesh(g, new THREE.ConeGeometry(2.2, 1.1, 4), std(0x2563eb, 0.5, 0.1), 0, 2.95, 0, 0, Math.PI / 4, 0);
      }
    }

    g.userData.anim = anim;
    return g;
  }

  // Update live animations on rides, fountains, lamps & statues
  function animateBuilding(mesh, dt, isNight = false, isBroken = false, isParkFull = false, isParkOpen = true) {
    const a = mesh.userData.anim;
    if (!a) return;

    if (a.type === 'entrance') {
      const allowEntry = Boolean(isParkOpen) && !Boolean(isParkFull);
      if (a.barrierPivot) {
        const targetZ = allowEntry ? Math.PI * 0.46 : 0.0;
        a.barrierPivot.rotation.z += (targetZ - a.barrierPivot.rotation.z) * Math.min(1, dt * 8);
      }
      if (a.leftGatePivot && a.rightGatePivot) {
        // Swing both double gate panels WIDE OPEN inward when park is OPEN, shut when CLOSED or FULL
        const targetLeft = allowEntry ? Math.PI * 0.48 : 0.0;
        const targetRight = allowEntry ? -Math.PI * 0.48 : 0.0;
        a.leftGatePivot.rotation.y += (targetLeft - a.leftGatePivot.rotation.y) * Math.min(1, dt * 7);
        a.rightGatePivot.rotation.y += (targetRight - a.rightGatePivot.rotation.y) * Math.min(1, dt * 7);
      }
      return;
    }
    if (a.type === 'lamp') {
      a.bulb.material.emissiveIntensity = isNight ? 1.8 : 0.25;
      return;
    }
    if (a.type === 'fountain') {
      a.jet.scale.y = 0.88 + Math.sin(performance.now() * 0.008) * 0.16;
      return;
    }
    if (a.type === 'statue') {
      a.star.rotation.y += dt * 0.7;
      return;
    }

    if (isBroken || dt <= 0) return;

    if (a.type === 'ferris') {
      a.wheel.rotation.x += dt * 0.32;
      a.cabins.forEach(c => { c.rotation.x = -a.wheel.rotation.x; });
    } else if (a.type === 'carousel') {
      a.clock = (a.clock || 0) + dt * 3.0;
      a.spinner.rotation.y += dt * 0.85;
      const now = a.clock;
      a.horses.forEach(h => {
        h.horse.position.y = 1.0 + Math.sin(now + h.phase) * 0.35;
      });
    } else if (a.type === 'swing') {
      a.crown.rotation.y += dt * 1.65;
      a.swings.forEach(({ sw, a: ang }) => {
        sw.rotation.z = Math.sin(ang) * 0.32;
        sw.rotation.x = -Math.cos(ang) * 0.32;
      });
    } else if (a.type === 'drop') {
      a.t = (a.t + dt) % 9.5;
      let y = 1.6;
      if (a.t < 4.5) y = 1.6 + (a.t / 4.5) * 14.0; // lift
      else if (a.t < 5.7) y = 15.6; // hold
      else if (a.t < 6.5) y = 15.6 - Math.pow((a.t - 5.7) / 0.8, 2) * 14.0; // drop!
      else y = 1.6;
      a.gondola.position.y = y;
    } else if (a.type === 'coaster') {
      a.t = (a.t + dt * a.speed) % 1;
      a.train.forEach((car, i) => {
        const u = (a.t - i * 0.028 + 1) % 1;
        const pos = a.curve.getPointAt(u);
        const nxt = a.curve.getPointAt((u + 0.01) % 1);
        car.position.copy(pos);
        car.lookAt(nxt);
      });
    } else if (a.type === 'bumper') {
      a.clock = (a.clock || 0) + dt * 1.4;
      const now = a.clock;
      a.cars.forEach(b => {
        const x = Math.cos(now + b.phase) * b.rx * Math.cos(now * 0.4 + b.phase);
        const z = Math.sin(now * 1.2 + b.phase) * b.rz;
        b.car.position.set(x, 0.25, z);
        b.car.rotation.y = now + b.phase;
      });
    } else if (a.type === 'slide') {
      a.t = (a.t + dt * 0.22) % 1;
      a.raft.position.copy(a.curve.getPointAt(a.t));
      a.raft.position.y += 0.35;
    } else if (a.type === 'boat') {
      a.clock = (a.clock || 0) + dt * 0.7;
      const now = a.clock;
      a.boats.forEach(b => {
        const ang = now + b.phase;
        b.boat.position.set(Math.cos(ang) * 3.7, 0.32, Math.sin(ang) * 3.0);
        b.boat.rotation.y = -ang;
      });
    } else if (a.type === 'teacups') {
      a.plate.rotation.y += dt * 0.65;
      a.cups.forEach(c => { c.rotation.y -= dt * 2.1; });
    } else if (a.type === 'pendulum') {
      a.t = (a.t || 0) + dt * 1.45;
      a.pivot.rotation.z = Math.sin(a.t) * 1.15;
      a.gondola.rotation.y += dt * 2.2;
    } else if (a.type === 'train') {
      a.t = (a.t + dt * a.speed) % 1;
      a.cars.forEach((car, i) => {
        const u = (a.t - i * 0.065 + 1) % 1;
        const pos = a.curve.getPointAt(u);
        const nxt = a.curve.getPointAt((u + 0.01) % 1);
        car.position.copy(pos);
        car.lookAt(nxt);
      });
    } else if (a.type === 'playground') {
      a.t = (a.t || 0) + dt;
      a.spinner.rotation.y += dt * 1.15;
      if (a.swingPivots) {
        a.swingPivots.forEach(sw => {
          sw.pivot.rotation.x = Math.sin(a.t * 2.2 + sw.phase) * 0.62;
        });
      }
      if (a.slideRiders) {
        a.slideRiders.forEach(sr => {
          const u = ((a.t * 0.28) + sr.phase) % 1;
          const n = sr.node;
          if (u < 0.35) {
            // Climbing ladder behind the tower
            const k = u / 0.35;
            n.position.set(-1.8 + sr.xOff, 0.18 + k * 1.9, -2.0);
            n.rotation.y = 0;
          } else if (u < 0.72) {
            // Sliding down the blue chute!
            const k = (u - 0.35) / 0.37;
            n.position.set(-1.8 + sr.xOff, 1.9 - k * 1.72, -0.05 + k * 2.55);
            n.rotation.y = 0;
          } else {
            // Running back around side of tower to climb again
            const k = (u - 0.72) / 0.28;
            const sideX = sr.xOff < 0 ? -3.1 : -0.5;
            n.position.set(sideX, 0.18 + Math.abs(Math.sin(k * Math.PI * 3)) * 0.08, 2.4 - k * 4.4);
            n.rotation.y = Math.PI;
          }
        });
      }
    } else if (a.type === 'pirate_ship') {
      a.t = (a.t || 0) + dt * 1.75;
      a.pivot.rotation.z = Math.sin(a.t) * 1.05;
    } else if (a.type === 'sky_loop') {
      a.t = (a.t || 0) + dt * 2.1;
      a.rotor.rotation.z = a.t;
    } else if (a.type === 'flying_saucers') {
      a.t = (a.t || 0) + dt * 1.65;
      a.hub.rotation.y += dt * 1.5;
      a.pods.forEach((p, idx) => { p.rotation.y -= dt * 2.2; p.position.y = 0.55 + Math.sin(a.t * 2 + idx) * 0.22; });
    } else if (a.type === 'splash_battle') {
      a.ring.rotation.y += dt * 0.72;
    } else if (a.type === 'enterprise') {
      a.t = (a.t || 0) + dt * 0.45;
      a.wheel.rotation.y += dt * 2.4;
      a.tiltPivot.rotation.z = (0.5 - 0.5 * Math.cos(a.t)) * 1.08;
    } else if (a.type === 'top_spin') {
      a.t = (a.t || 0) + dt * 1.45;
      a.armPivot.rotation.x = Math.sin(a.t * 0.7) * 1.1;
      a.gondolaPivot.rotation.x = a.t * 1.8;
    } else if (a.type === 'sky_swing') {
      a.t = (a.t || 0) + dt * 0.65;
      a.carriage.rotation.y += dt * 1.85;
      a.carriage.position.y = 5.5 + (0.5 + 0.5 * Math.sin(a.t)) * 5.8;
    } else if (a.type === 'water_playground') {
      a.t = (a.t || 0) + dt * 1.3;
      a.spinner.rotation.z = Math.sin(a.t) * 0.85;
      if (a.waterSlides) {
        a.waterSlides.forEach(ws => {
          const u = ((a.t * 0.22) + ws.phase) % 1;
          if (u < 0.4) {
            const k = u / 0.4;
            ws.node.position.set(ws.side * 0.85, 0.28 + k * 1.8, -0.75 + k * 0.25);
            ws.node.rotation.y = 0;
          } else if (u < 0.8) {
            const k = (u - 0.4) / 0.4;
            ws.node.position.set(ws.side * (0.85 + k * 0.55), 2.05 - k * 1.77, -0.35 + k * 2.55);
            ws.node.rotation.y = ws.side < 0 ? -0.32 : 0.32;
          } else {
            const k = (u - 0.8) / 0.2;
            ws.node.position.set(ws.side * 1.4, 0.28, 2.2 - k * 2.9);
            ws.node.rotation.y = Math.PI;
          }
        });
      }
      if (a.splashRiders) {
        a.splashRiders.forEach(sr => {
          const ang = sr.angle + a.t * 0.35;
          sr.node.position.set(
            Math.cos(ang) * sr.radius,
            0.26 + Math.abs(Math.sin(a.t * 3.2 + sr.phase)) * 0.14,
            Math.sin(ang) * (sr.radius * 0.85)
          );
          sr.node.rotation.y = -ang + Math.PI / 2;
        });
      }
    } else if (a.type === 'dark_attraction') {
      a.t = (a.t || 0) + dt * 2.6;
      a.beacon.rotation.y += dt * 2.2;
      a.beacon.position.y = (a.beacon.userData.baseY || (a.beacon.userData.baseY = a.beacon.position.y)) + Math.sin(a.t) * 0.25;
    }
  }

  return {
    createHuman,
    animateHuman,
    createEmojiSprite,
    updateEmojiSprite,
    createNameTag,
    buildModel,
    animateBuilding
  };
})();
