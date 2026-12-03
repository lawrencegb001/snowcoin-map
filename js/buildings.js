/* Isometric buildings and roads for the locked catalog.
   Anchor is the front/south corner. City halls are the approved sprite, drawn by app.js. */
(() => {
  "use strict";

  const TILE_W = 56;
  const TILE_H = 28;
  const BASE = 6;

  function iso(x, y) {
    return { sx: (x - y) * (TILE_W / 2), sy: (x + y) * (TILE_H / 2) };
  }

  function mix(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function quad(c, a, b, d, e, color) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(d.x, d.y);
    c.lineTo(e.x, e.y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  function tri(c, a, b, d, color) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(d.x, d.y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }

  function strokePoly(c, pts, color, width) {
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.closePath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  function corners(x, y, z) {
    const p = iso(x, y);
    const oy = p.sy - z;
    const ox = p.sx;
    return {
      n: { x: ox, y: oy },
      e: { x: ox + TILE_W / 2, y: oy + TILE_H / 2 },
      s: { x: ox, y: oy + TILE_H },
      w: { x: ox - TILE_W / 2, y: oy + TILE_H / 2 },
    };
  }

  function shadeHex(hex, amt) {
    const p = parseInt(String(hex).replace("#", ""), 16);
    const adj = (v) => Math.max(0, Math.min(255, (v || 0) + amt));
    const r = adj((p >> 16) & 255);
    const g = adj((p >> 8) & 255);
    const b = adj(p & 255);
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
  }

  function rect(w, d) {
    const tiles = [];
    for (let x = 1 - w; x <= 0; x++) {
      for (let y = 1 - d; y <= 0; y++) tiles.push([x, y]);
    }
    return tiles;
  }

  const SHAPE = {
    "1x1": rect(1, 1),
    "1x2": rect(1, 2),
    "1x3": rect(1, 3),
    "2x2": rect(2, 2),
    "2x3": rect(2, 3),
    "2x4": rect(2, 4),
    "2x5": rect(2, 5),
    "3x3": rect(3, 3),
    "3x4": rect(3, 4),
    "4x4": rect(4, 4),
    L: [
      [0, 0],
      [-1, 0],
      [0, -1],
    ],
    "5c": [
      [0, 0],
      [0, -1],
      [0, -2],
      [-1, 0],
      [-1, -1],
    ],
    "7c": [
      [0, 0],
      [0, -1],
      [0, -2],
      [-1, 0],
      [-1, -1],
      [-1, -2],
      [-2, -1],
    ],
  };

  const ROADS = {
    alley: 1,
    city_road: 1,
    walkway: 1,
    boulevard: 2,
    promenade: 2,
    expressway: 2,
  };

  const SPEC = {
    city_hall: { shape: "2x3", h: 70, symbol: "hall", extra: 60 },
    clock_tower: { shape: "1x1", h: 78, symbol: "clock", extra: 28 },
    warehouse: { shape: "1x2", h: 22, roof: "gable", symbol: "door" },
    workshop: { shape: "2x2", h: 26, roof: "gable", symbol: "chimney" },
    shop: { shape: "1x1", h: 20, symbol: "awning" },
    conveni: { shape: "1x1", h: 22, symbol: "glass" },
    cha_chaan_teng: { shape: "1x1", h: 22, symbol: "cafe" },
    pharmacy: { shape: "1x1", h: 20, symbol: "cross" },
    bakery: { shape: "1x1", h: 20, roof: "gable", symbol: "chimney" },
    barber: { shape: "1x1", h: 20, symbol: "pole" },
    clinic: { shape: "1x1", h: 24, symbol: "cross" },
    bank: { shape: "1x1", h: 32, symbol: "columns" },
    supermarket: { shape: "2x4", h: 24, symbol: "sign" },
    market: { shape: "L", h: 10, symbol: "stalls" },
    bus_stop: { shape: "1x1", h: 6, symbol: "shelter" },
    post_office: { shape: "1x2", h: 24, symbol: "mail" },
    police: { shape: "1x3", h: 32, symbol: "badge" },
    fire_station: { shape: "2x2", h: 26, symbol: "fire", extra: 22 },
    library: { shape: "5c", h: 30, symbol: "columns" },
    park: { shape: "7c", h: 2, symbol: "park" },
    school: { shape: "3x3", h: 34, symbol: "flag", extra: 18 },
    hospital: { shape: "3x4", h: 40, symbol: "cross" },
    playground: { shape: "L", h: 2, symbol: "play" },
    restaurant: { shape: "5c", h: 30, roof: "gable", symbol: "lantern" },
    cinema: { shape: "2x3", h: 28, symbol: "marquee" },
    museum: { shape: "2x4", h: 32, symbol: "columns" },
    hotel: { shape: "2x5", h: 58, symbol: "sign" },
    stadium: { shape: "4x4", h: 14, symbol: "bowl" },
    parking: { shape: "1x2", h: 2, symbol: "lot" },
    metro: { shape: "1x3", h: 16, symbol: "metro" },
    pier: { shape: "2x2", h: 5, symbol: "deck" },
    power_plant: { shape: "2x4", h: 26, symbol: "stacks", extra: 30 },
    train_station: { shape: "2x5", h: 28, symbol: "arch" },
    seaport: { shape: "3x4", h: 18, symbol: "crane", extra: 34 },
    airport: { shape: "4x4", h: 18, symbol: "runway", extra: 22 },
    farm: { shape: "2x2", h: 16, symbol: "field" },
    factory: { shape: "2x4", h: 28, roof: "gable", symbol: "stacks", extra: 26 },
    lab: { shape: "2x3", h: 30, symbol: "dome", extra: 16 },
    data_center: { shape: "2x2", h: 32, symbol: "vents" },
    tv_station: { shape: "5c", h: 26, symbol: "mast", extra: 46 },
    university: { shape: "3x4", h: 34, symbol: "quad" },
    house: { shape: "1x2", h: 24, roof: "gable" },
    townhouse: { shape: "1x3", h: 26, roof: "gable" },
    apartment: { shape: "2x2", h: 48, symbol: "sign" },
    dorm: { shape: "5c", h: 36, symbol: "sign" },
    nursing_home: { shape: "2x3", h: 22, symbol: "garden" },
    mansion: { shape: "2x4", h: 28, roof: "gable", symbol: "columns" },
    estate: { shape: "3x3", h: 30, roof: "gable", symbol: "towers", extra: 16 },
  };

  function rel(id) {
    if (ROADS[id]) {
      const width = ROADS[id];
      const tiles = [];
      const len = width === 2 ? 3 : 4;
      for (let i = 0; i < len; i++) {
        tiles.push([-i, 0]);
        if (width === 2) tiles.push([-i, -1]);
      }
      return tiles;
    }
    const spec = SPEC[id];
    return spec ? SHAPE[spec.shape] : SHAPE["1x1"];
  }

  function tilesFor(id, ax, ay) {
    return rel(id).map(([dx, dy]) => ({ x: ax + dx, y: ay + dy }));
  }

  function liftFor(id) {
    if (id === "city_hall") return 130;
    if (ROADS[id]) return 8;
    const spec = SPEC[id] || { h: 24 };
    return BASE + (spec.h || 24) + (spec.extra || 12);
  }

  function key(x, y) {
    return `${x},${y}`;
  }

  function has(set, x, y) {
    return set.has(key(x, y));
  }

  function extrude(ctx, tiles, height, accent, roof) {
    const set = new Set(tiles.map((t) => key(t.x, t.y)));
    const ivory = "#f7f4ee";
    const leftC = "#e7e1d6";
    const rightC = "#ddd4c6";
    const roofC = "#fbfaf6";
    const sorted = tiles.slice().sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const t of sorted) {
      const b = corners(t.x, t.y, BASE);
      const top = corners(t.x, t.y, BASE + height);
      if (!has(set, t.x, t.y + 1)) quad(ctx, b.w, b.s, top.s, top.w, leftC);
      if (!has(set, t.x + 1, t.y)) quad(ctx, b.s, b.e, top.e, top.s, rightC);
      if (roof === "gable") {
        const rn = { x: top.n.x, y: top.n.y - 10 };
        const rs = { x: top.s.x, y: top.s.y - 10 };
        quad(ctx, top.w, top.n, rn, rs, "#f3eee6");
        quad(ctx, top.e, top.n, rn, rs, roofC);
        ctx.beginPath();
        ctx.moveTo(rn.x, rn.y);
        ctx.lineTo(rs.x, rs.y);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else {
        quad(ctx, top.n, top.e, top.s, top.w, roofC);
      }
      strokePoly(ctx, [top.n, top.e, top.s, top.w], accent, 1.15);
    }
    return set;
  }

  function wallPoint(x, y, height, face, u, v) {
    const b = corners(x, y, BASE);
    const top = corners(x, y, BASE + height);
    const bottom = face === "left" ? mix(b.w, b.s, u) : mix(b.s, b.e, u);
    const up = face === "left" ? mix(top.w, top.s, u) : mix(top.s, top.e, u);
    return mix(bottom, up, v);
  }

  function faceQuad(ctx, x, y, height, face, u0, u1, v0, v1, color) {
    quad(
      ctx,
      wallPoint(x, y, height, face, u0, v0),
      wallPoint(x, y, height, face, u1, v0),
      wallPoint(x, y, height, face, u1, v1),
      wallPoint(x, y, height, face, u0, v1),
      color
    );
  }

  function windows(ctx, tiles, height, set) {
    if (height < 14) return;
    const glass = "#d5e4ee";
    const frame = "#8d8374";
    for (const t of tiles) {
      if (!has(set, t.x, t.y + 1)) {
        faceQuad(ctx, t.x, t.y, height, "left", 0.18, 0.4, 0.42, 0.72, glass);
        faceQuad(ctx, t.x, t.y, height, "left", 0.6, 0.82, 0.42, 0.72, glass);
        strokeFace(ctx, t.x, t.y, height, "left", 0.18, 0.4, 0.42, 0.72, frame);
        strokeFace(ctx, t.x, t.y, height, "left", 0.6, 0.82, 0.42, 0.72, frame);
      }
      if (!has(set, t.x + 1, t.y)) {
        faceQuad(ctx, t.x, t.y, height, "right", 0.18, 0.4, 0.42, 0.72, glass);
        faceQuad(ctx, t.x, t.y, height, "right", 0.58, 0.8, 0.42, 0.72, glass);
      }
    }
  }

  function strokeFace(ctx, x, y, height, face, u0, u1, v0, v1, color) {
    const pts = [
      wallPoint(x, y, height, face, u0, v0),
      wallPoint(x, y, height, face, u1, v0),
      wallPoint(x, y, height, face, u1, v1),
      wallPoint(x, y, height, face, u0, v1),
    ];
    strokePoly(ctx, pts, color, 0.8);
  }

  function door(ctx, x, y, height, accent) {
    faceQuad(ctx, x, y, height, "left", 0.38, 0.62, 0.02, 0.48, "#2c241c");
    strokeFace(ctx, x, y, height, "left", 0.36, 0.64, 0.0, 0.5, accent);
  }

  function awning(ctx, x, y, height, accent) {
    const a = wallPoint(x, y, height, "left", 0.08, 0.55);
    const b = wallPoint(x, y, height, "left", 0.92, 0.55);
    const c = { x: b.x - 2, y: b.y + 7 };
    const d = { x: a.x - 2, y: a.y + 7 };
    quad(ctx, a, b, c, d, accent);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = "#f7f4ee";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  function crossMark(ctx, x, y, height, accent) {
    const p = wallPoint(x, y, height, "right", 0.5, 0.62);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p.x - 4, p.y);
    ctx.lineTo(p.x + 4, p.y);
    ctx.moveTo(p.x, p.y - 5);
    ctx.lineTo(p.x, p.y + 5);
    ctx.stroke();
  }

  function spire(ctx, x, y, height, accent, rise) {
    const top = corners(x, y, BASE + height);
    const c = mix(mix(top.n, top.s, 0.5), mix(top.w, top.e, 0.5), 0.5);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x, c.y - rise);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.x, c.y - rise, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    return c;
  }

  function clock(ctx, x, y, height, accent) {
    const top = corners(x, y, BASE + height);
    const c = mix(top.n, top.s, 0.45);
    ctx.beginPath();
    ctx.arc(c.x, c.y - 6, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fbfaf6";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 6);
    ctx.lineTo(c.x, c.y - 10);
    ctx.moveTo(c.x, c.y - 6);
    ctx.lineTo(c.x + 3.2, c.y - 5);
    ctx.stroke();
    spire(ctx, x, y, height + 8, accent, 16);
  }

  function chimney(ctx, x, y, height, accent) {
    const top = corners(x, y, BASE + height);
    const p = mix(top.n, top.e, 0.35);
    quad(ctx, { x: p.x - 2, y: p.y }, { x: p.x + 2, y: p.y }, { x: p.x + 2, y: p.y - 10 }, { x: p.x - 2, y: p.y - 10 }, "#efe8dc");
    ctx.fillStyle = accent;
    ctx.fillRect(p.x - 2.4, p.y - 12, 4.8, 2);
  }

  function columns(ctx, x, y, height, accent) {
    for (let i = 0; i < 3; i++) {
      const u = 0.22 + i * 0.28;
      const foot = wallPoint(x, y, height, "left", u, 0.02);
      const cap = wallPoint(x, y, height, "left", u, 0.62);
      ctx.beginPath();
      ctx.moveTo(foot.x, foot.y);
      ctx.lineTo(cap.x, cap.y);
      ctx.strokeStyle = "#f7f4ee";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cap.x, cap.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function tree(ctx, x, y, h) {
    const top = corners(x, y, BASE);
    const c = mix(mix(top.n, top.s, 0.5), mix(top.w, top.e, 0.5), 0.5);
    tri(ctx, { x: c.x - 6, y: c.y + 2 }, { x: c.x + 6, y: c.y + 2 }, { x: c.x, y: c.y - h }, "#2f6b3c");
    tri(ctx, { x: c.x - 4, y: c.y - 2 }, { x: c.x + 4, y: c.y - 2 }, { x: c.x, y: c.y - h - 4 }, "#3e8a4c");
  }

  function stalls(ctx, tiles, accent) {
    const cloth = ["#f7f4ee", accent, "#f3efe6"];
    for (const t of tiles) {
      const floor = corners(t.x, t.y, BASE);
      quad(ctx, floor.n, floor.e, floor.s, floor.w, "#efe6d4");
      strokePoly(ctx, [floor.n, floor.e, floor.s, floor.w], "rgba(16,40,24,0.28)", 0.7);
    }
    tiles.forEach((t, i) => {
      const top = corners(t.x, t.y, BASE + 2);
      const c = mix(mix(top.n, top.s, 0.55), mix(top.w, top.e, 0.5), 0.5);
      const rise = 12;
      quad(
        ctx,
        { x: c.x - 12, y: c.y + 2 },
        { x: c.x + 10, y: c.y + 4 },
        { x: c.x + 8, y: c.y - rise },
        { x: c.x - 10, y: c.y - rise + 2 },
        cloth[i % cloth.length]
      );
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = "#cfc6b8";
      ctx.beginPath();
      ctx.moveTo(c.x - 10, c.y + 8);
      ctx.lineTo(c.x - 10, c.y - rise + 2);
      ctx.moveTo(c.x + 8, c.y + 8);
      ctx.lineTo(c.x + 8, c.y - rise);
      ctx.stroke();
      quad(
        ctx,
        { x: c.x - 8, y: c.y + 8 },
        { x: c.x + 7, y: c.y + 9 },
        { x: c.x + 7, y: c.y + 4 },
        { x: c.x - 8, y: c.y + 3 },
        "#efe6d4"
      );
    });
  }

  function park(ctx, tiles) {
    for (const t of tiles) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#5d9a62");
      strokePoly(ctx, [top.n, top.e, top.s, top.w], "rgba(255,255,255,0.35)", 0.8);
    }
    const spots = tiles.filter((_, i) => i % 2 === 0);
    for (const t of spots) tree(ctx, t.x, t.y, 16);
    if (tiles[0]) {
      const path = corners(tiles[0].x, tiles[0].y, BASE + 2);
      ctx.beginPath();
      ctx.moveTo(path.n.x, path.n.y);
      ctx.lineTo(path.s.x, path.s.y);
      ctx.strokeStyle = "#e7d7b0";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function play(ctx, tiles, accent) {
    for (const t of tiles) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#e7d3a1");
    }
    const a = tiles[0];
    if (!a) return;
    const top = corners(a.x, a.y, BASE + 2);
    const c = mix(top.n, top.s, 0.6);
    tri(ctx, { x: c.x - 8, y: c.y + 4 }, { x: c.x + 6, y: c.y + 2 }, { x: c.x - 2, y: c.y - 10 }, accent);
    ctx.strokeStyle = "#f7f4ee";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c.x + 8, c.y + 6);
    ctx.lineTo(c.x + 8, c.y - 8);
    ctx.moveTo(c.x + 4, c.y - 6);
    ctx.lineTo(c.x + 12, c.y - 6);
    ctx.stroke();
  }

  function lot(ctx, tiles, accent) {
    for (const t of tiles) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#d5d8dc");
      ctx.beginPath();
      ctx.moveTo(mix(top.w, top.n, 0.3).x, mix(top.w, top.n, 0.3).y);
      ctx.lineTo(mix(top.s, top.e, 0.3).x, mix(top.s, top.e, 0.3).y);
      ctx.moveTo(mix(top.w, top.n, 0.6).x, mix(top.w, top.n, 0.6).y);
      ctx.lineTo(mix(top.s, top.e, 0.6).x, mix(top.s, top.e, 0.6).y);
      ctx.strokeStyle = "#f7f4ee";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      strokePoly(ctx, [top.n, top.e, top.s, top.w], accent, 1);
    }
  }

  function deck(ctx, tiles, accent) {
    const set = new Set(tiles.map((t) => key(t.x, t.y)));
    const sorted = tiles.slice().sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const t of sorted) {
      const b = corners(t.x, t.y, BASE);
      const top = corners(t.x, t.y, BASE + 4);
      if (!has(set, t.x, t.y + 1)) quad(ctx, b.w, b.s, top.s, top.w, "#a68455");
      if (!has(set, t.x + 1, t.y)) quad(ctx, b.s, b.e, top.e, top.s, "#b89564");
      quad(ctx, top.n, top.e, top.s, top.w, "#c4a06a");
      ctx.beginPath();
      for (let i = 1; i <= 3; i++) {
        const a = mix(top.n, top.w, i / 4);
        const b = mix(top.e, top.s, i / 4);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = "#8d6a3e";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      strokePoly(ctx, [top.n, top.e, top.s, top.w], accent, 1.1);
    }
  }

  function bowl(ctx, tiles, accent) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let cx = 0;
    let cy = 0;
    const sorted = tiles.slice().sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const t of sorted) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#e4ddd2");
      for (const p of [top.n, top.e, top.s, top.w]) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      const m = mix(top.n, top.s, 0.5);
      cx += m.x;
      cy += m.y;
    }
    cx /= tiles.length;
    cy /= tiles.length;
    const rx = (maxX - minX) * 0.32;
    const ry = (maxY - minY) * 0.28;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f7f2";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.62, ry * 0.58, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#7fbf6a";
    ctx.fill();
  }

  function runway(ctx, tiles, accent) {
    const terminal = tiles.filter((t) => t.x >= tiles.reduce((m, n) => Math.max(m, n.x), -99) - 1);
    const field = tiles.filter((t) => !terminal.includes(t));
    for (const t of field) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#3c4148");
      ctx.beginPath();
      ctx.moveTo(top.n.x, top.n.y);
      ctx.lineTo(top.s.x, top.s.y);
      ctx.strokeStyle = "#f4f4f4";
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (terminal.length) {
      extrude(ctx, terminal, 20, accent, "flat");
      windows(ctx, terminal, 20, new Set(terminal.map((t) => key(t.x, t.y))));
      spire(ctx, terminal[terminal.length - 1].x, terminal[terminal.length - 1].y, 20, accent, 18);
    }
  }

  function field(ctx, tiles, accent) {
    const barn = tiles.filter((t) => t.x === Math.max(...tiles.map((n) => n.x)) && t.y === Math.max(...tiles.map((n) => n.y)));
    const plots = tiles.filter((t) => !barn.includes(t));
    for (const t of plots) {
      const top = corners(t.x, t.y, BASE);
      quad(ctx, top.n, top.e, top.s, top.w, "#c6a15a");
      ctx.beginPath();
      ctx.moveTo(top.w.x, top.w.y);
      ctx.lineTo(top.e.x, top.e.y);
      ctx.strokeStyle = "#6ea14e";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (barn[0]) {
      extrude(ctx, barn, 18, accent, "gable");
      door(ctx, barn[0].x, barn[0].y, 18, accent);
    }
  }

  function crane(ctx, x, y, height, accent) {
    const top = corners(x, y, BASE + height);
    const c = top.e;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + 4, c.y - 28);
    ctx.lineTo(c.x + 22, c.y - 24);
    ctx.moveTo(c.x + 14, c.y - 25);
    ctx.lineTo(c.x + 14, c.y - 8);
    ctx.stroke();
  }

  function mast(ctx, x, y, height, accent) {
    spire(ctx, x, y, height, accent, 36);
    const top = corners(x, y, BASE + height);
    const c = mix(top.n, top.s, 0.5);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - 8, c.y - 20);
    ctx.lineTo(c.x + 8, c.y - 16);
    ctx.moveTo(c.x - 6, c.y - 28);
    ctx.lineTo(c.x + 6, c.y - 24);
    ctx.stroke();
  }

  function signBand(ctx, tiles, height, accent, name, zoom) {
    const front = tiles.reduce((a, b) => (a.y > b.y ? a : b));
    faceQuad(ctx, front.x, front.y, height, "left", 0.08, 0.92, 0.72, 0.9, accent);
    if (zoom >= 0.7 && name) {
      const p = wallPoint(front.x, front.y, height, "left", 0.5, 0.81);
      ctx.save();
      ctx.font = '600 8px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1a312a";
      ctx.fillText(name, p.x, p.y);
      ctx.restore();
    }
  }

  function dome(ctx, x, y, height, accent) {
    const top = corners(x, y, BASE + height);
    const c = mix(mix(top.n, top.s, 0.4), mix(top.w, top.e, 0.5), 0.5);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - 4, 10, 7, -0.4, Math.PI, Math.PI * 2);
    ctx.fillStyle = "#fbfaf6";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    spire(ctx, x, y, height + 6, accent, 8);
  }

  function symbolPass(ctx, id, tiles, height, accent, zoom, name) {
    const spec = SPEC[id];
    const anchor = tiles.reduce((a, b) => (a.x + a.y > b.x + b.y ? a : b));
    const symbol = spec.symbol;
    if (symbol === "stalls") return stalls(ctx, tiles, accent);
    if (symbol === "park") return park(ctx, tiles);
    if (symbol === "play") return play(ctx, tiles, accent);
    if (symbol === "lot") return lot(ctx, tiles, accent);
    if (symbol === "deck") return deck(ctx, tiles, accent);
    if (symbol === "bowl") return bowl(ctx, tiles, accent);
    if (symbol === "runway") return runway(ctx, tiles, accent);
    if (symbol === "field") return field(ctx, tiles, accent);
    if (symbol === "shelter") {
      const floor = corners(anchor.x, anchor.y, BASE);
      quad(ctx, floor.n, floor.e, floor.s, floor.w, "#f4efe6");
      strokePoly(ctx, [floor.n, floor.e, floor.s, floor.w], "rgba(16,40,24,0.28)", 0.8);
      const top = corners(anchor.x, anchor.y, BASE + 2);
      quad(ctx, top.n, top.e, { x: top.s.x, y: top.s.y - 8 }, { x: top.w.x, y: top.w.y - 10 }, "#f7f4ee");
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      return;
    }
    const set = extrude(ctx, tiles, height, accent, spec.roof || "flat");
    if (zoom >= 0.42 && height >= 16) windows(ctx, tiles, height, set);
    if (zoom >= 0.42 && symbol !== "lot") door(ctx, anchor.x, anchor.y, height, accent);
    if (symbol === "clock") clock(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "chimney") chimney(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "awning" || symbol === "cafe" || symbol === "glass") awning(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "cross") crossMark(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "columns") columns(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "pole") {
      const p = wallPoint(anchor.x, anchor.y, height, "right", 0.82, 0.2);
      ctx.fillStyle = accent;
      ctx.fillRect(p.x, p.y - 16, 2.2, 16);
      ctx.fillStyle = "#f7f4ee";
      ctx.fillRect(p.x, p.y - 11, 2.2, 4);
    } else if (symbol === "mail") {
      faceQuad(ctx, anchor.x, anchor.y, height, "right", 0.62, 0.86, 0.35, 0.58, accent);
    } else if (symbol === "badge") {
      const p = wallPoint(anchor.x, anchor.y, height, "right", 0.5, 0.7);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    } else if (symbol === "fire") {
      spire(ctx, anchor.x, anchor.y, height, accent, 20);
      faceQuad(ctx, anchor.x, anchor.y, height, "right", 0.15, 0.85, 0.05, 0.42, "#3a4048");
    } else if (symbol === "flag") {
      spire(ctx, anchor.x, anchor.y, height, accent, 16);
      const p = wallPoint(anchor.x, anchor.y, height, "left", 0.2, 0.9);
      tri(ctx, p, { x: p.x + 8, y: p.y + 2 }, { x: p.x, y: p.y + 5 }, accent);
    } else if (symbol === "lantern") {
      const top = corners(anchor.x, anchor.y, BASE + height);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(top.s.x, top.s.y - 6, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (symbol === "marquee") {
      awning(ctx, anchor.x, anchor.y, height, accent);
      signBand(ctx, tiles, height, accent, name, zoom);
    } else if (symbol === "sign") signBand(ctx, tiles, height, accent, name, zoom);
    else if (symbol === "metro") {
      awning(ctx, anchor.x, anchor.y, height, accent);
      const p = wallPoint(anchor.x, anchor.y, height, "left", 0.5, 0.78);
      ctx.fillStyle = "#1a312a";
      ctx.font = '700 9px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("M", p.x, p.y);
    } else if (symbol === "stacks") {
      chimney(ctx, anchor.x, anchor.y, height, "#cfd6dc");
      const other = tiles.find((t) => t !== anchor) || anchor;
      chimney(ctx, other.x, other.y, height, accent);
    } else if (symbol === "arch") {
      const mid = tiles[Math.floor(tiles.length / 2)];
      dome(ctx, mid.x, mid.y, height, accent);
    } else if (symbol === "crane") crane(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "dome") dome(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "vents") {
      const top = corners(anchor.x, anchor.y, BASE + height);
      for (let i = 0; i < 3; i++) {
        const p = mix(top.w, top.e, 0.3 + i * 0.2);
        ctx.fillStyle = accent;
        ctx.fillRect(p.x - 4, p.y - 2, 8, 2);
      }
    } else if (symbol === "mast") mast(ctx, anchor.x, anchor.y, height, accent);
    else if (symbol === "quad") {
      columns(ctx, anchor.x, anchor.y, height, accent);
      if (tiles.length > 4) tree(ctx, tiles[2].x, tiles[2].y, 14);
    } else if (symbol === "garden") tree(ctx, tiles[0].x, tiles[0].y, 12);
    else if (symbol === "towers") {
      spire(ctx, anchor.x, anchor.y, height, accent, 14);
      const back = tiles.reduce((a, b) => (a.x + a.y < b.x + b.y ? a : b));
      spire(ctx, back.x, back.y, height, accent, 12);
    }
    if (symbol === "cafe") {
      const p = wallPoint(anchor.x, anchor.y, height, "right", 0.3, 0.65);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    if (symbol === "glass") {
      faceQuad(ctx, anchor.x, anchor.y, height, "left", 0.12, 0.88, 0.15, 0.5, "#d5e8f2");
    }
  }

  function draw(ctx, id, ax, ay, accent, zoom, name) {
    if (id === "city_hall" || ROADS[id]) return;
    const spec = SPEC[id];
    if (!spec) return;
    const tiles = tilesFor(id, ax, ay);
    symbolPass(ctx, id, tiles, spec.h, accent || "#C6A15A", zoom, name || "");
  }

  function drawRoadTile(ctx, id, x, y, accent, set) {
    const top = corners(x, y, BASE);
    const curb = accent || "#C6A15A";
    if (id === "alley") {
      quad(ctx, top.n, top.e, top.s, top.w, "#e6ddd0");
      const a = mix(top.n, top.s, 0.5);
      ctx.beginPath();
      ctx.moveTo(top.n.x, top.n.y);
      ctx.lineTo(top.s.x, top.s.y);
      ctx.strokeStyle = "#b7ab9b";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      void a;
    } else if (id === "city_road") {
      quad(ctx, top.n, top.e, top.s, top.w, "#3e444c");
      ctx.beginPath();
      ctx.moveTo(top.n.x, top.n.y);
      ctx.lineTo(top.s.x, top.s.y);
      ctx.strokeStyle = "#f0d56a";
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.setLineDash([]);
      strokePoly(ctx, [top.n, top.e, top.s, top.w], "rgba(255,255,255,0.55)", 0.9);
    } else if (id === "walkway") {
      quad(ctx, top.n, top.e, top.s, top.w, "#f6f1e6");
      ctx.beginPath();
      ctx.moveTo(mix(top.n, top.e, 0.5).x, mix(top.n, top.e, 0.5).y);
      ctx.lineTo(mix(top.w, top.s, 0.5).x, mix(top.w, top.s, 0.5).y);
      ctx.moveTo(mix(top.n, top.w, 0.5).x, mix(top.n, top.w, 0.5).y);
      ctx.lineTo(mix(top.e, top.s, 0.5).x, mix(top.e, top.s, 0.5).y);
      ctx.strokeStyle = "#ddd3c4";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = curb;
      ctx.beginPath();
      ctx.arc(top.n.x, top.n.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === "boulevard") {
      quad(ctx, top.n, top.e, top.s, top.w, "#efe8dc");
      const inner = has(set, x, y - 1) ? "n" : has(set, x, y + 1) ? "s" : null;
      if (inner === "n" || has(set, x, y + 1) === false && has(set, x, y - 1)) {
        const bandA = mix(top.n, top.w, 0.2);
        const bandB = mix(top.n, top.e, 0.2);
        quad(ctx, top.n, bandB, mix(bandB, top.s, 0.28), mix(bandA, top.w, 0.15), "#3f8f4e");
        tree(ctx, x, y, 11);
      }
      strokePoly(ctx, [top.n, top.e, top.s, top.w], curb, 1);
    } else if (id === "promenade") {
      quad(ctx, top.n, top.e, top.s, top.w, "#d7b07a");
      ctx.beginPath();
      for (let i = 1; i <= 3; i++) {
        const a = mix(top.n, top.w, i / 4);
        const b = mix(top.e, top.s, i / 4);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.strokeStyle = "#8d6a3e";
      ctx.lineWidth = 0.7;
      ctx.stroke();
      const rail = has(set, x, y + 1) ? [top.n, top.e] : [top.w, top.s];
      ctx.beginPath();
      ctx.moveTo(rail[0].x, rail[0].y);
      ctx.lineTo(rail[1].x, rail[1].y);
      ctx.strokeStyle = "#f7f4ee";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (id === "expressway") {
      quad(ctx, top.n, top.e, top.s, top.w, "#2c3138");
      ctx.beginPath();
      const left = mix(top.w, top.s, 0.35);
      const left2 = mix(top.n, top.e, 0.35);
      const right = mix(top.w, top.s, 0.65);
      const right2 = mix(top.n, top.e, 0.65);
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(left2.x, left2.y);
      ctx.moveTo(right.x, right.y);
      ctx.lineTo(right2.x, right2.y);
      ctx.strokeStyle = "#f4f4f4";
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.setLineDash([]);
      if (has(set, x, y - 1) || has(set, x, y + 1)) {
        ctx.beginPath();
        ctx.moveTo(top.n.x, top.n.y);
        ctx.lineTo(top.e.x, top.e.y);
        ctx.strokeStyle = "#d9d4cc";
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }
    strokePoly(ctx, [top.n, top.e, top.s, top.w], "rgba(16,40,24,0.28)", 0.6);
  }

  function drawRoads(ctx, id, tiles, accent) {
    if (!ROADS[id]) return;
    const set = new Set(tiles.map((t) => key(t.x, t.y)));
    const sorted = tiles.slice().sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const t of sorted) drawRoadTile(ctx, id, t.x, t.y, accent, set);
  }

  window.SnowBuildings = {
    tilesFor,
    draw,
    drawRoads,
    liftFor,
    isRoad: (id) => !!ROADS[id],
    spec: SPEC,
  };
})();
