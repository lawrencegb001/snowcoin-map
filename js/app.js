(() => {
  "use strict";

  let MAP_SIZE = 120;
  const TILE_W = 56;
  const TILE_H = 28;
  const WATER_BORDER = 8;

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
    tileCost: 30,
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

  function screenToWorld(px, py) {
    const cam = state.camera;
    const canvas = els.canvas;
    const cx = canvas.clientWidth / 2;
    const cy = canvas.clientHeight * 0.42;
    const wx = (px - cx) / cam.zoom + cam.x;
    const wy = (py - cy) / cam.zoom + cam.y;
    return { wx, wy };
  }

  function worldToTile(wx, wy) {
    const x = wx / TILE_W + wy / TILE_H;
    const y = wy / TILE_H - wx / TILE_W;
    return { x: Math.floor(x), y: Math.floor(y) };
  }

  function pointerToTile(px, py) {
    const { wx, wy } = screenToWorld(px, py);
    return worldToTile(wx, wy);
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

  function drawKeep(c, x, y, baseHeight, color) {
    const p = iso(x, y);
    const z = baseHeight + 10;
    const bw = 18;
    const bh = 10;
    const wall = 14;
    const ox = p.sx;
    const foot = p.sy - baseHeight - 2;

    const left = shadeHex(color, -70);
    const right = shadeHex(color, -40);
    const top = lerpColor(color, "#fff4d0", 0.18);

    c.beginPath();
    c.moveTo(ox - bw / 2, foot - wall + bh / 2);
    c.lineTo(ox, foot - wall + bh);
    c.lineTo(ox, foot + bh);
    c.lineTo(ox - bw / 2, foot + bh / 2);
    c.closePath();
    c.fillStyle = left;
    c.fill();

    c.beginPath();
    c.moveTo(ox + bw / 2, foot - wall + bh / 2);
    c.lineTo(ox, foot - wall + bh);
    c.lineTo(ox, foot + bh);
    c.lineTo(ox + bw / 2, foot + bh / 2);
    c.closePath();
    c.fillStyle = right;
    c.fill();

    drawDiamond(c, ox, foot - wall, bw, bh);
    c.fillStyle = top;
    c.fill();

    const roofH = 12;
    c.beginPath();
    c.moveTo(ox, foot - wall - roofH);
    c.lineTo(ox + bw / 2 + 1, foot - wall + bh / 2);
    c.lineTo(ox, foot - wall + bh);
    c.lineTo(ox - bw / 2 - 1, foot - wall + bh / 2);
    c.closePath();
    c.fillStyle = shadeHex(color, -20);
    c.fill();
    c.strokeStyle = "rgba(0,0,0,0.25)";
    c.lineWidth = 0.8;
    c.stroke();

    const poleX = ox + 2;
    const poleBase = foot - wall - roofH + 2;
    c.strokeStyle = "#d8d0c0";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(poleX, poleBase);
    c.lineTo(poleX, poleBase - 12);
    c.stroke();
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(poleX, poleBase - 12);
    c.lineTo(poleX + 9, poleBase - 9);
    c.lineTo(poleX, poleBase - 6);
    c.closePath();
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
    const anchor = h > w ? 0.5 : 0.42;
    c.translate(w / 2, h * anchor);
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
    const x0 = Math.max(-WATER_BORDER, range.x0);
    const x1 = Math.min(MAP_SIZE + WATER_BORDER - 1, range.x1);
    const y0 = Math.max(-WATER_BORDER, range.y0);
    const y1 = Math.min(MAP_SIZE + WATER_BORDER - 1, range.y1);
    const zoom = state.camera.zoom;
    const detail = zoom >= 0.42;

    for (let sum = x0 + y0; sum <= x1 + y1; sum++) {
      for (let x = x0; x <= x1; x++) {
        const y = sum - x;
        if (y < y0 || y > y1) continue;
        const land = inBounds(x, y);
        if (!land || (land && isWater(x, y))) {
          const wcol = waterColors(x, y);
          const hov = state.hover && state.hover.x === x && state.hover.y === y && land;
          const sel = state.selected && state.selected.x === x && state.selected.y === y && land;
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
        if (owned && owned.capital && detail) {
          const player = state.playerById.get(owned.owner);
          drawKeep(ctx, x, y, height, player ? player.color : "#e4c872");
        }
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

  function fitCapitals() {
    if (!state.players.length) return;
    const pts = state.players.map((p) => iso(p.starting_tile.x, p.starting_tile.y));
    const xs = pts.map((p) => p.sx);
    const ys = pts.map((p) => p.sy);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const w = els.canvas.clientWidth || 800;
    const h = els.canvas.clientHeight || 600;
    const pad = 140;
    const zoomX = (w - pad) / Math.max(maxX - minX, TILE_W * 8);
    const zoomY = (h - pad) / Math.max(maxY - minY, TILE_H * 8);
    state.camera.zoom = Math.max(0.28, Math.min(1.35, Math.min(zoomX, zoomY)));
    state.camera.x = (minX + maxX) / 2;
    state.camera.y = (minY + maxY) / 2;
    requestDraw();
  }

  function resetView() {
    const center = iso((MAP_SIZE - 1) / 2, (MAP_SIZE - 1) / 2);
    state.camera.x = center.sx;
    state.camera.y = center.sy;
    const w = els.canvas.clientWidth || 800;
    const h = els.canvas.clientHeight || 600;
    const bounds = worldBounds();
    const zoomX = w / (bounds.maxX - bounds.minX);
    const zoomY = h / (bounds.maxY - bounds.minY);
    let zoom = Math.max(0.18, Math.min(0.55, Math.min(zoomX, zoomY) * 0.92));
    // The ocean apron is outside the land diamond. A tall phone canvas used to
    // be cropped by the header; once that bar went away the same zoom revealed
    // the apron as a ring of water. Fit the land, leaving only a thin shore.
    if (h > w) {
      const landH = (MAP_SIZE - 1) * TILE_H;
      const shore = TILE_H * 3;
      zoom = Math.max(zoom, Math.min(0.55, h / (landH + shore)));
    }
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
      els.tileOwner.innerHTML = `<span class="owner-swatch" style="background:${color}"></span>${escapeHtml(name)}${owned.capital ? " ／ 都城" : ""}`;
      els.tileExtra.textContent = owned.capital ? "開局贈地，不扣 Snowcoin。已佔土地不能再買。" : "已佔土地，不能再買。";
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
    $("zoom-capitals").addEventListener("click", fitCapitals);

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
      state.tileCost = (mapDoc && mapDoc.tile_cost_sc) || meta.tile_cost_sc || 30;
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
      bindMapEvents();
      loop();
    } catch (err) {
      console.error(err);
      els.loadError.hidden = false;
    }
  }

  init();
})();
