'use strict';

// Procedural PBR-style Canvas Texture Library
// Lightweight for Samsung Galaxy Tab A8 while delivering crisp, semi-realistic surfaces.
window.ParkTextures = (function () {
  const cache = {};

  function makeCanvas(size = 256) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function configure(canvas, repeatX = 1, repeatY = 1, isSRGB = true) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isSRGB && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    return tex;
  }

  function grass(repeat = 24) {
    const key = 'grass_' + repeat;
    if (cache[key]) return cache[key];
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#4e9444';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle mowed stripes
    ctx.fillStyle = 'rgba(130, 195, 90, 0.14)';
    ctx.fillRect(0, 0, 128, 256);

    // Organic grass tufts & grain
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 1 + Math.random() * 2.5;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(60, 120, 48, 0.32)' : 'rgba(135, 200, 88, 0.25)';
      ctx.fillRect(x, y, r, r * 1.4);
    }

    const tex = configure(c, repeat, repeat);
    cache[key] = tex;
    return tex;
  }

  function stonePath() {
    if (cache.stonePath) return cache.stonePath;
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#b9b1a2';
    ctx.fillRect(0, 0, 256, 256);

    const rows = 8;
    const cols = 4;
    const rh = 256 / rows;
    const cw = 256 / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw / 2);
      for (let col = -1; col <= cols; col++) {
        const x = col * cw + offset + 2;
        const y = r * rh + 2;
        const shade = 200 + Math.floor((Math.sin(r * 13 + col * 7) * 0.5 + 0.5) * 32);
        ctx.fillStyle = `rgb(${shade}, ${shade - 7}, ${shade - 18})`;
        ctx.fillRect(x, y, cw - 4, rh - 4);
        ctx.strokeStyle = 'rgba(110, 102, 92, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, cw - 4, rh - 4);
      }
    }
    const tex = configure(c, 1, 1);
    cache.stonePath = tex;
    return tex;
  }

  function asphalt() {
    if (cache.asphalt) return cache.asphalt;
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#474c54';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2000; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 58 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
    // Sidewalk edge markings
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(8, 0, 6, 256);
    ctx.fillRect(242, 0, 6, 256);
    const tex = configure(c, 1, 1);
    cache.asphalt = tex;
    return tex;
  }

  function brick(baseColor = '#a85b46') {
    const key = 'brick_' + baseColor;
    if (cache[key]) return cache[key];
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d6cfc4';
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8, cols = 4;
    const rh = 256 / rows, cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let col = -1; col <= cols; col++) {
        ctx.fillStyle = baseColor;
        ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
        ctx.fillStyle = `rgba(0,0,0,${(Math.sin(r * 9 + col * 5) * 0.5 + 0.5) * 0.16})`;
        ctx.fillRect(col * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
    const tex = configure(c, 2, 1);
    cache[key] = tex;
    return tex;
  }

  function awning(colorA = '#dc2626', colorB = '#fff7ed') {
    const key = 'awning_' + colorA + '_' + colorB;
    if (cache[key]) return cache[key];
    const c = makeCanvas(128);
    const ctx = c.getContext('2d');
    const stripes = 8;
    const sw = 128 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw, 128);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 108, 128, 20);
    const tex = configure(c, 2, 1);
    cache[key] = tex;
    return tex;
  }

  function roofTiles(color = '#b45309') {
    const key = 'roof_' + color;
    if (cache[key]) return cache[key];
    const c = makeCanvas(128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, y + 13, 128, 3);
      for (let x = (y / 16 % 2) * 16; x < 128; x += 32) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(x + 2, y + 2, 12, 10);
      }
    }
    const tex = configure(c, 3, 2);
    cache[key] = tex;
    return tex;
  }

  function wood() {
    if (cache.wood) return cache.wood;
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9a6b43';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(52,32,16,0.35)';
      ctx.fillRect(0, y, 256, 2);
      ctx.fillStyle = `rgba(255,220,175,${0.04 + (y % 64 === 0 ? 0.05 : 0)})`;
      ctx.fillRect(0, y + 2, 256, 28);
    }
    const tex = configure(c, 2, 2);
    cache.wood = tex;
    return tex;
  }

  function plaster(color = '#f8f5ef') {
    const key = 'plaster_' + color;
    if (cache[key]) return cache[key];
    const c = makeCanvas(128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 600; i++) {
      const v = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)';
      ctx.fillStyle = v;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
    }
    const tex = configure(c, 1, 1);
    cache[key] = tex;
    return tex;
  }

  function water() {
    if (cache.water) return cache.water;
    const c = makeCanvas(256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 36; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.strokeStyle = 'rgba(224,242,254,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + Math.random() * 18, 5 + Math.random() * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = configure(c, 2, 2);
    cache.water = tex;
    return tex;
  }

  function signTexture(title, bg = '#1e293b', fg = '#fef08a') {
    const key = `sign_${title}_${bg}_${fg}`;
    if (cache[key]) return cache[key];
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = fg;
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 14), 128, 34);
    const tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    cache[key] = tex;
    return tex;
  }

  return { grass, stonePath, asphalt, brick, awning, roofTiles, wood, plaster, water, signTexture };
})();
