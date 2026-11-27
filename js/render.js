// 將質體模型繪製成 SVG 字串（環狀 / 線性）
(function () {
  'use strict';
  const PV = window.PV || (window.PV = {});
  const TAU = Math.PI * 2;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r2 = (n) => Math.round(n * 100) / 100;
  const fmtNum = (n) => n.toLocaleString('en-US');
  // 把 bp 位置限制在 1..L
  const clampBp = (v, L) => Math.min(Math.max(1, +v || 1), L);

  const mctx = document.createElement('canvas').getContext('2d');
  function textWidth(text, size, family, bold) {
    mctx.font = `${bold ? 'bold ' : ''}${size}px ${family}`;
    return mctx.measureText(String(text)).width;
  }
  function toHex(c) {
    mctx.fillStyle = '#000000';
    mctx.fillStyle = c || '#000000';
    const v = mctx.fillStyle;
    if (v.startsWith('#')) return v;
    const m = v.match(/[\d.]+/g);
    if (!m) return '#000000';
    return '#' + m.slice(0, 3).map((x) => (Math.round(+x)).toString(16).padStart(2, '0')).join('');
  }
  function contrastText(color) {
    const h = toHex(color);
    const lin = [1, 3, 5].map((i) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    return lum > 0.36 ? '#1f1f1f' : '#ffffff';
  }

  function niceInterval(L, user) {
    if (+user > 0) return +user;
    const raw = L / 10;
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
    for (const m of [1, 2, 5, 10]) if (m * mag >= raw) return m * mag;
    return 10 * mag;
  }
  const fmtTick = (p, S) => (S.tickUnit === 'kb' ? (p / 1000).toFixed(p % 1000 ? 1 : 0) + ' kb' : String(p));

  function svgOpen(W, H, S) {
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${esc(S.fontFamily)}">` +
      (S.transparent ? '' : `<rect x="0" y="0" width="${W}" height="${H}" fill="${esc(S.bg)}"/>`);
  }

  // 依長度優先、再依起點，把特徵放進不重疊的軌道
  function assignLanes(items, iv, overlap, group) {
    const lanes = {};
    const arr = items.map((it) => ({ it, v: iv(it) }));
    arr.sort((a, b) => (b.v.e - b.v.s) - (a.v.e - a.v.s) || a.v.s - b.v.s);
    for (const { it, v } of arr) {
      const g = group(it);
      const ls = lanes[g] || (lanes[g] = []);
      let k = 0;
      while (k < ls.length && ls[k].some((o) => overlap(o, v))) k++;
      (ls[k] || (ls[k] = [])).push(v);
      it.lane = k;
      it.group = g;
    }
  }
  // 正值 = 往外（環狀）/ 往上（線性）
  function laneOffset(it, step, mode) {
    if (mode === 'strand') return (it.group === '-' ? -1 : 1) * (it.lane + 0.5) * step;
    if (mode === 'outward') return it.lane * step;
    return -it.lane * step;
  }

  // 標籤垂直方向避免重疊（分群置中法）
  function spread(arr, h, minY, maxY) {
    arr.sort((a, b) => a.want - b.want);
    const cl = [];
    for (const it of arr) {
      cl.push({ items: [it], top: it.want - h / 2 });
      while (cl.length > 1) {
        const b = cl[cl.length - 1], a = cl[cl.length - 2];
        if (a.top + a.items.length * h > b.top) {
          const items = a.items.concat(b.items);
          const mean = items.reduce((s, x) => s + x.want, 0) / items.length;
          cl.splice(-2, 2, { items, top: mean - (items.length * h) / 2 });
        } else break;
      }
    }
    const flat = [];
    for (const c of cl) c.items.forEach((it, i) => { it.y = c.top + i * h + h / 2; flat.push(it); });
    for (let i = 0; i < flat.length; i++) {
      flat[i].y = Math.max(flat[i].y, minY + h / 2, i ? flat[i - 1].y + h : -Infinity);
    }
    for (let i = flat.length - 1; i >= 0; i--) {
      flat[i].y = Math.min(flat[i].y, maxY - h / 2, i < flat.length - 1 ? flat[i + 1].y - h : Infinity);
    }
  }

  function labelSvg(lb, x, y, anchor, S) {
    const fs = lb.size;
    const padX = lb.box ? 5 : 0;
    const h = fs * 1.35;
    const halo = !lb.box && S.labelHalo && !S.transparent ? ` stroke="${esc(S.bg)}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"` : '';
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - lb.w : x - lb.w / 2;
    let s = `<g data-lkey="${esc(lb.key)}"${lb.fid ? ` data-lfid="${esc(lb.fid)}"` : ''} class="pv-label">`;
    if (lb.box) s += `<rect x="${r2(x0 - padX)}" y="${r2(y - h / 2)}" width="${r2(lb.w + 2 * padX)}" height="${r2(h)}" rx="4" fill="${esc(lb.box)}"/>`;
    s += `<text x="${r2(x)}" y="${r2(y)}" dy="0.35em" text-anchor="${anchor}" font-size="${fs}"${S.labelBold ? ' font-weight="bold"' : ''} fill="${esc(lb.color)}"${halo}>${esc(lb.text)}</text></g>`;
    return s;
  }

  function makeLabel(S, o) {
    const size = +S.labelSize;
    const box = S.labelStyle === 'box' ? o.boxColor : null;
    return Object.assign(o, {
      size,
      box,
      color: box ? contrastText(box) : o.color,
      w: textWidth(o.text, size, S.fontFamily, S.labelBold),
    });
  }

  function featureLabelText(it, S) {
    return it.label + (S.showPosInLabel ? ` (${it.start}..${it.end})` : '');
  }
  function labelMode(it, S) {
    return it.labelPos || S.labelMode;
  }
  function featureTextColor(it, S) {
    return S.labelColorMode === 'feature' ? it.color : S.labelColor;
  }
  function strokeAttrs(it, S, opt) {
    const sel = !opt.export && opt.selected === it.id;
    if (sel) return 'stroke="#1a73e8" stroke-width="2.5"';
    return +S.strokeWidth > 0 ? `stroke="${esc(S.strokeColor)}" stroke-width="${S.strokeWidth}"` : 'stroke="none"';
  }
  function insideColor(it, S) {
    return S.insideColorMode === 'fixed' ? S.insideColor : contrastText(it.color);
  }

  function pcrLayout(S) {
    const size = +S.pcrArrowSize, lw = +S.pcrLineWidth, gap = +S.pcrGap;
    const labelH = S.pcrShowLabel ? +S.pcrLabelSize * 1.4 : 0;
    // 兩端引子名稱
    const primer = !!S.pcrPrimerLabels;
    const pfs = +S.pcrPrimerSize || 11;
    const outside = S.pcrPrimerPos === 'outside';
    const primerH = primer && !outside ? pfs * 1.3 : 0;
    return { size, lw, gap, labelH, primer, pfs, outside, primerH, step: primerH + size + lw + labelH + gap };
  }
  // 量測引子名稱寬度並決定顏色
  function pcrPrimerText(p, pl, S) {
    if (!pl.primer) return;
    p.fw = p.fwdName ? textWidth(p.fwdName, pl.pfs, S.fontFamily) : 0;
    p.rw = p.revName ? textWidth(p.revName, pl.pfs, S.fontFamily) : 0;
    p.pcol = S.pcrPrimerColorMode === 'text' ? S.pcrLabelColor : p.color;
  }

  // ================= 環狀 =================
  function arcPath(cx, cy, a1, a2, r, t, isArrow, strand, headLen, headW) {
    const P = (a, rr) => `${r2(cx + rr * Math.sin(a))},${r2(cy - rr * Math.cos(a))}`;
    let span = a2 - a1;
    if (span >= TAU - 1e-3) { span = TAU - 1e-3; a2 = a1 + span; }
    const ro = r + t / 2, ri = r - t / 2;
    const arc = (rr, from, to) => {
      const d = to - from;
      return `A${r2(rr)},${r2(rr)} 0 ${Math.abs(d) > Math.PI ? 1 : 0} ${d > 0 ? 1 : 0} ${P(to, rr)}`;
    };
    if (!isArrow || !strand) return `M${P(a1, ro)} ${arc(ro, a1, a2)} L${P(a2, ri)} ${arc(ri, a2, a1)} Z`;
    const hA = Math.min(headLen / r, span);
    const ht = t * headW, hro = r + ht / 2, hri = r - ht / 2;
    if (strand > 0) {
      const b = a2 - hA;
      if (b - a1 < 1e-6) return `M${P(a1, hro)} L${P(a2, r)} L${P(a1, hri)} Z`;
      return `M${P(a1, ro)} ${arc(ro, a1, b)} L${P(b, hro)} L${P(a2, r)} L${P(b, hri)} L${P(b, ri)} ${arc(ri, b, a1)} Z`;
    }
    const b = a1 + hA;
    if (a2 - b < 1e-6) return `M${P(a2, hro)} L${P(a1, r)} L${P(a2, hri)} Z`;
    return `M${P(a1, r)} L${P(b, hro)} L${P(b, ro)} ${arc(ro, b, a2)} L${P(a2, ri)} ${arc(ri, a2, b)} L${P(b, hri)} Z`;
  }

  function renderCircular(m, S, opt) {
    const W = +S.width, H = +S.height, cx = W / 2, cy = H / 2, R = +S.radius, L = m.length;
    const t = +S.featThickness, hw = Math.max(1, +S.headWidth), bw = +S.backboneWidth;
    const step = t * hw + +S.laneGap;
    const rot = (+S.rotation * Math.PI) / 180;
    const ang = (p) => rot + ((p - 1) / L) * TAU; // 鹼基 p 的起始邊
    const angEnd = (p) => rot + (p / L) * TAU; // 鹼基 p 的結束邊
    // 區段 start..end 的起訖角度（end < start 代表跨原點）
    const arcOf = (start, end) => [ang(start), angEnd(end) + (end < start ? TAU : 0)];
    const PT = (a, r) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    const ps = (a, r) => { const p = PT(a, r); return `${r2(p[0])},${r2(p[1])}`; };
    const out = [svgOpen(W, H, S)];
    const defs = [];
    const body = [];

    let tp = 0;
    // 沿弧線置中的文字（下半圈自動翻轉保持正向可讀）
    const arcText = (b1, b2, rr, text, fs, color, extra = '') => {
      const flip = Math.cos((b1 + b2) / 2) < 0;
      const large = b2 - b1 > Math.PI ? 1 : 0;
      const id = `pvtp${tp++}`;
      defs.push(`<path id="${id}" d="${flip
        ? `M${ps(b2, rr)} A${r2(rr)},${r2(rr)} 0 ${large} 0 ${ps(b1, rr)}`
        : `M${ps(b1, rr)} A${r2(rr)},${r2(rr)} 0 ${large} 1 ${ps(b2, rr)}`}"/>`);
      return `<text font-size="${r2(fs)}" fill="${esc(color)}" dy="0.35em"${extra}><textPath xlink:href="#${id}" href="#${id}" startOffset="50%" text-anchor="middle">${esc(text)}</textPath></text>`;
    };

    const blocks = m.items.filter((i) => i.shape !== 'marker');
    const markers = m.items.filter((i) => i.shape === 'marker');
    assignLanes(
      blocks,
      (it) => ({ s: it.start, e: (it.end >= it.start ? it.end : it.end + L) + 1 }),
      (a, b) => { for (const sh of [-L, 0, L]) if (a.s < b.e + sh - 0.01 && b.s + sh < a.e - 0.01) return true; return false; },
      (it) => (S.laneMode === 'strand' ? (it.strand < 0 ? '-' : '+') : '+'),
    );

    let outerR = R + bw / 2, innerR = R - bw / 2;
    for (const it of blocks) {
      it.r = R + laneOffset(it, step, S.laneMode);
      it.arrow = it.shape === 'arrow' && !!it.strand;
      it.half = (it.arrow ? t * hw : t) / 2;
      outerR = Math.max(outerR, it.r + it.half);
      innerR = Math.min(innerR, it.r - it.half);
      [it.a1, it.a2] = arcOf(it.start, it.end);
    }

    // PCR 產物：放在特徵內側
    const pl = pcrLayout(S);
    const pcrs = (m.pcr || []).map((p) => Object.assign({}, p));
    if (pcrs.length) {
      const base = innerR - pl.gap;
      pcrs.forEach((p) => pcrPrimerText(p, pl, S));
      // 逐圈排軌道：每一圈用自己的半徑判斷引子名稱放上方或外側，並把文字實際佔的角度算進去，避免文字重疊
      const laneR = (k) => base - pl.primerH - pl.size - pl.lw / 2 - k * pl.step;
      const MIN_R = 30; // 最內圈不能再往圓心擠（否則會畫到對面）
      const spanBp = (p) => (p.end >= p.start ? p.end : p.end + L) - p.start + 1;
      const hit = (a, b) => { for (const sh of [-L, 0, L]) if (a.s < b.e + sh && b.s + sh < a.e) return true; return false; };
      const lanes = [];
      const order = pcrs.slice().sort((a, b) => spanBp(b) - spanBp(a) || a.start - b.start);
      for (const p of order) {
        for (let k = 0; ; k++) {
          const r = Math.max(laneR(k), 1);
          const last = laneR(k + 1) < MIN_R;
          const ra = r + pl.lw / 2 + pl.size + pl.pfs * 0.7;
          const sp = spanBp(p);
          const namesOutside = pl.primer && (pl.outside || (p.fw + p.rw + 12) / ra > (sp / L) * TAU);
          const perPx = L / (TAU * r);
          const iv = {
            s: p.start - (namesOutside ? (p.fw + 10) * perPx : 0),
            e: p.start + sp + (namesOutside ? (p.rw + 10) * perPx : 0) + 6 * perPx,
          };
          const ls = lanes[k] || (lanes[k] = []);
          if (last || !ls.some((o) => hit(o, iv))) {
            ls.push(iv);
            p.lane = k;
            p.namesOutside = namesOutside;
            break;
          }
        }
      }
      for (const p of pcrs) {
        p.r = laneR(p.lane);
        [p.a1, p.a2] = arcOf(p.start, p.end);
        if (p.a2 - p.a1 > TAU - 1e-3) p.a2 = p.a1 + TAU - 1e-3;
        innerR = Math.min(innerR, p.r - pl.lw / 2 - pl.labelH);
      }
    }

    // 高亮區段
    if (S.hlEnabled) {
      const [h1, h2] = arcOf(clampBp(S.hlStart, L), clampBp(S.hlEnd, L));
      body.push(`<path d="${arcPath(cx, cy, h1, h2, (outerR + innerR) / 2, outerR - innerR + 12, false, 0)}" fill="${esc(S.hlColor)}" fill-opacity="${S.hlOpacity}"/>`);
    }

    // 骨架
    body.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${R}" fill="none" stroke="${esc(S.backboneColor)}" stroke-width="${bw}"/>`);

    // 刻度
    if (S.showTicks) {
      const iv = niceInterval(L, S.tickInterval);
      const rt = innerR - 6;
      const ts = +S.tickSize;
      if (rt > 20) {
        body.push(`<g stroke="${esc(S.tickColor)}" fill="none"><circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(rt)}" stroke-width="0.8"/>`);
        let ticks = '';
        let txt = '';
        for (let p = iv; p <= L; p += iv) {
          const a = angEnd(p);
          ticks +=`M${ps(a, rt)} L${ps(a, rt - 5)} `;
          const [x, y] = PT(a, rt - 9 - ts * 0.7);
          txt += `<text x="${r2(x)}" y="${r2(y)}" dy="0.35em" text-anchor="middle" font-size="${ts}" fill="${esc(S.tickColor)}" stroke="none">${esc(fmtTick(p, S))}</text>`;
        }
        body.push(`<path d="${ticks}" stroke-width="1"/>${txt}</g>`);
      }
    }

    // 特徵
    for (const it of blocks) {
      const d = arcPath(cx, cy, it.a1, it.a2, it.r, t, it.arrow, it.strand, +S.headLength, hw);
      body.push(`<g data-fid="${esc(it.id)}" class="pv-feat"><path d="${d}" fill="${esc(it.color)}" fill-opacity="${S.featOpacity}" ${strokeAttrs(it, S, opt)} stroke-linejoin="round"/></g>`);
    }

    for (const p of pcrs) {
      const large = p.a2 - p.a1 > Math.PI ? 1 : 0;
      const rb = p.r + pl.lw / 2, rt = rb + pl.size, rm = rb + pl.size / 2;
      const d = Math.min(pl.size / p.r, (p.a2 - p.a1) / 2);
      let s = `<g data-pid="${esc(p.id)}" class="pv-pcr"><path d="M${ps(p.a1, p.r)} A${r2(p.r)},${r2(p.r)} 0 ${large} 1 ${ps(p.a2, p.r)}" fill="none" stroke="${esc(S.pcrLineColor)}" stroke-width="${pl.lw}"/>`;
      s += `<path d="M${ps(p.a1, rb)} L${ps(p.a1, rt)} L${ps(p.a1 + d, rm)} Z M${ps(p.a2, rb)} L${ps(p.a2, rt)} L${ps(p.a2 - d, rm)} Z" fill="${esc(p.color)}"/>`;
      if (pl.primer) {
        const fs = pl.pfs;
        const ra = rt + fs * 0.7;
        if (p.namesOutside) {
          const g = 4 / rm;
          if (p.fwdName) s += arcText(p.a1 - g - (p.fw + 2) / rm, p.a1 - g, rm, p.fwdName, fs, p.pcol);
          if (p.revName) s += arcText(p.a2 + g, p.a2 + g + (p.rw + 2) / rm, rm, p.revName, fs, p.pcol);
        } else {
          if (p.fwdName) s += arcText(p.a1, p.a1 + (p.fw + 2) / ra, ra, p.fwdName, fs, p.pcol);
          if (p.revName) s += arcText(p.a2 - (p.rw + 2) / ra, p.a2, ra, p.revName, fs, p.pcol);
        }
      }
      if (pl.labelH) {
        const fs = +S.pcrLabelSize;
        const rr = p.r - pl.lw / 2 - fs * 0.75;
        const avail = (p.a2 - p.a1) * rr - 4;
        const text = [p.label, p.sizeText].find((x) => x && textWidth(x, fs, S.fontFamily) <= avail);
        if (text) s += arcText(p.a1, p.a2, rr, text, fs, S.pcrLabelColor);
      }
      body.push(s + '</g>');
    }

    // 標籤
    const labels = [];
    for (const it of blocks) {
      if (!it.label) continue;
      const mode = labelMode(it, S);
      if (mode === 'none') continue;
      let placed = false;
      if (mode === 'auto' || mode === 'inside') {
        const fs = Math.min(+S.insideSize, t * 0.85);
        const head = it.arrow ? Math.min(+S.headLength / it.r, it.a2 - it.a1) : 0;
        let b1 = it.a1, b2 = it.a2;
        if (it.arrow && it.strand > 0) b2 -= head;
        else if (it.arrow && it.strand < 0) b1 += head;
        const w = textWidth(it.label, fs, S.fontFamily, S.labelBold);
        if (fs >= 5 && w <= (b2 - b1) * it.r - 6) {
          body.push(arcText(b1, b2, it.r, it.label, fs, insideColor(it, S), ` pointer-events="none"${S.labelBold ? ' font-weight="bold"' : ''}`));
          placed = true;
        }
      }
      if (!placed && mode !== 'inside') {
        labels.push(makeLabel(S, {
          key: 'f:' + it.id, fid: it.id, text: featureLabelText(it, S), color: featureTextColor(it, S),
          boxColor: it.color, theta: (it.a1 + it.a2) / 2, anchorR: it.r + it.half, leader: S.leaderColor,
        }));
      }
    }
    for (const it of markers) {
      if (!it.label || labelMode(it, S) === 'none') continue;
      const s = it.start, e = it.end >= it.start ? it.end : it.end + L;
      labels.push(makeLabel(S, {
        key: 'f:' + it.id, fid: it.id, text: featureLabelText(it, S), color: it.color, boxColor: it.color,
        theta: rot + (((s + e) / 2 - 0.5) / L) * TAU, anchorR: R + bw / 2, leader: it.color,
      }));
    }
    // 限制酶
    if (m.enzymes && m.enzymes.length) {
      let marks = '';
      for (const e of m.enzymes) {
        const a = angEnd(e.pos);
        marks += `M${ps(a, R - bw / 2 - 5)} L${ps(a, R + bw / 2 + 5)} `;
        labels.push(makeLabel(S, {
          key: 'e:' + e.name + ':' + e.pos, text: S.enzymeShowPos ? `${e.name} (${e.pos})` : e.name,
          color: S.enzymeColor, boxColor: S.enzymeColor, theta: a, anchorR: R + bw / 2 + 5, leader: S.enzymeColor,
        }));
      }
      body.push(`<path d="${marks}" stroke="${esc(S.enzymeColor)}" stroke-width="1.2"/>`);
    }

    if (labels.length) {
      const boxed = S.labelStyle === 'box';
      const lh = +S.labelSize * (boxed ? 1.55 : 1.3);
      const RL = outerR + +S.labelDistance;
      const mg = +S.margin;
      const right = [], left = [];
      for (const lb of labels) {
        const th = ((lb.theta % TAU) + TAU) % TAU;
        lb.th = th;
        lb.want = cy - RL * Math.cos(th);
        (th <= Math.PI + 1e-9 ? right : left).push(lb);
      }
      spread(right, lh, mg, H - mg);
      spread(left, lh, mg, H - mg);
      const leaders = [];
      const texts = [];
      for (const [side, arr] of [[1, right], [-1, left]]) {
        for (const lb of arr) {
          const dy = lb.y - cy;
          const dx = Math.sqrt(Math.max(0, RL * RL - dy * dy));
          const pad = 4 + (lb.box ? 5 : 0);
          let x = cx + side * (dx + pad);
          let y = lb.y;
          const off = opt.offsets && opt.offsets[lb.key];
          if (off) { x += off.dx; y += off.dy; }
          const p0 = PT(lb.th, lb.anchorR);
          const p1 = PT(lb.th, outerR + +S.labelDistance * 0.4);
          const ex = x - side * (pad - 1);
          leaders.push(`<path d="M${r2(p0[0])},${r2(p0[1])} L${r2(p1[0])},${r2(p1[1])} L${r2(ex)},${r2(y)}" fill="none" stroke="${esc(lb.leader)}" stroke-width="${S.leaderWidth}"/>`);
          texts.push(labelSvg(lb, x, y, side > 0 ? 'start' : 'end', S));
        }
      }
      body.push(leaders.join(''), texts.join(''));
    }

    // 標題
    if (S.showTitle) {
      const name = S.titleText || m.name;
      const ty = S.showLength ? cy - +S.lengthSize * 0.65 : cy;
      body.push(`<text x="${r2(cx)}" y="${r2(ty)}" dy="0.35em" text-anchor="middle" font-size="${S.titleSize}" font-weight="bold" fill="${esc(S.titleColor)}">${esc(name)}</text>`);
      if (S.showLength) {
        body.push(`<text x="${r2(cx)}" y="${r2(cy + +S.titleSize * 0.6)}" dy="0.35em" text-anchor="middle" font-size="${S.lengthSize}" fill="${esc(S.titleColor)}">${fmtNum(L)} bp</text>`);
      }
    }

    if (defs.length) out.push(`<defs>${defs.join('')}</defs>`);
    out.push(body.join(''), '</svg>');
    return { svg: out.join(''), width: W, height: H };
  }

  // ================= 線性 =================
  function linPath(x1, x2, y, t, isArrow, dir, headLen, headW) {
    const yt = y - t / 2, yb = y + t / 2;
    if (!isArrow || !dir) return `M${r2(x1)},${r2(yt)} H${r2(x2)} V${r2(yb)} H${r2(x1)} Z`;
    const hl = Math.min(headLen, x2 - x1);
    const ht = (t * headW) / 2;
    if (dir > 0) {
      const b = x2 - hl;
      if (b <= x1 + 1e-6) return `M${r2(x1)},${r2(y - ht)} L${r2(x2)},${r2(y)} L${r2(x1)},${r2(y + ht)} Z`;
      return `M${r2(x1)},${r2(yt)} H${r2(b)} V${r2(y - ht)} L${r2(x2)},${r2(y)} L${r2(b)},${r2(y + ht)} V${r2(yb)} H${r2(x1)} Z`;
    }
    const b = x1 + hl;
    if (x2 <= b + 1e-6) return `M${r2(x2)},${r2(y - ht)} L${r2(x1)},${r2(y)} L${r2(x2)},${r2(y + ht)} Z`;
    return `M${r2(x1)},${r2(y)} L${r2(b)},${r2(y - ht)} V${r2(yt)} H${r2(x2)} V${r2(yb)} H${r2(b)} V${r2(y + ht)} Z`;
  }

  function renderLinear(m, S, opt) {
    const W = +S.width, mg = +S.margin, L = m.length;
    const t = +S.featThickness, hw = Math.max(1, +S.headWidth), bw = +S.backboneWidth;
    const step = t * hw + +S.laneGap;
    let vs = Math.max(1, Math.round(+S.viewStart) || 1);
    let ve = Math.round(+S.viewEnd) || L;
    if (vs > L) vs = 1;
    ve = Math.min(Math.max(ve, vs), L);
    const partial = vs > 1 || ve < L;
    const ell = S.showEllipsis && (m.topology === 'circular' || partial);
    const left = mg + (ell ? 36 : 0), right = W - mg - (ell ? 36 : 0);
    const plotW = Math.max(10, right - left), span = ve - vs + 1;
    const X = (p) => left + ((p - vs) / span) * plotW;
    const inView = (p) => p >= vs && p <= ve;
    // 把 start..end 切成畫面上的片段：跨原點者拆兩段，並裁切至顯示範圍。
    // atStart / atEnd：該片段的左 / 右端是否為區段真正的起點 / 終點（沒被拆開或裁掉）
    const clip = (start, end) => {
      const segs = end >= start ? [[start, end, true, true]] : [[start, L, true, false], [1, end, false, true]];
      const res = [];
      for (const [s, e, sReal, eReal] of segs) {
        const cs = Math.max(s, vs), ce = Math.min(e, ve);
        if (cs <= ce) res.push({ x1: X(cs), x2: X(ce + 1), atStart: sReal && cs === s, atEnd: eReal && ce === e });
      }
      return res;
    };

    const pieces = [];
    for (const it of m.items) {
      if (it.shape === 'marker') continue;
      const arrow = it.shape === 'arrow' && !!it.strand;
      for (const c of clip(it.start, it.end)) {
        pieces.push({ it, x1: c.x1, x2: c.x2, arrow, headOK: arrow && (it.strand > 0 ? c.atEnd : c.atStart) });
      }
    }
    assignLanes(
      pieces,
      (p) => ({ s: p.x1, e: p.x2 }),
      (a, b) => a.s < b.e - 0.5 && b.s < a.e - 0.5,
      (p) => (S.laneMode === 'strand' ? (p.it.strand < 0 ? '-' : '+') : '+'),
    );
    let upExt = bw / 2, downExt = bw / 2;
    for (const p of pieces) {
      p.off = laneOffset(p, step, S.laneMode);
      p.half = (p.arrow ? t * hw : t) / 2;
      upExt = Math.max(upExt, p.off + p.half);
      downExt = Math.max(downExt, -(p.off - p.half));
    }

    // PCR 產物：放在特徵下方
    const pl = pcrLayout(S);
    const pcrPieces = [];
    for (const p of m.pcr || []) {
      for (const c of clip(p.start, p.end)) pcrPieces.push({ p, x1: c.x1, x2: c.x2, startEnd: c.atStart, endEnd: c.atEnd });
    }
    if (pcrPieces.length) {
      const named = new Set();
      for (const q of pcrPieces) {
        if (!named.has(q.p)) { pcrPrimerText(q.p, pl, S); named.add(q.p); }
      }
      // 先決定每段的引子名稱與長度文字放哪裡，排軌道時把文字實際佔的寬度算進去，避免文字互相重疊
      const labeled = new Set();
      const byWidth = pcrPieces.slice().sort((a, b) => (b.x2 - b.x1) - (a.x2 - a.x1));
      const lfs = +S.pcrLabelSize;
      for (const q of byWidth) {
        const p = q.p;
        let s = q.x1, e = q.x2;
        if (pl.primer) {
          const needF = q.startEnd && p.fwdName, needR = q.endEnd && p.revName;
          // 放在三角形上方但空間不夠時，改放兩端外側
          q.namesOutside = pl.outside || (needF ? p.fw : 0) + (needR ? p.rw : 0) + 12 > q.x2 - q.x1;
          if (q.namesOutside) {
            if (needF) s -= p.fw + 4;
            if (needR) e += p.rw + 4;
          }
        }
        if (pl.labelH && !labeled.has(p)) {
          labeled.add(p);
          q.sizeLabel = [p.label, p.sizeText].find((x) => x && textWidth(x, lfs, S.fontFamily) <= Math.max(q.x2 - q.x1, 60));
          if (q.sizeLabel) {
            const mid = (q.x1 + q.x2) / 2, half = textWidth(q.sizeLabel, lfs, S.fontFamily) / 2;
            s = Math.min(s, mid - half);
            e = Math.max(e, mid + half);
          }
        }
        q.ivS = s;
        q.ivE = e;
      }
      assignLanes(
        pcrPieces,
        (q) => ({ s: q.ivS, e: q.ivE }),
        (a, b) => a.s < b.e + 6 && b.s < a.e + 6, // 文字之間至少留 6px
        () => 'p',
      );
      const top = downExt + pl.gap;
      for (const q of pcrPieces) {
        q.yOff = top + pl.primerH + pl.size + pl.lw / 2 + q.lane * pl.step;
        downExt = Math.max(downExt, q.yOff + pl.lw / 2 + pl.labelH);
      }
    }

    // 標籤：放得下就放在特徵內部，其餘收集為外部標籤
    const insides = [];
    const labels = [];
    const seen = new Set();
    const insideFs = Math.min(+S.insideSize, t * 0.85);
    for (const p of pieces) {
      const it = p.it;
      if (!it.label || insideFs < 5) continue;
      const mode = labelMode(it, S);
      if (mode !== 'auto' && mode !== 'inside') continue;
      const head = p.headOK ? Math.min(+S.headLength, p.x2 - p.x1) : 0;
      let b1 = p.x1, b2 = p.x2;
      if (p.headOK && it.strand > 0) b2 -= head;
      else if (p.headOK) b1 += head;
      if (textWidth(it.label, insideFs, S.fontFamily, S.labelBold) <= b2 - b1 - 6) {
        insides.push({ p, x: (b1 + b2) / 2 });
        seen.add(it.id);
      }
    }
    for (const p of pieces) {
      const it = p.it;
      if (!it.label || seen.has(it.id)) continue;
      const mode = labelMode(it, S);
      if (mode === 'none' || mode === 'inside') continue;
      seen.add(it.id);
      // 取此特徵最寬的片段作為錨點
      const best = pieces.filter((q) => q.it === it).sort((a, b) => (b.x2 - b.x1) - (a.x2 - a.x1))[0];
      labels.push(makeLabel(S, {
        key: 'f:' + it.id, fid: it.id, text: featureLabelText(it, S), color: featureTextColor(it, S),
        boxColor: it.color, ax: (best.x1 + best.x2) / 2, anchorOff: best.off + best.half, leader: S.leaderColor,
      }));
    }
    for (const it of m.items.filter((i) => i.shape === 'marker')) {
      if (!it.label || labelMode(it, S) === 'none') continue;
      const e = it.end >= it.start ? it.end : it.end + L;
      let mid = (it.start + e) / 2;
      if (mid > L) mid -= L;
      if (!inView(Math.floor(mid))) continue;
      labels.push(makeLabel(S, {
        key: 'f:' + it.id, fid: it.id, text: featureLabelText(it, S), color: it.color, boxColor: it.color,
        ax: X(mid + 0.5), anchorOff: bw / 2, leader: it.color,
      }));
    }
    const enz = (m.enzymes || []).filter((e) => e.pos >= vs - 1 && e.pos <= ve);
    for (const e of enz) {
      labels.push(makeLabel(S, {
        key: 'e:' + e.name + ':' + e.pos, text: S.enzymeShowPos ? `${e.name} (${e.pos})` : e.name,
        color: S.enzymeColor, boxColor: S.enzymeColor, ax: X(e.pos + 1), anchorOff: bw / 2 + 5, leader: S.enzymeColor,
      }));
    }

    // 標籤分列
    const boxed = S.labelStyle === 'box';
    const rowH = +S.labelSize * (boxed ? 1.55 : 1.35);
    const rowEnds = []; // 每一列目前最右邊的 x
    labels.sort((a, b) => a.ax - b.ax);
    for (const lb of labels) {
      const w = lb.w + (lb.box ? 10 : 0);
      const lx = Math.min(Math.max(lb.ax - w / 2, mg), W - mg - w);
      let r = 0;
      while (r < rowEnds.length && rowEnds[r] + 6 > lx) r++;
      rowEnds[r] = lx + w;
      lb.row = r;
      lb.cx = lx + w / 2;
    }
    const nRows = rowEnds.length;
    const titleH = S.showTitle ? +S.titleSize * 1.3 + (S.showLength ? +S.lengthSize * 1.4 : 0) + 10 : 0;
    const dist = Math.max(+S.labelDistance, rowH * 0.6);
    const y0 = mg + titleH + upExt + (nRows ? dist + (nRows - 0.5) * rowH : 6);
    const rowY = (r) => y0 - upExt - dist - r * rowH;
    const ts = +S.tickSize;
    const rulerY = y0 + downExt + 12;
    const H = Math.ceil(rulerY + (S.showTicks ? 10 + ts * 1.4 : 0) + mg);

    const out = [svgOpen(W, H, S)];
    const body = [];

    // 標題
    if (S.showTitle) {
      const ty = mg + +S.titleSize * 0.65;
      body.push(`<text x="${r2(W / 2)}" y="${r2(ty)}" dy="0.35em" text-anchor="middle" font-size="${S.titleSize}" font-weight="bold" fill="${esc(S.titleColor)}">${esc(S.titleText || m.name)}</text>`);
      if (S.showLength) {
        const rng = partial ? `${fmtNum(vs)}–${fmtNum(ve)} / ` : '';
        body.push(`<text x="${r2(W / 2)}" y="${r2(ty + +S.titleSize * 0.6 + +S.lengthSize * 0.8)}" dy="0.35em" text-anchor="middle" font-size="${S.lengthSize}" fill="${esc(S.titleColor)}">${rng}${fmtNum(L)} bp</text>`);
      }
    }

    // 高亮（跨原點的區段會分成頭尾兩塊）
    if (S.hlEnabled) {
      for (const c of clip(clampBp(S.hlStart, L), clampBp(S.hlEnd, L))) {
        body.push(`<rect x="${r2(c.x1)}" y="${r2(y0 - upExt - 6)}" width="${r2(c.x2 - c.x1)}" height="${r2(upExt + downExt + 12)}" fill="${esc(S.hlColor)}" fill-opacity="${S.hlOpacity}"/>`);
      }
    }

    // 骨架
    body.push(`<line x1="${r2(left)}" y1="${r2(y0)}" x2="${r2(right)}" y2="${r2(y0)}" stroke="${esc(S.backboneColor)}" stroke-width="${bw}"/>`);
    if (ell) {
      const dots = (x) => [-10, 0, 10].map((d) => `<circle cx="${r2(x + d)}" cy="${r2(y0)}" r="2.2" fill="${esc(S.backboneColor)}"/>`).join('');
      body.push(dots(left - 22), dots(right + 22));
    }

    // 刻度
    if (S.showTicks) {
      const iv = niceInterval(span, S.tickInterval);
      let path = `M${r2(left)},${r2(rulerY)} H${r2(right)} `;
      let txt = '';
      const first = Math.ceil(vs / iv) * iv;
      for (let p = first; p <= ve; p += iv) {
        const x = X(p + 0.5);
        path += `M${r2(x)},${r2(rulerY)} V${r2(rulerY + 5)} `;
        txt += `<text x="${r2(x)}" y="${r2(rulerY + 8 + ts * 0.6)}" dy="0.35em" text-anchor="middle" font-size="${ts}" fill="${esc(S.tickColor)}">${esc(fmtTick(p, S))}</text>`;
      }
      body.push(`<path d="${path}" stroke="${esc(S.tickColor)}" stroke-width="0.8" fill="none"/>${txt}`);
    }

    // 特徵
    for (const p of pieces) {
      const y = y0 - p.off;
      const d = linPath(p.x1, p.x2, y, t, p.headOK, p.it.strand, +S.headLength, hw);
      body.push(`<g data-fid="${esc(p.it.id)}" class="pv-feat"><path d="${d}" fill="${esc(p.it.color)}" fill-opacity="${S.featOpacity}" ${strokeAttrs(p.it, S, opt)} stroke-linejoin="round"/></g>`);
    }
    for (const ins of insides) {
      body.push(`<text x="${r2(ins.x)}" y="${r2(y0 - ins.p.off)}" dy="0.35em" text-anchor="middle" font-size="${r2(insideFs)}" fill="${esc(insideColor(ins.p.it, S))}" pointer-events="none"${S.labelBold ? ' font-weight="bold"' : ''}>${esc(ins.p.it.label)}</text>`);
    }
    for (const q of pcrPieces) {
      const y = y0 + q.yOff, yb = y - pl.lw / 2, yt = yb - pl.size, ym = yb - pl.size / 2;
      const d = Math.min(pl.size, (q.x2 - q.x1) / 2);
      let s = `<g data-pid="${esc(q.p.id)}" class="pv-pcr"><line x1="${r2(q.x1)}" y1="${r2(y)}" x2="${r2(q.x2)}" y2="${r2(y)}" stroke="${esc(S.pcrLineColor)}" stroke-width="${pl.lw}"/>`;
      let tri = '';
      if (q.startEnd) tri += `M${r2(q.x1)},${r2(yb)} L${r2(q.x1)},${r2(yt)} L${r2(q.x1 + d)},${r2(ym)} Z `;
      if (q.endEnd) tri += `M${r2(q.x2)},${r2(yb)} L${r2(q.x2)},${r2(yt)} L${r2(q.x2 - d)},${r2(ym)} Z`;
      if (tri) s += `<path d="${tri}" fill="${esc(q.p.color)}"/>`;
      if (pl.primer) {
        const fs = pl.pfs, p = q.p;
        const txt = (x, yy, anchor, t) => `<text x="${r2(x)}" y="${r2(yy)}" dy="0.35em" text-anchor="${anchor}" font-size="${fs}" fill="${esc(p.pcol)}">${esc(t)}</text>`;
        const needF = q.startEnd && p.fwdName, needR = q.endEnd && p.revName;
        if (q.namesOutside) {
          if (needF) s += txt(q.x1 - 4, ym, 'end', p.fwdName);
          if (needR) s += txt(q.x2 + 4, ym, 'start', p.revName);
        } else {
          if (needF) s += txt(q.x1, yt - fs * 0.65, 'start', p.fwdName);
          if (needR) s += txt(q.x2, yt - fs * 0.65, 'end', p.revName);
        }
      }
      if (q.sizeLabel) {
        const fs = +S.pcrLabelSize;
        s += `<text x="${r2((q.x1 + q.x2) / 2)}" y="${r2(y + pl.lw / 2 + fs * 0.75)}" dy="0.35em" text-anchor="middle" font-size="${fs}" fill="${esc(S.pcrLabelColor)}">${esc(q.sizeLabel)}</text>`;
      }
      body.push(s + '</g>');
    }
    if (enz.length) {
      let marks = '';
      for (const e of enz) { const x = X(e.pos + 1); marks += `M${r2(x)},${r2(y0 - bw / 2 - 5)} V${r2(y0 + bw / 2 + 5)} `; }
      body.push(`<path d="${marks}" stroke="${esc(S.enzymeColor)}" stroke-width="1.2"/>`);
    }

    // 外部標籤
    const leaders = [], texts = [];
    for (const lb of labels) {
      let x = lb.cx, y = rowY(lb.row);
      const off = opt.offsets && opt.offsets[lb.key];
      if (off) { x += off.dx; y += off.dy; }
      const halfW = lb.w / 2 + (lb.box ? 5 : 0);
      const tx = Math.min(Math.max(lb.ax, x - halfW + 2), x + halfW - 2);
      const ty = y + rowH * (lb.box ? 0.5 : 0.4);
      leaders.push(`<path d="M${r2(lb.ax)},${r2(y0 - lb.anchorOff)} L${r2(tx)},${r2(ty)}" fill="none" stroke="${esc(lb.leader)}" stroke-width="${S.leaderWidth}"/>`);
      texts.push(labelSvg(lb, x, y, 'middle', S));
    }
    body.push(leaders.join(''), texts.join(''));

    out.push(body.join(''), '</svg>');
    return { svg: out.join(''), width: W, height: H };
  }

  function render(model, S, opt) {
    opt = opt || {};
    if (!model || !model.length) {
      const W = +S.width, H = S.mapType === 'linear' ? 300 : +S.height;
      return { svg: svgOpen(W, H, S) + '</svg>', width: W, height: H };
    }
    return S.mapType === 'linear' ? renderLinear(model, S, opt) : renderCircular(model, S, opt);
  }

  PV.render = render;
  PV.toHex = toHex;
  PV.esc = esc;
  PV.fmtNum = fmtNum;
})();
