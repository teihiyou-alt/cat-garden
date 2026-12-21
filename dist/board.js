"use strict";

// Logical indices never move. The view maps both the hit grid and the outside
// routing lane through the same transform, including midway through an effect.
function boardLayout(width, height, rows, cols, portrait) {
  const across = portrait ? rows : cols;
  const down = portrait ? cols : rows;
  const lane = Math.max(7, Math.min(17, Math.min(width, height) * .025));
  const cell = Math.max(1, Math.min((width - 2 * lane) / across, (height - 2 * lane) / down));
  const left = (width - across * cell) / 2;
  const top = (height - down * cell) / 2;

  function slot(i) {
    const col = i % cols, row = Math.floor(i / cols);
    return portrait ? [row, col] : [col, row];
  }
  function center(i) {
    const [x, y] = slot(i);
    return [left + (x + .5) * cell, top + (y + .5) * cell];
  }
  function axis(n, count, offset) {
    if (n === 0) return offset - lane / 2;
    if (n === count + 1) return offset + count * cell + lane / 2;
    return offset + (n - .5) * cell;
  }
  function point([col, row]) {
    const [x, y] = portrait ? [row, col] : [col, row];
    return [axis(x, across, left), axis(y, down, top)];
  }
  return {across, down, left, top, cell, slot, center, point};
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Bake the bevel, glaze, and contact shadow once per breed and resolution.
function tileSprite(size, image, label) {
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = size;
  const c = stamp.getContext("2d");
  c.scale(size / 100, size / 100);
  c.imageSmoothingQuality = "high";
  function box(x, y, w, h, r, colors) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    rounded(c, x, y, w, h, r);
    c.fillStyle = g;
    c.fill();
  }
  c.shadowColor = "#2e230f99";
  c.shadowBlur = size * .03;
  c.shadowOffsetY = size * .027;
  box(3, 2, 94, 94, 16, ["#fff0ba", "#dba560", "#a96432"]);
  c.shadowColor = "transparent";
  box(3.6, 2.2, 92.8, 91.5, 15, ["#fffdf3", "#ffebb4", "#f3c687"]);
  box(5.3, 4.6, 89.4, 86, 13.4, ["#fff9eb", "#fff1d5"]);
  c.save();
  c.clip();
  if (image.naturalWidth) {
    const h = 92 * image.naturalHeight / image.naturalWidth;
    c.drawImage(image, 4, 47.8 - h / 2, 92, h);
  } else {
    c.font = "bold 22px sans-serif";
    c.fillStyle = "#513920";
    c.textAlign = "center";
    c.fillText(label, 50, 56, 84);
  }
  c.restore();
  c.strokeStyle = "#fffdf1e0";
  c.lineWidth = 1.9;
  c.stroke();
  return stamp;
}

