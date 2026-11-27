// GenBank / FASTA 解析與輸出
(function () {
  'use strict';
  const PV = window.PV || (window.PV = {});

  // ---------- 解析 ----------
  function parse(text) {
    text = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/^\s*>/.test(text)) return parseFasta(text);

    const chunks = [];
    let cur = [];
    for (const line of text.split('\n')) {
      if (/^\/\/\s*$/.test(line)) {
        if (cur.length) chunks.push(cur);
        cur = [];
      } else cur.push(line);
    }
    if (cur.some((l) => l.trim())) chunks.push(cur);

    const recs = chunks
      .filter((ls) => ls.some((l) => /^(LOCUS|FEATURES|ORIGIN)/.test(l)))
      .map(parseRecord);
    if (!recs.length) throw new Error('無法辨識的檔案格式（需為 GenBank 或 FASTA）');
    return recs;
  }

  function parseFasta(text) {
    const recs = [];
    let cur = null;
    for (const line of text.split('\n')) {
      if (line.startsWith('>')) {
        const header = line.slice(1).trim();
        cur = { name: header.split(/\s+/)[0] || 'Untitled', definition: header, seq: [] };
        recs.push(cur);
      } else if (cur) cur.seq.push(line.replace(/[^A-Za-z]/g, ''));
    }
    return recs.map((r) => {
      const sequence = r.seq.join('').toUpperCase();
      return {
        name: r.name, definition: r.definition, length: sequence.length,
        topology: 'linear', features: [], sequence, warnings: [],
      };
    });
  }

  function parseLocus(line, rec) {
    const m = line.match(/^LOCUS\s+(\S+)\s+(\d+)\s*(bp|aa)/i) ||
              line.match(/^LOCUS\s+(\S+?)(\d+)\s*(bp|aa)/i);
    if (m) {
      rec.name = m[1];
      rec.length = parseInt(m[2], 10);
    } else {
      const tok = line.trim().split(/\s+/);
      if (tok[1]) rec.name = tok[1];
    }
    rec.topology = /\bcircular\b/i.test(line) ? 'circular' : 'linear';
  }

  function parseRecord(lines) {
    const rec = {
      name: 'Untitled', length: 0, topology: 'linear', definition: '',
      features: [], sequence: '', warnings: [],
    };
    let section = '';
    const featLines = [];
    const seqParts = [];
    for (const line of lines) {
      if (/^LOCUS\b/.test(line)) { parseLocus(line, rec); section = 'locus'; continue; }
      if (/^DEFINITION\b/.test(line)) { rec.definition = line.slice(10).trim(); section = 'definition'; continue; }
      if (/^FEATURES\b/.test(line)) { section = 'features'; continue; }
      if (/^ORIGIN\b/.test(line)) { section = 'origin'; continue; }
      if (/^[A-Za-z]/.test(line)) { section = 'other'; continue; }
      if (section === 'definition' && /^\s+\S/.test(line)) rec.definition += ' ' + line.trim();
      else if (section === 'features') featLines.push(line);
      else if (section === 'origin') seqParts.push(line.replace(/[^A-Za-z]/g, ''));
    }
    rec.sequence = seqParts.join('').toUpperCase();
    if (rec.sequence.length) {
      if (rec.length && rec.length !== rec.sequence.length) {
        rec.warnings.push(`LOCUS 長度 (${rec.length}) 與序列長度 (${rec.sequence.length}) 不符，以序列為準`);
      }
      rec.length = rec.sequence.length;
    }
    rec.features = parseFeatures(featLines, rec);
    if (!rec.length) {
      rec.length = rec.features.reduce((m, f) => Math.max(m, f.start, f.end), 0);
    }
    return rec;
  }

  const oddQuotes = (s) => ((s.match(/"/g) || []).length % 2) === 1;

  function parseFeatures(lines, rec) {
    const raw = [];
    let cur = null;
    for (const line of lines) {
      if (!line.trim()) continue;
      const indent = line.length - line.trimStart().length;
      const content = line.trim();
      const lastOpen = cur && cur.quals.length && oddQuotes(cur.quals[cur.quals.length - 1]);

      if (indent <= 10 && !content.startsWith('/') && !lastOpen) {
        const mm = content.match(/^(\S+)\s*(.*)$/);
        cur = { type: mm[1], loc: mm[2] || '', quals: [], inLoc: true };
        raw.push(cur);
        continue;
      }
      if (!cur) continue;
      if (lastOpen) {
        appendQual(cur, content);
      } else if (content.startsWith('/')) {
        cur.inLoc = false;
        cur.quals.push(content);
      } else if (cur.inLoc) {
        cur.loc += content;
      } else if (cur.quals.length) {
        appendQual(cur, content);
      }
    }

    const out = [];
    raw.forEach((r, idx) => {
      let segs;
      try {
        segs = parseLocation(r.loc);
      } catch (e) {
        rec.warnings.push(`略過特徵 ${r.type}：${e.message}`);
        return;
      }
      if (!segs.length) return;
      const q = {};
      for (const s of r.quals) {
        const m = s.match(/^\/([^=]+)(?:=([\s\S]*))?$/);
        if (!m) continue;
        const k = m[1].trim();
        let v = m[2] === undefined ? true : m[2].trim();
        if (typeof v === 'string' && v.startsWith('"')) {
          v = v.slice(1, v.endsWith('"') && v.length > 1 ? -1 : undefined).replace(/""/g, '"');
        }
        if (q[k] === undefined) q[k] = v;
        else if (Array.isArray(q[k])) q[k].push(v);
        else q[k] = [q[k], v];
      }
      let strand = segs.every((s) => s.strand < 0) ? -1 : segs.every((s) => s.strand > 0) ? 1 : 0;
      const dir = first(q.direction);
      if (typeof dir === 'string') {
        if (/^right$/i.test(dir)) strand = 1;
        else if (/^left$/i.test(dir)) strand = -1;
        else if (/^both$/i.test(dir)) strand = 0;
      }
      const span = computeSpan(segs, rec.length, rec.topology === 'circular');
      out.push({
        id: 'f' + idx,
        type: r.type,
        locStr: r.loc.replace(/\s+/g, ''),
        strand,
        start: span.start,
        end: span.end,
        qualifiers: q,
        label: pickLabel(q, r.type),
        fileColor: pickColor(q, strand),
      });
    });
    return out;
  }

  function appendQual(cur, content) {
    const i = cur.quals.length - 1;
    const noSpace = /^\/translation=/.test(cur.quals[i]);
    cur.quals[i] += (noSpace ? '' : ' ') + content;
  }

  // 位置字串 -> [{s, e, strand}]
  function parseLocation(str) {
    const s = String(str).replace(/\s+/g, '');
    let i = 0;
    const expect = (c) => {
      if (s[i] !== c) throw new Error(`無法解析位置 "${str}"`);
      i++;
    };
    function node(strand) {
      if (s.startsWith('complement(', i)) {
        i += 11;
        const r = node(-strand);
        expect(')');
        return r;
      }
      const mm = /^(join|order|bond)\(/.exec(s.slice(i));
      if (mm) {
        i += mm[0].length;
        const segs = [];
        for (;;) {
          segs.push(...node(strand));
          if (s[i] === ',') { i++; continue; }
          break;
        }
        expect(')');
        return segs;
      }
      const m = /^(?:([A-Za-z0-9_.]+):)?[<>]?(\d+)>?(?:(\.\.|\^|\.)[<>]?(\d+)>?)?/.exec(s.slice(i));
      if (!m || !m[0]) throw new Error(`無法解析位置 "${str}"`);
      i += m[0].length;
      if (m[1]) return []; // 指向其他序列的位置，略過
      const a = parseInt(m[2], 10);
      const b = m[4] ? parseInt(m[4], 10) : a;
      return [{ s: a, e: m[3] === '^' ? a : b, strand }];
    }
    const segs = node(1);
    if (i < s.length) throw new Error(`無法解析位置 "${str}"`);
    return segs;
  }

  // 求出涵蓋所有片段的最小區間（環狀時允許跨越原點，end < start 代表跨原點）
  function computeSpan(segs, L, circular) {
    const list = segs.map((x) => ({ s: x.s, e: x.e }));
    if (list.length === 1) {
      const { s, e } = list[0];
      if (s <= e) return { start: s, end: e };
      return circular ? { start: s, end: e } : { start: e, end: s };
    }
    // 先把跨原點的單一片段 (s>e) 拆開
    const flat = [];
    for (const x of list) {
      if (x.s > x.e && circular && L) { flat.push({ s: x.s, e: L }, { s: 1, e: x.e }); }
      else flat.push({ s: Math.min(x.s, x.e), e: Math.max(x.s, x.e) });
    }
    flat.sort((a, b) => a.s - b.s);
    const minS = flat[0].s;
    const maxE = Math.max(...flat.map((x) => x.e));
    if (!circular || !L) return { start: minS, end: maxE };
    // 環狀：找最大空隙，排除它
    let bestGap = minS + L - maxE;
    let best = null;
    let runE = flat[0].e;
    for (let k = 1; k < flat.length; k++) {
      const gap = flat[k].s - runE;
      if (gap > bestGap) { bestGap = gap; best = { start: flat[k].s, end: runE }; }
      runE = Math.max(runE, flat[k].e);
    }
    return best || { start: minS, end: maxE };
  }

  const first = (v) => (Array.isArray(v) ? v[0] : v);

  function pickLabel(q, type) {
    for (const k of ['label', 'gene', 'product', 'standard_name', 'locus_tag', 'allele', 'name']) {
      const v = first(q[k]);
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    const note = first(q.note);
    if (typeof note === 'string' && note.trim()) {
      const n = note.trim();
      return n.length > 30 ? n.slice(0, 28) + '…' : n;
    }
    return type;
  }

  function validColor(c) {
    if (typeof c !== 'string' || !c.trim()) return null;
    c = c.trim();
    if (/^[0-9a-f]{6}$/i.test(c)) c = '#' + c;
    if (window.CSS && CSS.supports && !CSS.supports('color', c)) return null;
    return c;
  }

  // 其他軟體常以 xxx_color 形式的限定詞存放顏色
  function anyColorQualifier(q) {
    for (const k of Object.keys(q)) {
      if (/_colou?r$/i.test(k) && !/^ApEinfo_/i.test(k)) return first(q[k]);
    }
    return null;
  }

  function pickColor(q, strand) {
    const fwd = first(q.ApEinfo_fwdcolor);
    const rev = first(q.ApEinfo_revcolor);
    const c = (strand < 0 ? rev || fwd : fwd || rev) || first(q.color) || anyColorQualifier(q);
    const v = validColor(c);
    if (v) return v;
    for (const n of [].concat(q.note || [])) {
      const m = typeof n === 'string' && n.match(/colou?r:\s*(#[0-9a-f]{3,8})/i);
      if (m) return m[1];
    }
    return null;
  }

  // ---------- 輸出 GenBank ----------
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function wrapQual(key, value) {
    const pad = ' '.repeat(21);
    let text = value === true ? `/${key}` : `/${key}=` + (typeof value === 'number' ? value : `"${String(value).replace(/"/g, '""')}"`);
    const lines = [];
    const width = 58;
    while (text.length > width) {
      let cut = text.lastIndexOf(' ', width);
      if (cut <= 0 || key === 'translation') cut = width;
      lines.push(text.slice(0, cut));
      text = text.slice(cut).replace(/^ /, '');
    }
    lines.push(text);
    return lines.map((l) => pad + l).join('\n');
  }

  function locationString(f, L) {
    if (f.locStr) return f.locStr;
    let loc = f.end >= f.start ? `${f.start}..${f.end}` : `join(${f.start}..${L},1..${f.end})`;
    if (f.strand < 0) loc = `complement(${loc})`;
    return loc;
  }

  // rec: {name, topology, definition, sequence, length}; features: [{type,start,end,strand,locStr?,qualifiers}]
  function toGenBank(rec, features) {
    const seq = (rec.sequence || '').toLowerCase();
    const L = seq.length || rec.length;
    const d = new Date();
    const date = `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
    const name = String(rec.name || 'Untitled').replace(/\s+/g, '_');
    const out = [];
    out.push(`LOCUS       ${name.padEnd(16)} ${String(L).padStart(11)} bp    DNA     ${(rec.topology || 'linear').padEnd(8)} SYN ${date}`);
    out.push(`DEFINITION  ${rec.definition || '.'}`);
    out.push('FEATURES             Location/Qualifiers');
    for (const f of features) {
      out.push(`     ${f.type.padEnd(16)}${locationString(f, L)}`);
      for (const [k, v] of Object.entries(f.qualifiers || {})) {
        for (const vv of [].concat(v)) out.push(wrapQual(k, vv));
      }
    }
    out.push('ORIGIN');
    for (let i = 0; i < seq.length; i += 60) {
      const chunk = seq.slice(i, i + 60).match(/.{1,10}/g).join(' ');
      out.push(String(i + 1).padStart(9) + ' ' + chunk);
    }
    out.push('//');
    return out.join('\n') + '\n';
  }

  PV.GenBank = { parse, toGenBank };
})();
