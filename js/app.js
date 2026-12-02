(() => {
  "use strict";

  let MAP_SIZE = 120;
  const TILE_W = 56;
  const TILE_H = 28;
  const WATER_BORDER = 8;
  const LAND_TOP = 6;
  const HALL_LIFT = 52;

  const $ = (id) => document.getElementById(id);

  const els = {
    canvas: $("map"),
    minimap: $("minimap"),
    legend: $("legend"),
    ledger: $("ledger"),
    boardTable: $("board-table"),
    boardNote: $("board-note"),
    updated: $("updated-label"),
    tileCard: $("tile-card"),
    tileCardClose: $("tile-card-close"),
    tileCoord: $("tile-coord"),
    tileOwner: $("tile-owner"),
    tileExtra: $("tile-extra"),
    loadError: $("load-error"),
    panelToggle: $("panel-toggle"),
    panelClose: $("panel-close"),
    panelBackdrop: $("panel-backdrop"),
    panel: $("panel"),
  };

  const panelQuery = window.matchMedia("(max-width: 860px)");

  const ctx = els.canvas.getContext("2d", { alpha: false });
  const mctx = els.minimap.getContext("2d", { alpha: false });

  const state = {
    meta: null,
    players: [],
    playerById: new Map(),
    tiles: new Map(),
    board: null,
    ledger: [],
    water: new Set(),
    tileCost: 300,
    updatedAt: "",
    camera: { x: 0, y: 0, zoom: 1 },
    hover: null,
    selected: null,
    dirty: true,
    dragging: false,
    dragMoved: false,
    gestureMulti: false,
    tapPointerId: null,
    tapStart: null,
    tapTile: null,
    pointers: new Map(),
    pinchStart: null,
    dpr: 1,
  };

  function tileKey(x, y) {
    return `${x},${y}`;
  }

  const DIRS4 = [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ];

  function isWater(x, y) {
    return state.water.has(tileKey(x, y));
  }

  function parseWater(doc) {
    const set = new Set();
    const w = doc && doc.water;
    if (!w) return set;
    if (w.encoding === "row_ranges" && Array.isArray(w.rows)) {
      for (const row of w.rows) {
        const y = row.y;
        for (const pair of row.x || []) {
          const a = pair[0];
          const b = pair[1];
          for (let x = a; x <= b; x++) set.add(tileKey(x, y));
        }
      }
    }
    return set;
  }

  function adjacentOwners(x, y) {
    const ids = new Set();
    for (const [dx, dy] of DIRS4) {
      const t = state.tiles.get(tileKey(x + dx, y + dy));
      if (t && t.owner) ids.add(t.owner);
    }
    return ids;
  }

  function buyersOf(x, y) {
    if (!inBounds(x, y) || isWater(x, y) || state.tiles.has(tileKey(x, y))) return [];
    const ids = adjacentOwners(x, y);
    return state.players.filter((p) => ids.has(p.id));
  }

  function hash2(x, y) {
    let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function lerpColor(a, b, t) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
    const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bch = Math.round(ab + (bb - ab) * t);
    return `#${((r << 16) | (g << 8) | bch).toString(16).padStart(6, "0")}`;
  }

  function shadeHex(hex, amt) {
    const p = parseInt(hex.slice(1), 16);
    const adj = (c) => Math.max(0, Math.min(255, Math.round(c + amt)));
    const r = adj((p >> 16) & 255);
    const g = adj((p >> 8) & 255);
    const b = adj(p & 255);
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
  }

  function iso(x, y) {
    return {
      sx: (x - y) * (TILE_W / 2),
      sy: (x + y) * (TILE_H / 2),
    };
  }

  function viewAnchor(w, h) {
    return h > w ? 0.5 : 0.42;
  }

  function screenToWorld(px, py) {
    const cam = state.camera;
    const canvas = els.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const wx = (px - w / 2) / cam.zoom + cam.x;
    const wy = (py - h * viewAnchor(w, h)) / cam.zoom + cam.y;
    return { wx, wy };
  }

  function worldToTile(wx, wy) {
    // Land tops are drawn this far above the iso anchor, so a tap on the
    // visible face has to be shifted back onto the grid before flooring.
    const gy = wy + LAND_TOP;
    const x = wx / TILE_W + gy / TILE_H;
    const y = gy / TILE_H - wx / TILE_W;
    return { x: Math.floor(x), y: Math.floor(y) };
  }

  function pointInConvex(p, poly) {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
      if (Math.abs(cross) < 1e-6) continue;
      const s = cross > 0 ? 1 : -1;
      if (!sign) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  function hallFootprint(cx, cy) {
    const tiles = [];
    for (let dx = -1; dx <= 0; dx++) {
      for (let dy = -2; dy <= 0; dy++) tiles.push({ x: cx + dx, y: cy + dy });
    }
    return tiles;
  }

  function inHallFootprint(cx, cy, x, y) {
    return x >= cx - 1 && x <= cx && y >= cy - 2 && y <= cy;
  }

  function hallGroundPoly(x, y) {
    const x0 = x - 1;
    const y0 = y - 2;
    const north = iso(x0, y0);
    const east = iso(x, y0);
    const south = iso(x, y);
    const west = iso(x0, y);
    return [
      { x: north.sx, y: north.sy - LAND_TOP },
      { x: east.sx + TILE_W / 2, y: east.sy + TILE_H / 2 - LAND_TOP },
      { x: south.sx, y: south.sy + TILE_H - LAND_TOP },
      { x: west.sx - TILE_W / 2, y: west.sy + TILE_H / 2 - LAND_TOP },
    ];
  }

  function tileOnHall(capital, wx, wy) {
    const tile = worldToTile(wx, wy);
    if (inHallFootprint(capital.x, capital.y, tile.x, tile.y)) return tile;
    let best = null;
    let bestD = Infinity;
    for (const t of hallFootprint(capital.x, capital.y)) {
      const p = iso(t.x, t.y);
      const cx = p.sx;
      const cy = p.sy - LAND_TOP + TILE_H / 2;
      const d = (cx - wx) * (cx - wx) + (cy - wy) * (cy - wy);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  function pointerToTile(px, py) {
    const { wx, wy } = screenToWorld(px, py);
    const ground = worldToTile(wx, wy);
    for (const player of state.players) {
      const cap = player.starting_tile;
      if (!cap) continue;
      const poly = hallGroundPoly(cap.x, cap.y);
      for (let t = 0; t <= HALL_LIFT; t += 1) {
        if (!pointInConvex({ x: wx, y: wy + t }, poly)) continue;
        return tileOnHall(cap, wx, wy + t);
      }
    }
    return ground;
  }

  function terrainAt() {
    return { height: 6 };
  }

  function terrainColors() {
    return {
      top: "#468654",
      left: "#2e5a38",
      right: "#387044",
    };
  }

  function waterColors(x, y) {
    const h = hash2(x + 3, y + 5);
    const top = lerpColor("#7ec4d6", "#6bb6cc", h);
    return { top, left: "#4f95ab", right: "#5aa3b8", height: 3 };
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
  }

  function drawDiamond(c, ox, oy, w, h) {
    c.beginPath();
    c.moveTo(ox, oy);
    c.lineTo(ox + w / 2, oy + h / 2);
    c.lineTo(ox, oy + h);
    c.lineTo(ox - w / 2, oy + h / 2);
    c.closePath();
  }

  function drawTile(c, x, y, colors, height, opts) {
    const p = iso(x, y);
    const tw = TILE_W;
    const th = TILE_H;
    const z = height;
    const ox = p.sx;
    const topY = p.sy - z;

    if (!(opts && opts.flat)) {
      c.beginPath();
      c.moveTo(ox - tw / 2, p.sy + th / 2 - z);
      c.lineTo(ox, p.sy + th - z);
      c.lineTo(ox, p.sy + th);
      c.lineTo(ox - tw / 2, p.sy + th / 2);
      c.closePath();
      c.fillStyle = colors.left;
      c.fill();

      c.beginPath();
      c.moveTo(ox + tw / 2, p.sy + th / 2 - z);
      c.lineTo(ox, p.sy + th - z);
      c.lineTo(ox, p.sy + th);
      c.lineTo(ox + tw / 2, p.sy + th / 2);
      c.closePath();
      c.fillStyle = colors.right;
      c.fill();
    }

    drawDiamond(c, ox, topY, tw, th);
    c.fillStyle = colors.top;
    c.fill();

    if (opts && opts.stroke) {
      c.strokeStyle = opts.stroke;
      c.lineWidth = opts.lineWidth || 1.2;
      c.stroke();
    }

    if (opts && opts.dots) {
      for (const d of opts.dots) {
        c.fillStyle = d.color;
        c.beginPath();
        c.arc(ox + d.dx, topY + th * 0.5 + d.dy, d.r, 0, Math.PI * 2);
        c.fill();
      }
    }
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

  function mix(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function strokeQuad(c, a, b, d, e, color, width) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(d.x, d.y);
    c.lineTo(e.x, e.y);
    c.closePath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  // 2×3 civic hall. Capital is the front/south corner (x, y); footprint is x-1..x, y-2..y.
  // Body stays ivory. Accent (columns, trim, pediment, dome finial) is the city color.
  function drawCityHall(c, x, y, accent, zoom) {
    const poly = hallGroundPoly(x, y);
    const N = poly[0];
    const E = poly[1];
    const S = poly[2];
    const W = poly[3];
    const lift = HALL_LIFT;
    const up = (p) => ({ x: p.x, y: p.y - lift });
    const Nu = up(N);
    const Eu = up(E);
    const Su = up(S);
    const Wu = up(W);
    const shade = shadeHex(accent, -40);
    const ivory = "#f7f4ee";
    const simple = zoom < 0.42;
    const crisp = (w) => Math.max(w, 1.35 / Math.max(zoom, 0.12));
    const ivoryShade = "#ebe4d8";
    const glass = "#d5e2ea";

    quad(c, N, E, S, W, "#e4ddd2");

    if (!simple) for (let s = 0; s < 3; s++) {
      const depth = 7 + (2 - s) * 6;
      const rise = s * 5;
      const left = mix(W, S, 0.1);
      const right = mix(W, S, 0.9);
      const topL = { x: left.x, y: left.y - rise };
      const topR = { x: right.x, y: right.y - rise };
      const outL = { x: left.x, y: left.y + depth - rise };
      const outR = { x: right.x, y: right.y + depth - rise };
      quad(c, topL, topR, outR, outL, s === 2 ? ivory : "#efe8de");
      c.beginPath();
      c.moveTo(topL.x, topL.y);
      c.lineTo(topR.x, topR.y);
      c.strokeStyle = s === 2 ? accent : shade;
      c.lineWidth = 1.2;
      c.stroke();
    }

    quad(c, W, S, Su, Wu, ivory);
    quad(c, S, E, Eu, Su, ivoryShade);
    quad(c, Nu, Eu, Su, Wu, "#fbfaf7");

    c.beginPath();
    c.moveTo(Wu.x, Wu.y);
    c.lineTo(Su.x, Su.y);
    c.lineTo(Eu.x, Eu.y);
    c.strokeStyle = accent;
    c.lineWidth = crisp(1.6);
    c.stroke();

    if (!simple) for (let i = 0; i < 3; i++) {
      const t0 = 0.58 + i * 0.12;
      const t1 = t0 + 0.08;
      const a = mix(mix(S, E, t0), mix(Su, Eu, t0), 0.28);
      const b = mix(mix(S, E, t1), mix(Su, Eu, t1), 0.28);
      const d = mix(mix(S, E, t1), mix(Su, Eu, t1), 0.72);
      const e = mix(mix(S, E, t0), mix(Su, Eu, t0), 0.72);
      quad(c, a, b, d, e, glass);
      strokeQuad(c, a, b, d, e, shade, 1.1);
    }

    if (!simple) {
    const doorA = mix(mix(W, S, 0.42), mix(Wu, Su, 0.42), 0.08);
    const doorB = mix(mix(W, S, 0.58), mix(Wu, Su, 0.58), 0.08);
    const doorD = mix(mix(W, S, 0.58), mix(Wu, Su, 0.58), 0.62);
    const doorE = mix(mix(W, S, 0.42), mix(Wu, Su, 0.42), 0.62);
    quad(c, doorA, doorB, doorD, doorE, "#f3efe6");
    strokeQuad(c, doorA, doorB, doorD, doorE, accent, crisp(1.3));
    }

    if (!simple) for (let i = 0; i < 4; i++) {
      const t = 0.14 + i * 0.24;
      const foot = mix(W, S, t);
      const head = mix(Wu, Su, t);
      const cap = mix(foot, head, 0.7);
      quad(
        c,
        { x: foot.x - 2.1, y: foot.y - 2 },
        { x: foot.x + 2.1, y: foot.y - 2 },
        { x: cap.x + 1.7, y: cap.y },
        { x: cap.x - 1.7, y: cap.y },
        ivory
      );
      quad(
        c,
        { x: cap.x - 2.6, y: cap.y + 1 },
        { x: cap.x + 2.6, y: cap.y + 1 },
        { x: cap.x + 1.5, y: cap.y - 3.5 },
        { x: cap.x - 1.5, y: cap.y - 3.5 },
        accent
      );
    }

    const pedA = mix(Wu, Su, 0.08);
    const pedB = mix(Wu, Su, 0.92);
    const pedC = mix(pedA, pedB, 0.5);
    pedC.y -= 18;
    c.beginPath();
    c.moveTo(pedA.x, pedA.y);
    c.lineTo(pedB.x, pedB.y);
    c.lineTo(pedC.x, pedC.y);
    c.closePath();
    c.fillStyle = ivory;
    c.fill();
    c.strokeStyle = accent;
    c.lineWidth = crisp(1.4);
    c.stroke();
    c.beginPath();
    c.moveTo(pedC.x, pedC.y + 7);
    c.lineTo(pedC.x + 4, pedC.y + 11);
    c.lineTo(pedC.x, pedC.y + 15);
    c.lineTo(pedC.x - 4, pedC.y + 11);
    c.closePath();
    c.fillStyle = accent;
    c.fill();

    const dome = mix(mix(Nu, Eu, 0.5), mix(Wu, Su, 0.5), 0.38);
    quad(
      c,
      { x: dome.x - 8, y: dome.y + 2 },
      { x: dome.x + 8, y: dome.y + 2 },
      { x: dome.x + 6, y: dome.y - 8 },
      { x: dome.x - 6, y: dome.y - 8 },
      ivory
    );
    strokeQuad(
      c,
      { x: dome.x - 8, y: dome.y + 2 },
      { x: dome.x + 8, y: dome.y + 2 },
      { x: dome.x + 6, y: dome.y - 8 },
      { x: dome.x - 6, y: dome.y - 8 },
      accent,
      crisp(1.1)
    );
    c.beginPath();
    c.ellipse(dome.x, dome.y - 14, 11, 8, -0.4, Math.PI, Math.PI * 2);
    c.fillStyle = "#fbfaf7";
    c.fill();
    c.strokeStyle = accent;
    c.lineWidth = 1.3;
    c.stroke();
    c.beginPath();
    c.moveTo(dome.x, dome.y - 22);
    c.lineTo(dome.x, dome.y - 28);
    c.strokeStyle = accent;
    c.lineWidth = crisp(1.4);
    c.stroke();
    c.beginPath();
    c.arc(dome.x, dome.y - 30, Math.max(2.8, 3.2 / Math.max(zoom, 0.12)), 0, Math.PI * 2);
    c.fillStyle = accent;
    c.fill();
  }

  function worldBounds() {
    const half = WATER_BORDER;
    const corners = [
      iso(-half, -half),
      iso(MAP_SIZE - 1 + half, -half),
      iso(MAP_SIZE - 1 + half, MAP_SIZE - 1 + half),
      iso(-half, MAP_SIZE - 1 + half),
    ];
    const xs = corners.map((p) => p.sx);
    const ys = corners.map((p) => p.sy);
    return {
      minX: Math.min(...xs) - TILE_W,
      maxX: Math.max(...xs) + TILE_W,
      minY: Math.min(...ys) - TILE_H * 2,
      maxY: Math.max(...ys) + TILE_H * 3,
    };
  }

  function visibleTileRange() {
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const pts = [
      screenToWorld(0, 0),
      screenToWorld(w, 0),
      screenToWorld(0, h),
      screenToWorld(w, h),
    ].map((p) => worldToTile(p.wx, p.wy));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const pad = 3;
    return {
      x0: Math.min(...xs) - pad,
      x1: Math.max(...xs) + pad,
      y0: Math.min(...ys) - pad,
      y1: Math.max(...ys) + pad,
    };
  }

  function applyCamera(c) {
    const cam = state.camera;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    c.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    c.translate(w / 2, h * viewAnchor(w, h));
    c.scale(cam.zoom, cam.zoom);
    c.translate(-cam.x, -cam.y);
  }

  function drawBackground(c) {
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    c.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    const g = c.createRadialGradient(w * 0.5, h * 0.35, 20, w * 0.5, h * 0.4, Math.max(w, h) * 0.75);
    g.addColorStop(0, "#eaf6ff");
    g.addColorStop(0.45, "#c5e8fb");
    g.addColorStop(1, "#a9d8f5");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }

  function drawMap() {
    if (!ctx) return;
    const canvas = els.canvas;
    const dpr = state.dpr;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
    }

    drawBackground(ctx);
    applyCamera(ctx);

    const range = visibleTileRange();
    const x0 = Math.max(0, range.x0);
    const x1 = Math.min(MAP_SIZE - 1, range.x1);
    const y0 = Math.max(0, range.y0);
    const y1 = Math.min(MAP_SIZE - 1, range.y1);
    const zoom = state.camera.zoom;
    const detail = zoom >= 0.42;

    for (let sum = x0 + y0; sum <= x1 + y1; sum++) {
      for (let x = x0; x <= x1; x++) {
        const y = sum - x;
        if (y < y0 || y > y1 || !inBounds(x, y)) continue;
        if (isWater(x, y)) {
          const wcol = waterColors(x, y);
          const hov = state.hover && state.hover.x === x && state.hover.y === y;
          const sel = state.selected && state.selected.x === x && state.selected.y === y;
          let stroke = "rgba(8,30,40,0.35)";
          let lineWidth = 0.6;
          if (sel) {
            stroke = "#e4c872";
            lineWidth = 1.8 / Math.max(zoom, 0.4);
          } else if (hov) {
            stroke = "rgba(243,239,228,0.85)";
            lineWidth = 1.3 / Math.max(zoom, 0.4);
          }
          // Skip strokes when fully zoomed out for speed, unless hovered/selected.
          const strokeOpt = detail || hov || sel ? { stroke, lineWidth } : null;
          drawTile(ctx, x, y, wcol, wcol.height, Object.assign({ flat: !detail }, strokeOpt || {}));
          continue;
        }
        const ter = terrainAt();
        const owned = state.tiles.get(tileKey(x, y));
        let colors = terrainColors();
        const height = ter.height;
        if (owned) {
          const player = state.playerById.get(owned.owner);
          const col = player ? player.color : "#cccccc";
          colors = {
            top: lerpColor(colors.top, col, 0.72),
            left: lerpColor(colors.left, shadeHex(col, -80), 0.7),
            right: lerpColor(colors.right, shadeHex(col, -50), 0.7),
          };
        }
        const isSel = state.selected && state.selected.x === x && state.selected.y === y;
        const isHov = state.hover && state.hover.x === x && state.hover.y === y;
        let stroke = "rgba(16, 40, 24, 0.32)";
        let lineWidth = 0.9;
        if (isSel) {
          stroke = "#e4c872";
          lineWidth = 1.8 / Math.max(zoom, 0.4);
        } else if (isHov) {
          stroke = "rgba(243,239,228,0.85)";
          lineWidth = 1.3 / Math.max(zoom, 0.4);
        }
        drawTile(ctx, x, y, colors, height, { stroke, lineWidth, flat: !detail });
      }
    }

    {
      const halls = [];
      for (const tile of state.tiles.values()) {
        if (tile.capital) halls.push(tile);
      }
      halls.sort((a, b) => a.x + a.y - (b.x + b.y));
      for (const tile of halls) {
        const player = state.playerById.get(tile.owner);
        drawCityHall(ctx, tile.x, tile.y, player && player.color ? player.color : "#FFD600", zoom);
      }
    }

    drawMinimap();
    state.dirty = false;
  }

  function drawMinimap() {
    const c = mctx;
    const size = MAP_SIZE;
    const pad = 8;
    const canvas = els.minimap;
    const css = canvas.clientWidth;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(css * dpr) || canvas.height !== Math.floor(css * dpr)) {
      canvas.width = Math.max(1, Math.floor(css * dpr));
      canvas.height = Math.max(1, Math.floor(css * dpr));
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = css;
    c.fillStyle = "#c5e8fb";
    c.fillRect(0, 0, W, W);
    const scale = (W - pad * 2) / (size - 1 || 1);
    const to = (x, y) => {
      const p = iso(x, y);
      const origin = iso((size - 1) / 2, (size - 1) / 2);
      const nx = (p.sx - origin.sx) / ((size * TILE_W) / 2);
      const ny = (p.sy - origin.sy) / ((size * TILE_H));
      return { x: W / 2 + nx * (W / 2 - pad), y: W / 2 + ny * (W / 2 - pad) };
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = to(x, y);
        c.fillStyle = isWater(x, y) ? "#6bb6cc" : "#468654";
        c.fillRect(p.x - 0.8, p.y - 0.8, 1.7, 1.7);
      }
    }
    for (const tile of state.tiles.values()) {
      const player = state.playerById.get(tile.owner);
      const p = to(tile.x, tile.y);
      c.fillStyle = player ? player.color : "#fff";
      const r = tile.capital ? 2.4 : 1.8;
      c.fillRect(p.x - r / 2, p.y - r / 2, r, r);
    }

    const corners = [
      screenToWorld(0, 0),
      screenToWorld(els.canvas.clientWidth, 0),
      screenToWorld(els.canvas.clientWidth, els.canvas.clientHeight),
      screenToWorld(0, els.canvas.clientHeight),
    ].map((p) => {
      const t = worldToTile(p.wx, p.wy);
      return to(t.x + 0.5, t.y + 0.5);
    });
    c.strokeStyle = "rgba(228,200,114,0.9)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i++) c.lineTo(corners[i].x, corners[i].y);
    c.closePath();
    c.stroke();
  }

  function requestDraw() {
    state.dirty = true;
  }

  function loop() {
    if (state.dirty) drawMap();
    requestAnimationFrame(loop);
  }

  function resetView() {
    const center = iso((MAP_SIZE - 1) / 2, (MAP_SIZE - 1) / 2);
    state.camera.x = center.sx;
    state.camera.y = center.sy;
    const w = els.canvas.clientWidth || 800;
    const h = els.canvas.clientHeight || 600;
    const halfW = ((MAP_SIZE - 1) * TILE_W) / 2;
    const halfH = ((MAP_SIZE - 1) * TILE_H) / 2;
    const vert = Math.max(viewAnchor(w, h), 1 - viewAnchor(w, h));
    // Zoom until every screen corner is inside the land diamond. The ocean
    // apron lies outside that diamond, so the default view clips it.
    // Inland lakes stay. 1.08 keeps the corners on land after the surface offset.
    const zoom = (w / (2 * halfW) + (vert * h) / halfH) * 1.08;
    state.camera.zoom = clampZoom(zoom);
    requestDraw();
  }

  function clampZoom(z) {
    return Math.max(0.18, Math.min(2.8, z));
  }

  function zoomAt(px, py, factor) {
    const before = screenToWorld(px, py);
    state.camera.zoom = clampZoom(state.camera.zoom * factor);
    const after = screenToWorld(px, py);
    state.camera.x += before.wx - after.wx;
    state.camera.y += before.wy - after.wy;
    requestDraw();
  }

  const CAPITAL_CYCLE = ["skynet", "asura", "aegis", "apex", "nexus", "tyrant"];

  function capitalList() {
    return CAPITAL_CYCLE.map((id) => state.playerById.get(id)).filter((p) => p && p.starting_tile);
  }

  function capitalScreenPoint(tile) {
    const p = iso(tile.x, tile.y);
    const cam = state.camera;
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const anchor = viewAnchor(w, h);
    return {
      x: (p.sx - cam.x) * cam.zoom + w / 2,
      y: (p.sy - cam.y) * cam.zoom + h * anchor,
    };
  }

  function focusedCapitalIndex(list) {
    const w = els.canvas.clientWidth;
    const h = els.canvas.clientHeight;
    const anchor = viewAnchor(w, h);
    const limit = Math.min(w, h) * 0.28;
    let best = -1;
    let bestD = Infinity;
    list.forEach((p, i) => {
      const s = capitalScreenPoint(p.starting_tile);
      if (s.x < -20 || s.y < -20 || s.x > w + 20 || s.y > h + 20) return;
      const d = Math.hypot(s.x - w / 2, s.y - h * anchor);
      if (d < limit && d < bestD) {
        best = i;
        bestD = d;
      }
    });
    return best;
  }

  function focusCapital(player) {
    const tile = player.starting_tile;
    const pos = iso(tile.x, tile.y);
    state.camera.x = pos.sx;
    state.camera.y = pos.sy;
    state.camera.zoom = 1.2;
    selectTile(tile.x, tile.y);
    requestDraw();
  }

  function cycleCapitals() {
    const list = capitalList();
    if (!list.length) return;
    const focused = focusedCapitalIndex(list);
    const next = focused >= 0 ? (focused + 1) % list.length : 0;
    focusCapital(list[next]);
  }

  function focusTile(x, y) {
    const p = iso(x, y);
    state.camera.x = p.sx;
    state.camera.y = p.sy;
    state.camera.zoom = Math.max(state.camera.zoom, 1.05);
    selectTile(x, y);
    requestDraw();
  }

  function selectTile(x, y) {
    if (!inBounds(x, y)) {
      state.selected = { x, y, sea: true };
      els.tileCard.hidden = false;
      els.tileCoord.textContent = "地圖外（海域）";
      els.tileOwner.textContent = "唔屬於 120×120 比賽土地。";
      els.tileExtra.textContent = "地圖範圍外不能購買。";
      requestDraw();
      return;
    }
    state.selected = { x, y };
    const owned = state.tiles.get(tileKey(x, y));
    els.tileCard.hidden = false;
    els.tileCoord.textContent = `座標（${x}, ${y}）`;
    if (isWater(x, y)) {
      els.tileOwner.textContent = "水域";
      els.tileExtra.textContent = "水域不能購買或佔有。";
      requestDraw();
      return;
    }
    if (owned) {
      const player = state.playerById.get(owned.owner);
      const name = player ? player.display_name : owned.owner;
      const color = player ? player.color : "#ccc";
      const hall = player && player.starting_tile && inHallFootprint(player.starting_tile.x, player.starting_tile.y, x, y);
      const role = owned.capital ? " ／ 都城" : hall ? " ／ 市政廳" : "";
      els.tileOwner.innerHTML = `<span class="owner-swatch" style="background:${color}"></span>${escapeHtml(name)}${role}`;
      els.tileExtra.textContent = owned.capital
        ? "都城，市政廳正面角。開局贈地六格，不扣 SC。已佔土地不能再買。"
        : hall
          ? "市政廳開局贈地，不扣 SC。已佔土地不能再買。"
          : "已佔土地，不能再買。";
      requestDraw();
      return;
    }
    const buyers = buyersOf(x, y);
    els.tileOwner.textContent = "未佔陸地";
    if (buyers.length) {
      const names = buyers.map((p) => p.display_name).join("、");
      const others = state.players.filter((p) => !buyers.includes(p)).map((p) => p.display_name);
      let extra = `依現時領地，${names} 與本格四向相連，可花 ${state.tileCost} SC 購買（由裁判記入，公開頁面不可下單）。`;
      if (others.length) extra += ` ${others.join("、")} 尚未相連，暫時不能買這格。`;
      els.tileExtra.textContent = extra;
    } else {
      els.tileExtra.textContent = `購買需 ${state.tileCost} SC，且必須與自己已有土地四向相連（東、南、西、北，唔計只對角相鄰）。目前未與任何一方領地相連，暫時無人可買。公開頁面不可下單。`;
    }
    requestDraw();
  }

  function dismissTileCard() {
    state.selected = null;
    if (els.tileCard) els.tileCard.hidden = true;
    requestDraw();
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderLegend() {
    els.legend.innerHTML = state.players
      .map((p) => {
        return `<li data-id="${escapeHtml(p.id)}" title="移到都城">
          <span class="swatch" style="background:${escapeHtml(p.color)}"></span>
          <span class="who"><span class="name">${escapeHtml(p.display_name)}</span><span class="land">土地 ${p.tile_count} 格 · 都城（${p.starting_tile.x}, ${p.starting_tile.y}）</span></span>
          <span class="bal">${p.sc_balance} SC</span>
        </li>`;
      })
      .join("");
    els.legend.querySelectorAll("li").forEach((li) => {
      li.addEventListener("click", () => {
        const p = state.playerById.get(li.dataset.id);
        if (p) focusTile(p.starting_tile.x, p.starting_tile.y);
      });
    });
  }

  function renderBoard() {
    const board = state.board;
    if (!board) return;
    els.boardNote.textContent = `${board.updated_at} · ${board.board_kind}。${board.note || ""}`;
    const tbody = els.boardTable.querySelector("tbody");
    tbody.innerHTML = board.rows
      .map((row) => {
        const eq = Number(row.equity_usdc).toFixed(2);
        return `<tr>
          <td>${escapeHtml(String(row.rank))}</td>
          <td>${escapeHtml(row.player)}</td>
          <td>${escapeHtml(row.room)}</td>
          <td>${eq}</td>
        </tr>`;
      })
      .join("");
  }

  function renderLedger() {
    if (!state.ledger.length) {
      els.ledger.innerHTML = "<li>尚無紀錄。</li>";
      return;
    }
    const typeLabel = {
      start_tile: "開局贈地",
      daily_reward: "每日獎勵",
      weekly_reward: "每週獎勵",
      buy_tile: "購地",
      note: "註記",
    };
    els.ledger.innerHTML = state.ledger
      .slice()
      .reverse()
      .map((ev) => {
        const who = state.playerById.get(ev.player);
        const name = who ? who.display_name : ev.player || "";
        const tile = ev.tile ? `（${ev.tile.x}, ${ev.tile.y}）` : "";
        const amt = ev.amount === 0 || ev.amount ? `${ev.amount} SC` : "";
        return `<li><span class="when">${escapeHtml(ev.ts)} 香港時間</span>${escapeHtml(typeLabel[ev.type] || ev.type)} · ${escapeHtml(name)} ${escapeHtml(tile)} ${escapeHtml(amt)}${ev.reason ? " — " + escapeHtml(ev.reason) : ""}</li>`;
      })
      .join("");
  }

  function renderMeta() {
    const stamp = state.updatedAt || (state.meta && state.meta.updated_at) || "";
    els.updated.textContent = stamp ? `資料更新：${stamp}（Asia/Hong_Kong）` : "";
    const dockUpdated = document.getElementById("dock-updated");
    if (!dockUpdated) return;
    const match = String(stamp).match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
    dockUpdated.textContent = match ? `更新 ${match[2]}-${match[3]} ${match[4]}` : (stamp || "");
  }

  function syncDockHeight() {
    const dock = document.getElementById("dock");
    if (!dock) return;
    const h = mobileSheet() ? Math.ceil(dock.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty("--dock-h", h + "px");
  }

  function renderMapFacts(mapDoc) {
    const el = document.getElementById("map-facts");
    const cap = document.getElementById("minimap-caption");
    if (cap) cap.textContent = `${MAP_SIZE}×${MAP_SIZE}`;
    if (!el) return;
    const w = (mapDoc && mapDoc.water) || {};
    const count = typeof w.count === "number" ? w.count : state.water.size;
    const pct = typeof w.percent === "number" ? w.percent : (count / (MAP_SIZE * MAP_SIZE)) * 100;
    const maxp = w.max_percent || 30;
    el.textContent = `地圖 ${MAP_SIZE}×${MAP_SIZE}，水域 ${count} 格（${pct.toFixed(1)}%，上限 ${maxp}%）。水域不能購買。買地須與自己領地四向相連。`;
  }

  function mobileSheet() {
    return panelQuery.matches;
  }

  function syncPanelChrome() {
    const mobile = mobileSheet();
    const open = document.body.classList.contains("panel-open");
    if (els.panelToggle) {
      els.panelToggle.textContent = mobile && open ? "收起" : "戰況";
      els.panelToggle.setAttribute("aria-expanded", mobile ? (open ? "true" : "false") : "true");
    }
    if (els.panel) {
      if (mobile && !open) els.panel.setAttribute("inert", "");
      else els.panel.removeAttribute("inert");
    }
    syncDockHeight();
  }

  function setPanelOpen(open) {
    document.body.classList.toggle("panel-open", !!open);
    if (els.panel) {
      els.panel.style.transform = "";
      els.panel.style.transition = "";
    }
    syncPanelChrome();
  }

  function closeMobilePanel() {
    if (!mobileSheet() || !document.body.classList.contains("panel-open")) return;
    setPanelOpen(false);
  }

  function bindPanelSheet() {
    const panel = els.panel;
    const scroll = panel ? panel.querySelector(".panel-scroll") : null;
    const head = $("panel-sheet-head");
    if (!panel) return;
    let gesture = null;

    function resetDragStyle() {
      panel.style.transform = "";
      panel.style.transition = "";
    }

    function endGesture(commit) {
      if (!gesture) return;
      const dy = gesture.lastDy;
      const pulled = gesture.pulling;
      gesture = null;
      if (!(commit && pulled && dy > 64)) {
        resetDragStyle();
        return;
      }
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        setPanelOpen(false);
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        panel.removeEventListener("transitionend", finish);
        setPanelOpen(false);
      };
      panel.style.transition = "transform 0.22s ease";
      panel.style.transform = "translateY(110%)";
      panel.addEventListener("transitionend", finish);
      window.setTimeout(finish, 320);
    }

    panel.addEventListener(
      "touchstart",
      (e) => {
        if (!mobileSheet() || !document.body.classList.contains("panel-open")) return;
        if (e.touches.length !== 1) return;
        if (e.target.closest && e.target.closest(".panel-close")) return;
        gesture = {
          y: e.touches[0].clientY,
          x: e.touches[0].clientX,
          lastDy: 0,
          fromHead: !!(head && head.contains(e.target)),
          pulling: false,
        };
      },
      { passive: true }
    );

    panel.addEventListener(
      "touchmove",
      (e) => {
        if (!gesture || e.touches.length !== 1) return;
        const dy = e.touches[0].clientY - gesture.y;
        const dx = e.touches[0].clientX - gesture.x;
        gesture.lastDy = dy;
        if (!gesture.pulling) {
          if (dy < 10) return;
          if (Math.abs(dx) > dy) {
            gesture = null;
            return;
          }
          const atTop = !scroll || scroll.scrollTop <= 0;
          if (!gesture.fromHead && !atTop) {
            gesture = null;
            return;
          }
          gesture.pulling = true;
        }
        if (e.cancelable) e.preventDefault();
        panel.style.transition = "none";
        panel.style.transform = `translateY(${Math.max(0, dy)}px)`;
      },
      { passive: false }
    );

    panel.addEventListener("touchend", () => endGesture(true));
    panel.addEventListener("touchcancel", () => endGesture(false));

    if (els.panelClose) {
      els.panelClose.addEventListener("click", (e) => {
        e.preventDefault();
        closeMobilePanel();
      });
    }
    if (els.panelBackdrop) {
      els.panelBackdrop.addEventListener("click", closeMobilePanel);
    }
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMobilePanel();
    });
    if (typeof panelQuery.addEventListener === "function") {
      panelQuery.addEventListener("change", () => {
        resetDragStyle();
        syncPanelChrome();
      });
    }
    syncPanelChrome();
  }

  function bindMapEvents() {
    const canvas = els.canvas;
    const TAP_SLOP = 10;

    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (state.pointers.size === 1) {
        state.dragging = true;
        state.dragMoved = false;
        state.gestureMulti = false;
        state.tapPointerId = e.pointerId;
        state.tapStart = { x: e.clientX, y: e.clientY };
        const rect = canvas.getBoundingClientRect();
        const t = pointerToTile(e.clientX - rect.left, e.clientY - rect.top);
        state.tapTile = { x: t.x, y: t.y };
        canvas.classList.add("is-dragging");
      } else {
        state.gestureMulti = true;
        if (state.pointers.size >= 2) {
          const pts = [...state.pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          state.pinchStart = { dist: Math.max(dist, 1), zoom: state.camera.zoom };
        }
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (state.pointers.has(e.pointerId)) {
        const prev = state.pointers.get(e.pointerId);
        state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (state.pointers.size >= 2) {
          state.gestureMulti = true;
          if (state.pinchStart) {
            const pts = [...state.pointers.values()];
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const midX = (pts[0].x + pts[1].x) / 2 - canvas.getBoundingClientRect().left;
            const midY = (pts[0].y + pts[1].y) / 2 - canvas.getBoundingClientRect().top;
            const target = clampZoom(state.pinchStart.zoom * (dist / state.pinchStart.dist));
            const factor = target / state.camera.zoom;
            zoomAt(midX, midY, factor);
          }
          return;
        }
        if (state.dragging && state.pointers.size === 1) {
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          if (state.tapStart) {
            const travel = Math.hypot(e.clientX - state.tapStart.x, e.clientY - state.tapStart.y);
            if (travel > TAP_SLOP) state.dragMoved = true;
          }
          state.camera.x -= dx / state.camera.zoom;
          state.camera.y -= dy / state.camera.zoom;
          requestDraw();
          return;
        }
      }
      const rect = canvas.getBoundingClientRect();
      const t = pointerToTile(e.clientX - rect.left, e.clientY - rect.top);
      if (!state.hover || state.hover.x !== t.x || state.hover.y !== t.y) {
        state.hover = t;
        requestDraw();
      }
    });

    const endPointer = (e) => {
      const cancelled = e.type === "pointercancel";
      state.pointers.delete(e.pointerId);
      if (state.pointers.size < 2) state.pinchStart = null;
      if (state.pointers.size > 0) return;
      const start = state.tapStart;
      const tapTile = state.tapTile;
      const travel = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) : 0;
      const moved = state.dragMoved || travel > TAP_SLOP;
      const multi = state.gestureMulti;
      const samePointer = e.pointerId === state.tapPointerId;
      state.dragging = false;
      state.dragMoved = false;
      state.gestureMulti = false;
      state.tapPointerId = null;
      state.tapStart = null;
      state.tapTile = null;
      canvas.classList.remove("is-dragging");
      if (cancelled || moved || multi || !samePointer) return;
      const rect = canvas.getBoundingClientRect();
      const t = pointerToTile(e.clientX - rect.left, e.clientY - rect.top);
      if (!tapTile || t.x !== tapTile.x || t.y !== tapTile.y) return;
      selectTile(t.x, t.y);
    };
    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    canvas.addEventListener("pointerleave", () => {
      if (!state.dragging) {
        state.hover = null;
        requestDraw();
      }
    });

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const factor = e.deltaY > 0 ? 0.9 : 1.11;
        zoomAt(e.clientX - rect.left, e.clientY - rect.top, factor);
      },
      { passive: false }
    );

    $("zoom-in").addEventListener("click", () => {
      zoomAt(canvas.clientWidth / 2, canvas.clientHeight * 0.42, 1.2);
    });
    $("zoom-out").addEventListener("click", () => {
      zoomAt(canvas.clientWidth / 2, canvas.clientHeight * 0.42, 0.83);
    });
    $("zoom-reset").addEventListener("click", resetView);
    const capitalCycle = $("capital-cycle");
    if (capitalCycle) capitalCycle.addEventListener("click", cycleCapitals);

    if (els.tileCardClose) {
      els.tileCardClose.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        dismissTileCard();
      });
    }

    els.minimap.addEventListener("click", (e) => {
      const rect = els.minimap.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const W = rect.width;
      const pad = 8;
      const nx = (mx - W / 2) / (W / 2 - pad);
      const ny = (my - W / 2) / (W / 2 - pad);
      const origin = iso((MAP_SIZE - 1) / 2, (MAP_SIZE - 1) / 2);
      const wx = origin.sx + nx * ((MAP_SIZE * TILE_W) / 2);
      const wy = origin.sy + ny * (MAP_SIZE * TILE_H);
      const t = worldToTile(wx, wy);
      if (inBounds(t.x, t.y)) focusTile(t.x, t.y);
    });

    if (els.panelToggle) {
      els.panelToggle.addEventListener("click", () => {
        if (!mobileSheet()) return;
        setPanelOpen(!document.body.classList.contains("panel-open"));
      });
    }
    bindPanelSheet();

    window.addEventListener("resize", () => {
      state.dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
      syncDockHeight();
      requestDraw();
    });
  }

  async function loadJson(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return res.json();
  }

  async function loadLedger(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    const text = await res.text();
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }

  async function init() {
    state.dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
    try {
      const [meta, playersDoc, mapDoc, board, ledger] = await Promise.all([
        loadJson("data/meta.json"),
        loadJson("data/players.json"),
        loadJson("data/map.json"),
        loadJson("data/board.json"),
        loadLedger("data/ledger.jsonl"),
      ]);
      state.meta = meta;
      state.players = playersDoc.players || [];
      state.playerById = new Map(state.players.map((p) => [p.id, p]));
      state.tileCost = (mapDoc && mapDoc.tile_cost_sc) || meta.tile_cost_sc || 300;
      state.updatedAt = playersDoc.updated_at || mapDoc.updated_at || meta.updated_at;
      if (mapDoc && mapDoc.width) MAP_SIZE = mapDoc.width;
      state.water = parseWater(mapDoc);
      state.tiles = new Map(
        (mapDoc.tiles || []).map((t) => [tileKey(t.x, t.y), t])
      );
      state.board = board;
      state.ledger = ledger;
      renderMeta();
      renderMapFacts(mapDoc);
      renderLegend();
      renderBoard();
      renderLedger();
      resetView();
      requestAnimationFrame(() => resetView());
      bindMapEvents();
      loop();
    } catch (err) {
      console.error(err);
      els.loadError.hidden = false;
    }
  }

  init();
})();