function createBoardView(canvas, grid, images, labels) {
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let layout, cards, level, buttons, sprites = [], spriteSize;
  let effects = [], frame = 0, active = null, hints = [], wrong = [];
  let startHint = 0, startWrong = 0, startPick = 0;
  let w, h, scale, vertical, previousDamage;

  function mount(data, config, nodes) {
    cards = data;
    level = config;
    buttons = nodes;
    reset();
    layout = null;
    resize();
  }
  function resize() {
    if (!cards || !canvas.clientWidth || !canvas.clientHeight) return;
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(2, Math.max(bounds.width < 650 ? 2 : 1, window.devicePixelRatio || 1));
    const portrait = grid.closest(".portrait") !== null;
    if (layout && bounds.width === w && bounds.height === h && scale === ratio && vertical === portrait) return;
    w = bounds.width;
    h = bounds.height;
    scale = ratio;
    vertical = portrait;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    layout = boardLayout(w, h, level.rows, level.cols, vertical);
    const {cell, across, down, left, top} = layout;
    const size = Math.ceil(cell * ratio);
    if (size !== spriteSize) {
      sprites = images.map((img, i) => tileSprite(size, img, labels[i]));
      spriteSize = size;
    }
    Object.assign(grid.style, {
      left: left + "px", top: top + "px", width: cell * across + "px", height: cell * down + "px",
      gridTemplateColumns: "repeat(" + across + ", minmax(0,1fr))",
      gridTemplateRows: "repeat(" + down + ", minmax(0,1fr))"
    });
    buttons.forEach((button, i) => {
      const [x, y] = layout.slot(i);
      button.style.gridArea = (y + 1) + " / " + (x + 1);
    });
    sync();
  }
  function syncButton(i) {
    const button = buttons[i], [x, y] = layout.slot(i);
    const empty = cards[i] == null, pressed = String(active === i);
    const label = empty ? "空位" :
      labels[cards[i]] + "，第" + (y+1) + "行第" + (x+1) + "列" + (hints.includes(i) ? "，提示" : "");
    if (button.disabled !== empty) button.disabled = empty;
    if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
  }
  function sync() {
    buttons.forEach((_, i) => syncButton(i));
    draw(true);
  }

  function tile(i, id, emphasis, zoom = 1, dx = 0) {
    const [x, y] = layout.center(i);
    const s = layout.cell * zoom;
    ctx.save();
    ctx.translate(x + dx, y - (emphasis === "pick" ? s * .027 : 0));
    ctx.drawImage(sprites[id], -s / 2, -s / 2, s, s);
    if (emphasis) {
      const color = {pick:"#ffb114", hint:"#71efd6", wrong:"#ef6145", match:"#ffbf1a"}[emphasis];
      rounded(ctx, -s*.459, -s*.466, s*.918, s*.90, s*.14);
      ctx.shadowBlur = s * .17;
      ctx.shadowColor = color;
      ctx.lineWidth = Math.max(3, s * .075);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff9c8";
      ctx.lineWidth = Math.max(1.2, s * .025);
      if (emphasis === "hint") ctx.setLineDash([s*.09, s*.06]);
      ctx.stroke();
    }
    ctx.restore();
  }

  function matchEffect(effect, elapsed) {
    const {path, a, b, id} = effect;
    const points = path.map(layout.point);
    const s = layout.cell;
    const still = reduce.matches;
    const progress = still ? 1 : Math.min(1, elapsed / 145);
    const fade = still ? 1 : Math.min(1, Math.max(0, (310-elapsed)/135));
    ctx.save();
    if (fade > 0) {
      ctx.globalAlpha = fade;
      ctx.lineJoin = ctx.lineCap = "round";
      let total = 0;
      const distances = points.map(([x,y],i) => i ? Math.hypot(x-points[i-1][0],y-points[i-1][1]) : 0);
      for (const d of distances) total += d;
      let remaining = progress * total;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (let i=1; i<points.length; i++) {
        const [x,y] = points[i-1], [ex,ey] = points[i];
        const f = Math.min(1, remaining / distances[i]);
        ctx.lineTo(x+(ex-x)*f, y+(ey-y)*f);
        remaining -= distances[i];
        if (remaining <= 0) break;
      }
      ctx.shadowColor="#ffb000";
      ctx.shadowBlur = s*.21;
      for (const [color, width] of [["#ffb00066",.18],["#ffb313",.082],["#fffcc0",.033]]) {
        ctx.lineWidth = Math.max(1.5, s*width);
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      if (!still) {
        const zoom = .65 + fade*.35;
        tile(a,id,"match",zoom);
        tile(b,id,"match",zoom);
      }
    }
    const t = still ? 0 : elapsed/570;
    const [x,y] = layout.center(b);
    if (!still) {
      ctx.globalAlpha = Math.max(0,1-t*1.25);
      for(let i=0; i<7; i++) {
        const angle = i*2.4;
        ctx.save();
        ctx.translate(x+s*(.27+t*.68)*Math.cos(angle), y+s*(.28+t*.63)*Math.sin(angle)+s*t*t*.24);
        ctx.rotate(t*3+angle);
        ctx.fillStyle = i%2 ? "#ffbe26" : "#ffed85";
        for(let j=0; j<4; j++){
          ctx.rotate(Math.PI/2);
          ctx.beginPath();
          ctx.ellipse(0,-s*.035,s*.025,s*.04,0,0,Math.PI*2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = Math.max(0,Math.min(1, (1-t)*3));
    ctx.font = "bold " + Math.max(15,s*.34) + "px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#764019";
    ctx.lineWidth = Math.max(3,s*.06);
    ctx.fillStyle = "#fff1a7";
    const baseline = Math.max(s*.26, y-s*(.20+t*.57));
    ctx.strokeText("+10",x,baseline);
    ctx.fillText("+10",x,baseline);
    ctx.restore();
  }

  // Keep separated picks and individual route segments independent. Round
  // outwards in device pixels to avoid seams on fractional-size boards.
  function damage() {
    const regions = [], sx = canvas.width / w, sy = canvas.height / h;
    function include([x,y], [ex,ey] = [x,y], padding = layout.cell) {
      regions.push({
        left: Math.floor((Math.min(x,ex)-padding)*sx)/sx,
        top: Math.floor((Math.min(y,ey)-padding)*sy)/sy,
        right: Math.ceil((Math.max(x,ex)+padding)*sx)/sx,
        bottom: Math.ceil((Math.max(y,ey)+padding)*sy)/sy
      });
    }
    if (active !== null) include(layout.center(active));
    for (const i of hints) include(layout.center(i));
    for (const i of wrong) include(layout.center(i));
    for (const effect of effects) {
      const path = effect.path.map(layout.point);
      for (let i=1; i<path.length; i++) include(path[i-1],path[i]);
      // The petals and score extend beyond the end of the line.
      const end = layout.center(effect.b);
      include(end, end, Math.max(24, layout.cell * 1.4));
    }
    return regions;
  }
  function draw(full = false) {
    if (!layout) return;
    const now = performance.now();
    const motion = !reduce.matches;
    const shake = motion && now-startWrong < 190 ? Math.sin((now-startWrong)*.085)*layout.cell*.044 : 0;
    const pulse = motion && now-startHint < 1800 ? 1 - .06*Math.sin((now-startHint)*Math.PI/450)**2 : 1;
    if (now-startWrong > 270) wrong = [];
    effects = effects.filter(f => now-f.time < (motion ? 570 : 300));
    const current = damage();
    const regions = full ? null : previousDamage.concat(current);
    previousDamage = current;
    if (regions) {
      if (!regions.length) return;
      // A single nonzero clip unions overlaps. Paint each tile and effect
      // only once, including where the previous frame needs to be erased.
      ctx.save();
      ctx.beginPath();
      for (const r of regions) ctx.rect(r.left, r.top, r.right-r.left, r.bottom-r.top);
      ctx.clip();
    }
    ctx.clearRect(0, 0, w, h);
    const half = layout.cell / 2 + 1;
    cards.forEach((id,i) => {
      if (id == null) return;
      const [x,y] = layout.center(i);
      if (regions && !regions.some(r => x+half >= r.left && x-half <= r.right &&
          y+half >= r.top && y-half <= r.bottom)) return;
      if (wrong.includes(i)) tile(i,id,"wrong",1,shake);
      else if (hints.includes(i)) tile(i,id,"hint",pulse);
      else if (i === active) {
        const age = Math.min(1,(now-startPick)/140);
        tile(i,id,"pick",motion ? 1-.06*Math.sin(age*Math.PI) : 1);
      } else tile(i,id);
    });
    for (const f of effects) matchEffect(f,now-f.time);
    if (regions) ctx.restore();
    if (!frame && (effects.length || wrong.length || (motion &&
      ((hints.length && now-startHint<1800) || (active!==null && now-startPick<140))))) {
      frame = requestAnimationFrame(() => { frame=0; draw(); });
    }
  }
  function reset() {
    active = null;
    hints = [];
    wrong = [];
    effects = [];
    cancelAnimationFrame(frame);
    frame = 0;
  }
  return {
    mount, resize, sync, reset,
    highlight(index, suggested=[], blocked=[]) {
      const changed = new Set([active, index, ...hints, ...suggested]);
      if (active !== index) startPick = performance.now();
      active = index;
      hints = suggested;
      wrong = blocked;
      if (hints.length) startHint = performance.now();
      if (wrong.length) startWrong = performance.now();
      for (const i of changed) if (i !== null) syncButton(i);
      draw();
    },
    match(a,b,id,path) {
      active = null;
      hints = [];
      wrong = [];
      effects.push({a,b,id,path,time:performance.now()});
      syncButton(a);
      syncButton(b);
      draw();
    }
  };
}
if (typeof module !== "undefined") module.exports = boardLayout;
