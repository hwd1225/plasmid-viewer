// 介面、狀態、互動與匯出
(function () {
  'use strict';
  const PV = window.PV;
  const { esc, fmtNum } = PV;
  const $ = (s) => document.querySelector(s);
  // 檔名中不能用的字元換成底線
  const safeName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');

  // ---------------- 預設值 ----------------
  const DEFAULTS = {
    mapType: 'circular', width: 900, height: 800, margin: 30, bg: '#ffffff', transparent: false,
    radius: 250, rotation: 0, viewStart: 1, viewEnd: 0, showEllipsis: true,
    backboneWidth: 4, backboneColor: '#5f6368',
    showTitle: true, titleText: '', titleSize: 22, titleColor: '#111111', showLength: true, lengthSize: 15,
    featThickness: 22, headLength: 16, headWidth: 1.4, laneGap: 5, laneMode: 'inward',
    strokeWidth: 0.6, strokeColor: '#3c4043', featOpacity: 1, colorMode: 'type', useFileColors: true,
    labelMode: 'auto', labelStyle: 'plain', fontFamily: 'Arial, Helvetica, sans-serif', labelSize: 14,
    labelBold: false, labelColorMode: 'fixed', labelColor: '#202124', insideSize: 12,
    insideColorMode: 'auto', insideColor: '#202124', labelDistance: 26, leaderColor: '#9aa0a6',
    leaderWidth: 0.8, showPosInLabel: false, labelHalo: true,
    showTicks: true, tickInterval: 0, tickSize: 10, tickColor: '#80868b', tickUnit: 'bp',
    showEnzymes: false, enzymeMaxCuts: 1, enzymeShowPos: true, enzymeColor: '#3c4043',
    enzymes: PV.DEFAULT_ENZYMES.slice(),
    hlEnabled: false, hlStart: 1, hlEnd: 500, hlColor: '#a8c7fa', hlOpacity: 0.55,
    pngScale: 3,
    pcrShow: true, pcrLineWidth: 4, pcrLineColor: '#111111', pcrArrowSize: 12,
    pcrGap: 8, pcrShowLabel: true, pcrLabelContent: 'both', pcrLabelSize: 11, pcrLabelColor: '#202124',
    pcrPrimerLabels: true, pcrPrimerPos: 'above', pcrPrimerSize: 11, pcrPrimerColorMode: 'triangle',
  };

  const TYPE_DEFAULTS = {
    CDS: ['#fbe7a1', 'arrow'], gene: ['#cdeee4', 'arrow'], mRNA: ['#c8e6c9', 'arrow'],
    promoter: ['#3b82f6', 'arrow'], terminator: ['#1f7a8c', 'box'], rep_origin: ['#ffd166', 'arrow'],
    primer_bind: ['#9b30d9', 'marker'], protein_bind: ['#34a853', 'box'], misc_feature: ['#c3cbd3', 'box'],
    RBS: ['#f59e0b', 'box'], polyA_signal: ['#d63384', 'box'], enhancer: ['#7dd3fc', 'box'],
    LTR: ['#94a3b8', 'arrow'], sig_peptide: ['#f9a8d4', 'box'], regulatory: ['#a78bfa', 'box'],
    misc_RNA: ['#86efac', 'arrow'], ncRNA: ['#86efac', 'arrow'], rRNA: ['#86efac', 'arrow'],
    tRNA: ['#86efac', 'arrow'], exon: ['#bae6fd', 'box'], intron: ['#e5e7eb', 'box'],
    "5'UTR": ['#e5e7eb', 'box'], "3'UTR": ['#e5e7eb', 'box'], mobile_element: ['#fca5a5', 'arrow'],
    repeat_region: ['#d1d5db', 'box'], misc_binding: ['#6ee7b7', 'box'], primer: ['#9b30d9', 'marker'],
  };
  const PALETTE = ['#86d9e8', '#cdeee4', '#fdf0c4', '#a7c7f9', '#f8c9d4', '#d9c8f5', '#fcd9b0',
    '#c8e6c9', '#ffe08a', '#b2dfdb', '#f4b6a6', '#c5cae9'];

  const FONTS = [
    ['Arial, Helvetica, sans-serif', 'Arial'],
    ['"Helvetica Neue", Helvetica, Arial, sans-serif', 'Helvetica'],
    ['Calibri, "Segoe UI", sans-serif', 'Calibri'],
    ['Verdana, Geneva, sans-serif', 'Verdana'],
    ['"Times New Roman", Times, serif', 'Times New Roman'],
    ['Georgia, serif', 'Georgia'],
    ['"Courier New", Courier, monospace', 'Courier New'],
    ['"Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif', '微軟正黑體'],
  ];

  // ---------------- 狀態 ----------------
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 忽略 */ } };

  // 只留下目前仍在使用、且型別正確的參數（舊版設定 / 存檔裡已移除的項目會被丟掉）
  function cleanSettings(src) {
    const o = {};
    if (!src || typeof src !== 'object') return o;
    for (const k of Object.keys(DEFAULTS)) {
      const v = src[k], d = DEFAULTS[k];
      if (v === null || typeof v !== typeof d || Array.isArray(v) !== Array.isArray(d)) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      o[k] = Array.isArray(v) ? v.filter((x) => typeof x === 'string') : v;
    }
    return o;
  }

  const state = {
    records: [], rec: null, features: [],
    settings: Object.assign({}, DEFAULTS, cleanSettings(load('pv-settings-v1', {}))),
    typePrefs: load('pv-types-v1', {}), // 使用者改過的類型樣式（會存檔）
    typeStyles: {}, // 類型樣式快取 = 預設值 + typePrefs
    sites: {}, selected: null, labelOffsets: {}, zoom: 'fit', fileName: '',
    pcrPairs: [], pcrSeq: 0, userSeq: 0,
    sourceText: '', sessionName: '', dirty: false,
    // 檔案存取 API 的控制代碼：原檔、原檔所在資料夾、目前的 .pvs
    origHandle: null, dirHandle: null, saveHandle: null,
    origMeta: null, origMissingNotified: false,
  };
  const S = state.settings;

  // 整批換掉參數（讀取存檔 / 設定檔、還原預設值）
  function replaceSettings(src) {
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, DEFAULTS, cleanSettings(src));
    save('pv-settings-v1', S);
  }
  function replaceTypePrefs(prefs) {
    state.typePrefs = prefs && typeof prefs === 'object' ? prefs : {};
    state.typeStyles = {};
    save('pv-types-v1', state.typePrefs);
  }

  // ---------------- 設定面板定義 ----------------
  const isCirc = () => S.mapType === 'circular';
  const isLin = () => S.mapType === 'linear';
  const SCHEMA = [
    { title: '版面', open: true, items: [
      { k: 'mapType', l: '圖形類型', t: 'select', o: [['circular', '環狀'], ['linear', '線性']] },
      { k: 'width', l: '寬度', t: 'range', min: 300, max: 3000, step: 10, u: 'px' },
      { k: 'height', l: '高度', t: 'range', min: 300, max: 3000, step: 10, u: 'px', show: isCirc },
      { k: 'radius', l: '半徑', t: 'range', min: 40, max: 1400, step: 1, u: 'px', show: isCirc },
      { k: 'rotation', l: '起點旋轉', t: 'range', min: -180, max: 180, step: 1, u: '°', show: isCirc },
      { k: 'viewStart', l: '顯示起點 (bp)', t: 'number', min: 1, show: isLin },
      { k: 'viewEnd', l: '顯示終點 (0 = 到結尾)', t: 'number', min: 0, show: isLin },
      { k: 'showEllipsis', l: '兩端顯示 •••', t: 'check', show: isLin },
      { k: 'margin', l: '邊界', t: 'range', min: 0, max: 200, step: 1, u: 'px' },
      { k: 'bg', l: '背景色', t: 'color' },
      { k: 'transparent', l: '透明背景', t: 'check' },
    ] },
    { title: '骨架與標題', items: [
      { k: 'backboneWidth', l: '骨架粗細', t: 'range', min: 0, max: 20, step: 0.5, u: 'px' },
      { k: 'backboneColor', l: '骨架顏色', t: 'color' },
      { k: 'showTitle', l: '顯示名稱', t: 'check' },
      { k: 'titleText', l: '自訂名稱', t: 'text', ph: '（預設使用檔案中的名稱）' },
      { k: 'titleSize', l: '名稱字級', t: 'range', min: 8, max: 72, step: 1, u: 'px' },
      { k: 'showLength', l: '顯示長度 (bp)', t: 'check' },
      { k: 'lengthSize', l: '長度字級', t: 'range', min: 6, max: 48, step: 1, u: 'px' },
      { k: 'titleColor', l: '名稱顏色', t: 'color' },
    ] },
    { title: '特徵外觀', open: true, items: [
      { k: 'featThickness', l: '特徵粗細', t: 'range', min: 4, max: 80, step: 1, u: 'px' },
      { k: 'headLength', l: '箭頭長度', t: 'range', min: 0, max: 80, step: 1, u: 'px' },
      { k: 'headWidth', l: '箭頭寬度倍率', t: 'range', min: 1, max: 2.5, step: 0.05, u: '×' },
      { k: 'laneGap', l: '軌道間距', t: 'range', min: 0, max: 40, step: 1, u: 'px' },
      { k: 'laneMode', l: '重疊特徵堆疊', t: 'select', o: [['inward', '往內 / 往下'], ['outward', '往外 / 往上'], ['strand', '依正反股分兩側']] },
      { k: 'strokeWidth', l: '外框粗細', t: 'range', min: 0, max: 4, step: 0.1, u: 'px' },
      { k: 'strokeColor', l: '外框顏色', t: 'color' },
      { k: 'featOpacity', l: '不透明度', t: 'range', min: 0.1, max: 1, step: 0.05 },
      { k: 'colorMode', l: '配色方式', t: 'select', o: [['type', '依特徵類型'], ['cycle', '每個特徵輪替色']] },
      { k: 'useFileColors', l: '優先使用檔案內顏色', t: 'check', hint: '檔案中特徵自帶的顏色標記' },
      { t: 'custom', id: 'typeStyles', l: '特徵類型樣式' },
    ] },
    { title: '標籤', items: [
      { k: 'labelMode', l: '標籤位置', t: 'select', o: [['auto', '自動（放得下就放內部）'], ['outside', '全部放外部'], ['inside', '僅內部'], ['none', '不顯示']] },
      { k: 'labelStyle', l: '外部標籤樣式', t: 'select', o: [['plain', '文字'], ['box', '色塊底']] },
      { k: 'fontFamily', l: '字型', t: 'select', o: FONTS },
      { k: 'labelSize', l: '外部字級', t: 'range', min: 6, max: 48, step: 1, u: 'px' },
      { k: 'insideSize', l: '內部字級', t: 'range', min: 5, max: 36, step: 1, u: 'px' },
      { k: 'labelBold', l: '粗體', t: 'check' },
      { k: 'labelColorMode', l: '外部文字顏色', t: 'select', o: [['fixed', '固定顏色'], ['feature', '同特徵顏色']] },
      { k: 'labelColor', l: '文字顏色', t: 'color', show: () => S.labelColorMode === 'fixed' },
      { k: 'insideColorMode', l: '內部文字顏色', t: 'select', o: [['auto', '自動黑 / 白'], ['fixed', '固定顏色']] },
      { k: 'insideColor', l: '內部文字顏色', t: 'color', show: () => S.insideColorMode === 'fixed' },
      { k: 'labelDistance', l: '標籤距離', t: 'range', min: 0, max: 200, step: 1, u: 'px' },
      { k: 'leaderColor', l: '引線顏色', t: 'color' },
      { k: 'leaderWidth', l: '引線粗細', t: 'range', min: 0, max: 4, step: 0.1, u: 'px' },
      { k: 'showPosInLabel', l: '標籤附上位置', t: 'check' },
      { k: 'labelHalo', l: '文字加背景色描邊（避免引線壓字）', t: 'check' },
      { t: 'button', l: '重設手動拖曳的標籤位置', act: 'resetLabels' },
    ] },
    { title: 'PCR 產物', open: true, items: [
      { t: 'custom', id: 'pcr' },
      { k: 'pcrShow', l: '在圖上顯示 PCR 產物', t: 'check' },
      { k: 'pcrLineWidth', l: '線條粗細', t: 'range', min: 1, max: 20, step: 0.5, u: 'px' },
      { k: 'pcrLineColor', l: '線條顏色', t: 'color' },
      { k: 'pcrArrowSize', l: '引子三角形大小', t: 'range', min: 0, max: 40, step: 1, u: 'px' },
      { k: 'pcrGap', l: '與特徵 / 彼此間距', t: 'range', min: 0, max: 60, step: 1, u: 'px' },
      { k: 'pcrShowLabel', l: '顯示名稱 / 長度', t: 'check' },
      { k: 'pcrLabelContent', l: '文字內容', t: 'select', o: [['both', '名稱 (長度)'], ['name', '名稱'], ['size', '長度']] },
      { k: 'pcrLabelSize', l: '文字字級', t: 'range', min: 6, max: 30, step: 1, u: 'px' },
      { k: 'pcrLabelColor', l: '文字顏色', t: 'color' },
      { k: 'pcrPrimerLabels', l: '在兩端標出引子名稱', t: 'check' },
      { k: 'pcrPrimerPos', l: '引子名稱位置', t: 'select', o: [['above', '三角形上方（放不下時移到外側）'], ['outside', '兩端外側']], show: () => S.pcrPrimerLabels },
      { k: 'pcrPrimerSize', l: '引子名稱字級', t: 'range', min: 6, max: 30, step: 1, u: 'px', show: () => S.pcrPrimerLabels },
      { k: 'pcrPrimerColorMode', l: '引子名稱顏色', t: 'select', o: [['triangle', '同三角形顏色'], ['text', '同文字顏色']], show: () => S.pcrPrimerLabels },
    ] },
    { title: '刻度尺', items: [
      { k: 'showTicks', l: '顯示刻度', t: 'check' },
      { k: 'tickInterval', l: '間隔 (bp，0 = 自動)', t: 'number', min: 0 },
      { k: 'tickUnit', l: '單位', t: 'select', o: [['bp', 'bp'], ['kb', 'kb']] },
      { k: 'tickSize', l: '字級', t: 'range', min: 6, max: 30, step: 1, u: 'px' },
      { k: 'tickColor', l: '顏色', t: 'color' },
    ] },
    { title: '限制酶切位', items: [
      { k: 'showEnzymes', l: '顯示限制酶切位', t: 'check' },
      { k: 'enzymeMaxCuts', l: '只顯示切點數 ≤', t: 'range', min: 1, max: 6, step: 1, u: '次' },
      { k: 'enzymeShowPos', l: '標籤附上位置', t: 'check' },
      { k: 'enzymeColor', l: '顏色', t: 'color' },
      { t: 'custom', id: 'enzymes', l: '選擇限制酶' },
    ] },
    { title: '高亮區段', items: [
      { k: 'hlEnabled', l: '顯示高亮區段', t: 'check' },
      { k: 'hlStart', l: '起點 (bp)', t: 'number', min: 1 },
      { k: 'hlEnd', l: '終點 (bp)', t: 'number', min: 1 },
      { k: 'hlColor', l: '顏色', t: 'color' },
      { k: 'hlOpacity', l: '不透明度', t: 'range', min: 0.05, max: 1, step: 0.05 },
      { t: 'button', l: '以選取的特徵設定區段', act: 'hlFromSel' },
    ] },
    { title: '匯出與設定', open: true, items: [
      { k: 'pngScale', l: 'PNG / JPG 倍率', t: 'range', min: 1, max: 8, step: 1, u: '×' },
      { t: 'custom', id: 'exportTools' },
    ] },
  ];

  // ---------------- 建立設定面板 ----------------
  function buildSettings() {
    const html = [];
    for (const g of SCHEMA) {
      html.push(`<details class="grp"${g.open ? ' open' : ''}><summary>${esc(g.title)}</summary><div class="grp-body">`);
      for (const it of g.items) html.push(controlHtml(it));
      html.push('</div></details>');
    }
    $('#settings').innerHTML = html.join('');
  }

  function controlHtml(it) {
    const k = it.k;
    const row = (inner, cls = '') => `<div class="row ${cls}" data-row="${k || it.id || ''}">${inner}</div>`;
    switch (it.t) {
      case 'range':
        return row(`<label>${esc(it.l)}</label><div class="ctl"><input type="range" data-k="${k}" min="${it.min}" max="${it.max}" step="${it.step}"><input type="number" class="num" data-k="${k}" step="${it.step}"><span class="unit">${it.u || ''}</span></div>`);
      case 'number':
        return row(`<label>${esc(it.l)}</label><div class="ctl"><input type="number" class="num wide" data-k="${k}" min="${it.min ?? ''}"></div>`);
      case 'color':
        return row(`<label>${esc(it.l)}</label><div class="ctl"><input type="color" data-k="${k}"><input type="text" class="hex" data-k="${k}" spellcheck="false"></div>`);
      case 'check':
        return row(`<label class="chk"><input type="checkbox" data-k="${k}"> ${esc(it.l)}</label>${it.hint ? `<div class="hint">${esc(it.hint)}</div>` : ''}`, 'row-chk');
      case 'select':
        return row(`<label>${esc(it.l)}</label><div class="ctl"><select data-k="${k}">${it.o.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></div>`);
      case 'text':
        return row(`<label>${esc(it.l)}</label><div class="ctl"><input type="text" data-k="${k}" placeholder="${esc(it.ph || '')}"></div>`);
      case 'button':
        return row(`<button class="btn small block" data-act="${it.act}">${esc(it.l)}</button>`);
      case 'custom':
        if (it.id === 'typeStyles') return `<div class="sub-title">${esc(it.l)}</div><div id="typeStyles" class="type-styles"></div>`;
        if (it.id === 'enzymes') {
          return `<div class="sub-title">${esc(it.l)}</div><div class="enz-tools"><button class="btn small" data-act="enzCommon">常用</button><button class="btn small" data-act="enzUnique">所有單切</button><button class="btn small" data-act="enzNone">清除</button><input type="search" id="enzFilter" placeholder="搜尋"></div><div id="enzList" class="enz-grid"></div>`;
        }
        if (it.id === 'pcr') {
          return `<div id="pcrList" class="pcr-list"></div>
            <div class="pcr-add">
              <label>正向 F</label><select id="pcrFwd"></select>
              <label>反向 R</label><select id="pcrRev"></select>
              <button class="btn small primary block" data-act="pcrAdd">＋ 新增 PCR 產物</button>
            </div>
            <details class="primer-add"><summary>以序列新增引子（檔案中沒有標註時）</summary>
              <input type="text" id="primerName" placeholder="引子名稱">
              <input type="text" id="primerSeq" placeholder="5'→3' 序列，例如 GTAAAACGACGGCCAGT" spellcheck="false">
              <button class="btn small block" data-act="primerAdd">搜尋結合位置並加入</button>
              <div class="hint">會在正、反兩股搜尋完全相符的序列；找不到時改用 3' 端 18 nt（允許 5' 端加尾）。</div>
            </details>`;
        }
        if (it.id === 'exportTools') {
          return `<div class="export-grid">
            <button class="btn" data-act="exportSvg">匯出 SVG</button>
            <button class="btn" data-act="exportPng">匯出 PNG</button>
            <button class="btn" data-act="exportJpg">匯出 JPG</button>
            <button class="btn" data-act="copyPng">複製圖片</button>
            <button class="btn" data-act="exportGb">匯出 GenBank</button>
            <button class="btn" data-act="saveCfg">儲存設定檔</button>
            <button class="btn" data-act="loadCfg">載入設定檔</button>
            <button class="btn danger" data-act="resetCfg">還原預設值</button>
          </div><div class="hint">PNG 會依倍率寫入 DPI（倍率 × 96）。SVG 可在 Illustrator / Inkscape 繼續編輯。</div>`;
        }
        return '';
      default:
        return '';
    }
  }

  function syncControls() {
    document.querySelectorAll('#settings [data-k]').forEach((el) => {
      const v = S[el.dataset.k];
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.type === 'color') el.value = PV.toHex(v);
      else el.value = v ?? '';
    });
  }
  function updateVisibility() {
    for (const g of SCHEMA) for (const it of g.items) {
      if (!it.show) continue;
      const row = document.querySelector(`#settings [data-row="${it.k}"]`);
      if (row) row.hidden = !it.show();
    }
    document.querySelectorAll('#mapTypeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.mapType));
  }
  // 參數或資料整批更換後，重建所有面板
  function refreshPanels() {
    syncControls();
    updateVisibility();
    renderTypeStyles();
    renderEnzymes();
    renderTable();
    renderPcr();
  }

  function setSetting(k, v, src) {
    S[k] = v;
    document.querySelectorAll(`#settings [data-k="${k}"]`).forEach((el) => {
      if (el === src) return;
      if (el.type === 'checkbox') el.checked = !!v;
      else if (el.type === 'color') el.value = PV.toHex(v);
      else el.value = v;
    });
    save('pv-settings-v1', S);
    updateVisibility();
    if (k === 'colorMode' || k === 'useFileColors') renderTable();
    if (k === 'mapType') state.labelOffsets = {};
    scheduleRender();
  }

  function onSettingInput(e) {
    const el = e.target;
    const k = el.dataset.k;
    if (!k) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'range' || el.type === 'number') {
      v = parseFloat(el.value);
      if (Number.isNaN(v)) return;
    } else if (el.classList.contains('hex')) {
      if (!CSS.supports('color', el.value)) return;
      v = el.value;
    } else v = el.value;
    setSetting(k, v, el);
  }

  // ---------------- 類型樣式 ----------------
  function typeStyle(type) {
    if (!state.typeStyles[type]) {
      const d = TYPE_DEFAULTS[type] || ['#b6c2cf', 'box'];
      const p = state.typePrefs[type] || {};
      state.typeStyles[type] = {
        color: p.color || d[0], shape: p.shape || d[1],
        visible: p.visible !== undefined ? p.visible : type !== 'source',
      };
    }
    return state.typeStyles[type];
  }
  function setTypeStyle(type, key, val) {
    typeStyle(type)[key] = val;
    state.typePrefs[type] = Object.assign({}, state.typePrefs[type], { [key]: val });
    save('pv-types-v1', state.typePrefs);
    renderTable();
    renderPcr();
    scheduleRender();
  }
  const SHAPES = [['arrow', '箭頭'], ['box', '方塊'], ['marker', '僅標記']];
  // 各類型的特徵數量：{ 類型: 個數 }
  function typeCounts() {
    const counts = {};
    state.features.forEach((f) => { counts[f.type] = (counts[f.type] || 0) + 1; });
    return counts;
  }
  function renderTypeStyles() {
    const box = $('#typeStyles');
    if (!box) return;
    const counts = typeCounts();
    const types = Object.keys(counts).sort();
    if (!types.length) { box.innerHTML = '<div class="hint">載入檔案後顯示</div>'; return; }
    box.innerHTML = types.map((t) => {
      const st = typeStyle(t);
      return `<div class="ts-row" data-type="${esc(t)}">
        <input type="checkbox" data-ts="visible" ${st.visible ? 'checked' : ''} title="顯示 / 隱藏">
        <input type="color" data-ts="color" value="${PV.toHex(st.color)}">
        <span class="ts-name" title="${esc(t)}">${esc(t)} <small>${counts[t]}</small></span>
        <select data-ts="shape">${SHAPES.map(([v, l]) => `<option value="${v}"${st.shape === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      </div>`;
    }).join('');
  }

  // ---------------- 限制酶 ----------------
  function renderEnzymes() {
    const box = $('#enzList');
    if (!box) return;
    const q = ($('#enzFilter')?.value || '').trim().toLowerCase();
    const sel = new Set(S.enzymes);
    const hasSeq = !!(state.rec && state.rec.sequence);
    box.innerHTML = PV.ENZYMES.filter(([n]) => !q || n.toLowerCase().includes(q)).map(([n, site]) => {
      const c = hasSeq ? (state.sites[n] || []).length : null;
      return `<label class="enz${c === 0 ? ' zero' : ''}" title="${site}"><input type="checkbox" data-enz="${n}"${sel.has(n) ? ' checked' : ''}>${n}${c !== null ? `<small>${c}</small>` : ''}</label>`;
    }).join('');
  }

  // ---------------- 特徵表格 ----------------
  const featById = (id) => state.features.find((x) => x.id === id);
  const effStrand = (f) => ({ fwd: 1, rev: -1, none: 0 }[f.ov.dir] ?? f.strand);
  const effShape = (f) => f.ov.shape || typeStyle(f.type).shape;
  const effVisible = (f) => (f.ov.visible !== undefined ? f.ov.visible : typeStyle(f.type).visible);
  const effLabel = (f) => (f.ov.label !== undefined ? f.ov.label : f.label);
  function effColor(f) {
    if (f.ov.color) return f.ov.color;
    if (S.useFileColors && f.fileColor) return f.fileColor;
    if (S.colorMode === 'cycle' && f.cycleIdx >= 0) return PALETTE[f.cycleIdx % PALETTE.length];
    return typeStyle(f.type).color;
  }
  const featLen = (f, L) => (f.end >= f.start ? f.end - f.start + 1 : L - f.start + 1 + f.end);
  const locText = (f) => (f.end >= f.start ? `${f.start}..${f.end}` : `${f.start}..${f.end} (跨原點)`);

  // ---- 篩選 / 排序：只影響列表中列出哪些特徵與順序，不影響圖譜，也不寫入存檔 ----
  const LABEL_POS = [['', '依設定'], ['inside', '內部'], ['outside', '外部'], ['none', '隱藏']];
  const textCmp = new Intl.Collator('zh-Hant', { numeric: true, sensitivity: 'base' }).compare;
  // 每一欄的排序依據（字串用 textCmp 比較，數字直接相減）
  const SORT_KEYS = {
    visible: (f) => (effVisible(f) ? 0 : 1),
    name: (f) => effLabel(f),
    type: (f) => f.type,
    pos: (f) => f.start,
    len: (f, L) => featLen(f, L),
    dir: (f) => { const s = effStrand(f); return s > 0 ? 0 : s < 0 ? 1 : 2; },
    shape: (f) => SHAPES.findIndex(([v]) => v === effShape(f)),
    labelPos: (f) => LABEL_POS.findIndex(([v]) => v === (f.ov.labelPos || '')),
  };
  let tableSort = null; // { key, dir: 1 | -1 }；null = 檔案中的順序
  let listedIds = []; // 目前列出的特徵（「全部顯示 / 隱藏 / 重設」在有篩選時只套用到這些）
  let typeFilterHtml = '';

  const tableFilter = () => ({
    q: $('#featFilter').value.trim().toLowerCase(),
    type: $('#featTypeFilter').value,
    st: $('#featStateFilter').value,
  });
  const filterActive = () => { const { q, type, st } = tableFilter(); return !!(q || type || st); };
  const listedFeatures = () => { const ids = new Set(listedIds); return state.features.filter((f) => ids.has(f.id)); };

  // 類型選單跟著目前的特徵更新；原本選的類型不在了就回到「全部類型」
  function syncTypeFilter() {
    const counts = typeCounts();
    const html = '<option value="">全部類型</option>' +
      Object.keys(counts).sort().map((t) => `<option value="${esc(t)}">${esc(t)} (${counts[t]})</option>`).join('');
    if (html === typeFilterHtml) return;
    const sel = $('#featTypeFilter'), cur = sel.value;
    typeFilterHtml = html;
    sel.innerHTML = html;
    sel.value = counts[cur] ? cur : '';
  }

  function syncTableUi() {
    const on = filterActive();
    $('#featFilterClear').hidden = !on;
    for (const id of ['#featTypeFilter', '#featStateFilter']) $(id).classList.toggle('on', !!$(id).value);
    document.querySelectorAll('.table-bar [data-all]').forEach((b) => { b.textContent = on ? b.dataset.listed : b.dataset.all; });
    document.querySelectorAll('#featHead th').forEach((th) => {
      const b = th.querySelector('[data-sort]');
      if (b && tableSort && tableSort.key === b.dataset.sort) th.setAttribute('aria-sort', tableSort.dir > 0 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
  }

  function renderTable() {
    const tb = $('#featBody');
    const L = state.rec ? state.rec.length : 0;
    syncTypeFilter();
    const { q, type, st } = tableFilter();
    let rows = state.features.filter((f) =>
      (!q || effLabel(f).toLowerCase().includes(q) || f.type.toLowerCase().includes(q)) &&
      (!type || f.type === type) &&
      (!st || (st === 'edited' ? !isEmpty(f.ov) : !!effVisible(f) === (st === 'visible'))));
    if (tableSort) {
      const key = SORT_KEYS[tableSort.key], d = tableSort.dir;
      // 同值時依位置，再同則維持檔案中的順序
      rows = rows.map((f) => [key(f, L), f])
        .sort(([ka, a], [kb, b]) => d * (typeof ka === 'string' ? textCmp(ka, kb) : ka - kb) || a.start - b.start)
        .map(([, f]) => f);
    }
    listedIds = rows.map((f) => f.id);
    syncTableUi();
    if (!rows.length && state.features.length) {
      tb.innerHTML = '<tr class="no-hover"><td class="empty-row" colspan="10">沒有符合篩選條件的特徵　<button class="btn small" data-act="clearFilter">清除篩選</button></td></tr>';
      updateCount();
      return;
    }
    tb.innerHTML = rows.map((f) => `
      <tr data-fid="${f.id}" class="${state.selected === f.id ? 'sel' : ''}${effVisible(f) ? '' : ' hidden-feat'}">
        <td><input type="checkbox" data-f="visible"${effVisible(f) ? ' checked' : ''}></td>
        <td><input type="color" data-f="color" value="${PV.toHex(effColor(f))}"></td>
        <td><input type="text" data-f="label" value="${esc(effLabel(f))}"></td>
        <td class="mono">${esc(f.type)}</td>
        <td class="mono">${locText(f)}</td>
        <td class="mono num-cell">${fmtNum(featLen(f, L))}</td>
        <td><select data-f="dir">${[['', '原始'], ['fwd', '→ 正'], ['rev', '← 反'], ['none', '無方向']].map(([v, l]) => `<option value="${v}"${(f.ov.dir || '') === v ? ' selected' : ''}>${l}${v === '' ? ` (${f.strand > 0 ? '→' : f.strand < 0 ? '←' : '–'})` : ''}</option>`).join('')}</select></td>
        <td><select data-f="shape">${[['', '依類型'], ...SHAPES].map(([v, l]) => `<option value="${v}"${(f.ov.shape || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
        <td><select data-f="labelPos">${LABEL_POS.map(([v, l]) => `<option value="${v}"${(f.ov.labelPos || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
        <td><button class="icon-btn" data-f="reset" title="重設此特徵">↺</button></td>
      </tr>`).join('');
    updateCount();
  }

  function onTableInput(e) {
    const el = e.target;
    const tr = el.closest('tr[data-fid]');
    const key = el.dataset.f;
    if (!tr || !key) return;
    const f = featById(tr.dataset.fid);
    if (!f) return;
    if (key === 'visible') { f.ov.visible = el.checked; tr.classList.toggle('hidden-feat', !el.checked); updateCount(); }
    else if (key === 'color') f.ov.color = el.value;
    else if (key === 'label') { f.ov.label = el.value; renderPcr(); }
    else if (key === 'dir') { f.ov.dir = el.value || undefined; renderPcr(); }
    else if (key === 'shape') f.ov.shape = el.value || undefined;
    else if (key === 'labelPos') f.ov.labelPos = el.value || undefined;
    scheduleRender();
  }
  function updateCount() {
    const n = state.features.length;
    $('#featCount').textContent = !n ? ''
      : `${state.features.filter(effVisible).length} / ${n} 個特徵顯示中` + (filterActive() ? ` · 符合篩選 ${listedIds.length} 個` : '');
  }

  // ---------------- PCR 產物 ----------------
  const isPrimer = (f) => /^primer(_bind)?$/i.test(f.type);
  // 未個別指定顏色時，三角形沿用 primer_bind 類型的顏色
  const pcrColor = (p) => p.color || typeStyle('primer_bind').color;

  // 產物 = 正向引子 5' 端 到 反向引子 5' 端
  function pcrCompute(pair) {
    let f = featById(pair.fwd), r = featById(pair.rev);
    if (!f || !r) return { err: '找不到引子' };
    if (f === r) return { err: '正向與反向引子相同' };
    const sf = effStrand(f), sr = effStrand(r);
    let warn = '';
    if (sf < 0 && sr > 0) { [f, r] = [r, f]; warn = '已自動對調 F / R'; }
    else if (!(sf > 0 && sr < 0)) warn = '引子方向不是一正一反';
    const rec = state.rec, L = rec.length;
    const start = f.start, end = r.end;
    if (end < start && rec.topology !== 'circular') return { err: '反向引子在正向引子上游，線性序列無法擴增' };
    const size = end >= start ? end - start + 1 : L - start + 1 + end;
    return { start, end, size, warn, fwd: f, rev: r };
  }

  function primerOptionHtml(selId, wantStrand) {
    const opt = (f) => {
      const st = effStrand(f);
      return `<option value="${f.id}"${f.id === selId ? ' selected' : ''}>${esc(effLabel(f))} (${f.start}${st > 0 ? ' →' : st < 0 ? ' ←' : ''})</option>`;
    };
    const primers = state.features.filter(isPrimer);
    const others = state.features.filter((f) => !isPrimer(f) && f.type !== 'source');
    // 預設方向相符的引子排前面
    primers.sort((a, b) => (effStrand(b) === wantStrand) - (effStrand(a) === wantStrand) || a.start - b.start);
    return (primers.length ? `<optgroup label="引子">${primers.map(opt).join('')}</optgroup>` : '') +
      (others.length ? `<optgroup label="其他特徵">${others.map(opt).join('')}</optgroup>` : '');
  }

  function renderPcr() {
    const list = $('#pcrList');
    if (!list) return;
    const fs = $('#pcrFwd'), rs = $('#pcrRev');
    const keepF = fs.value, keepR = rs.value;
    fs.innerHTML = primerOptionHtml(keepF, 1);
    rs.innerHTML = primerOptionHtml(keepR, -1);
    if (!state.rec) { list.innerHTML = '<div class="hint">載入檔案後即可選擇引子</div>'; return; }
    if (!state.pcrPairs.length) { list.innerHTML = '<div class="hint">尚未加入 PCR 產物。選擇正向與反向引子後按「新增」。</div>'; return; }
    list.innerHTML = state.pcrPairs.map((p) => {
      const c = pcrCompute(p);
      const fl = featById(p.fwd), rl = featById(p.rev);
      const sub = c.err
        ? `<span class="err">⚠ ${esc(c.err)}</span>`
        : `${fmtNum(c.start)}..${fmtNum(c.end)}${c.end < c.start ? '（跨原點）' : ''}${c.warn ? ` <span class="warn">⚠ ${esc(c.warn)}</span>` : ''}`;
      return `<div class="pcr-row" data-pid="${p.id}">
        <input type="checkbox" data-pcr="visible"${p.visible ? ' checked' : ''} title="顯示 / 隱藏">
        <input type="color" data-pcr="color" value="${PV.toHex(pcrColor(p))}" title="${p.color ? '引子三角形顏色（自訂）' : '引子三角形顏色（同 primer_bind 類型顏色）'}">
        <input type="text" data-pcr="name" value="${esc(p.name)}" placeholder="${esc((fl ? effLabel(fl) : '?') + ' / ' + (rl ? effLabel(rl) : '?'))}">
        <span class="pcr-size">${c.err ? '—' : fmtNum(c.size) + ' bp'}</span>
        <button class="icon-btn" data-pcr="del" title="刪除">×</button>
        <div class="pcr-sub">${sub}</div>
      </div>`;
    }).join('');
  }

  function pcrModel() {
    if (!S.pcrShow) return [];
    const out = [];
    for (const p of state.pcrPairs) {
      if (!p.visible) continue;
      const c = pcrCompute(p);
      if (c.err) continue;
      const name = p.name || `${effLabel(c.fwd)} / ${effLabel(c.rev)}`;
      const sizeText = `${fmtNum(c.size)} bp`;
      const label = S.pcrLabelContent === 'name' ? name : S.pcrLabelContent === 'size' ? sizeText : `${name} (${sizeText})`;
      out.push({
        id: p.id, start: c.start, end: c.end, color: pcrColor(p), label, sizeText, name,
        fwdName: effLabel(c.fwd), revName: effLabel(c.rev),
      });
    }
    return out;
  }

  function onPcrInput(e) {
    const el = e.target;
    const row = el.closest('[data-pid]');
    const p = row && state.pcrPairs.find((x) => x.id === row.dataset.pid);
    if (!p) return;
    const k = el.dataset.pcr;
    if (k === 'visible') p.visible = el.checked;
    else if (k === 'color') p.color = el.value;
    else if (k === 'name') p.name = el.value;
    scheduleRender();
  }

  // 在序列上搜尋引子結合位置
  function findPrimer(seq, primer, circular) {
    const L = seq.length;
    const hits = [];
    const search = (q, strand, partial) => {
      const n = q.length;
      const text = circular ? seq + seq.slice(0, n - 1) : seq;
      let i = text.indexOf(q);
      while (i >= 0 && i < L) {
        const s = i + 1;
        let e = i + n;
        if (e > L) e -= L;
        hits.push({ start: s, end: e, strand, partial });
        i = text.indexOf(q, i + 1);
      }
    };
    const rc = PV.revcomp(primer);
    search(primer, 1, false);
    search(rc, -1, false);
    if (!hits.length && primer.length > 18) {
      const tail = primer.slice(-18);
      search(tail, 1, true);
      search(PV.revcomp(tail), -1, true);
    }
    return hits;
  }

  // 以序列新增的引子（user: true，存檔時記錄序列，原檔變更時可重新搜尋）
  function addUserPrimer(name, seq, h) {
    const f = {
      id: 'u' + ++state.userSeq, user: true, primerSeq: seq, type: 'primer_bind',
      start: h.start, end: h.end, strand: h.strand,
      qualifiers: { label: name, note: `primer sequence: ${seq}` }, label: name,
      fileColor: null, ov: {}, cycleIdx: -1,
    };
    const idx = state.features.findIndex((x) => x.start > f.start);
    state.features.splice(idx < 0 ? state.features.length : idx, 0, f);
    return f;
  }

  // ---------------- 存檔 (.pvs) ----------------
  // .pvs 只記錄介面上的選擇：顯示哪些特徵、顏色 / 名稱、參數、PCR 產物、標籤位置。
  // 不含原檔內容。放在原檔旁邊，檔名為「原檔名.副檔名.pvs」，開啟原檔時自動讀取。
  const SESSION_EXT = '.pvs';
  const SESSION_APP = 'plasmid-viewer-session';

  // 64-bit FNV-1a（兩組 32-bit），用來偵測原檔在編輯中被修改
  function hashText(text) {
    const s = String(text).replace(/\r\n?/g, '\n');
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 15);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  // 不是從檔案載入時，顯示在檔名位置的來源名稱
  const SRC_SAMPLE = '內建範例', SRC_PASTE = '剪貼簿';
  const recFileBase = () => safeName(state.rec ? state.rec.name : 'plasmid');

  // 原檔名（含副檔名）。範例或貼上的文字沒有檔名，以序列名稱 + .gb 代替
  function sourceFileName() {
    if (state.fileName && state.fileName !== SRC_SAMPLE && state.fileName !== SRC_PASTE) return state.fileName;
    return recFileBase() + '.gb';
  }
  const sessionFileName = () => sourceFileName() + SESSION_EXT;

  // 特徵的「身分」：類型 + 位置字串 + 原始名稱。原檔修改後用來重新對應
  function refOf(f) {
    if (f.user) return { u: f.id };
    return { t: f.type, loc: f.locStr, l: f.label, s: f.start };
  }
  const isEmpty = (o) => !o || !Object.keys(o).some((k) => o[k] !== undefined);
  // 只記錄與預設值不同的參數
  function settingsDiff() {
    const o = {};
    for (const k of Object.keys(S)) if (JSON.stringify(S[k]) !== JSON.stringify(DEFAULTS[k])) o[k] = S[k];
    return o;
  }

  function buildSession() {
    const offsets = Object.entries(state.labelOffsets).map(([key, o]) => {
      if (key.startsWith('f:')) {
        const f = featById(key.slice(2));
        return f ? { ref: refOf(f), dx: o.dx, dy: o.dy } : null;
      }
      return { key, dx: o.dx, dy: o.dy };
    }).filter(Boolean);
    return {
      app: SESSION_APP,
      version: 2,
      savedAt: new Date().toISOString(),
      record: state.records.length > 1 ? state.rec.name : undefined,
      settings: settingsDiff(),
      typeStyles: state.typePrefs,
      features: state.features.filter((f) => !f.user && !isEmpty(f.ov)).map((f) => ({ ref: refOf(f), ov: f.ov })),
      userPrimers: state.features.filter((f) => f.user).map((f) => ({
        key: f.id, name: f.label, seq: f.primerSeq, start: f.start, end: f.end, strand: f.strand, ov: f.ov,
      })),
      pcrPairs: state.pcrPairs.map((p) => {
        const f = featById(p.fwd), r = featById(p.rev);
        return { fwd: f && refOf(f), rev: r && refOf(r), name: p.name, color: p.color || null, visible: p.visible };
      }).filter((p) => p.fwd && p.rev),
      labelOffsets: offsets,
    };
  }

  // ---- 記住已授權的資料夾（IndexedDB 可保存資料夾控制代碼）----
  function idb(mode, fn) {
    // 萬一資料庫沒有回應，1.5 秒後放棄（只是少了「記住資料夾」，不影響開檔）
    const timeout = new Promise((_, fail) => setTimeout(() => fail(new Error('IndexedDB timeout')), 1500));
    return Promise.race([timeout, idbRaw(mode, fn)]);
  }
  function idbRaw(mode, fn) {
    return new Promise((ok, fail) => {
      const req = indexedDB.open('plasmid-viewer', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = () => fail(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', mode);
        const r = fn(tx.objectStore('kv'));
        tx.oncomplete = () => ok(r && r.result);
        tx.onerror = () => fail(tx.error);
      };
    });
  }
  const loadDirs = () => idb('readonly', (s) => s.get('dirs')).then((v) => v || []).catch(() => []);
  const saveDirs = (dirs) => idb('readwrite', (s) => s.put(dirs, 'dirs')).catch(() => {});
  const canFolder = () => !!window.showDirectoryPicker;

  async function ensurePerm(h, request) {
    const o = { mode: 'readwrite' };
    try {
      if ((await h.queryPermission(o)) === 'granted') return true;
      if (!request) return false;
      return (await h.requestPermission(o)) === 'granted';
    } catch (e) {
      return false; // 沒有使用者點擊時瀏覽器不允許要求權限
    }
  }
  async function walk(dir, path) {
    let cur = dir;
    for (const p of path.slice(0, -1)) cur = await cur.getDirectoryHandle(p);
    return cur;
  }

  // 在記住的資料夾中找出檔案所在的資料夾。回傳 { dir } / { needPerm } / null
  async function findParentDir(fileHandle, request) {
    for (const d of await loadDirs()) {
      let path = null;
      try { path = await d.resolve(fileHandle); } catch (e) { /* 需要權限才能比對 */ }
      if (!path && (await ensurePerm(d, false))) { try { path = await d.resolve(fileHandle); } catch (e) { /* 不在此資料夾 */ } }
      if (!path) continue;
      if (!(await ensurePerm(d, request))) return { needPerm: d };
      try { return { dir: await walk(d, path) }; } catch (e) { /* 子資料夾已不存在 */ }
    }
    return null;
  }

  async function authorizeFolder(fileHandle) {
    let d;
    try {
      d = await window.showDirectoryPicker({ id: 'pv-folder', mode: 'readwrite', startIn: fileHandle });
    } catch (e) {
      return null;
    }
    let path = null;
    try { path = await d.resolve(fileHandle); } catch (e) { /* ignore */ }
    if (!path) {
      toast(`選擇的資料夾裡沒有「${fileHandle.name}」，請選擇原檔所在的資料夾`, true);
      return null;
    }
    const kept = [];
    for (const x of await loadDirs()) {
      try { if (!(await x.isSameEntry(d))) kept.push(x); } catch (e) { /* 失效的控制代碼 */ }
    }
    await saveDirs([d, ...kept].slice(0, 30));
    return walk(d, path);
  }

  // 取得原檔所在資料夾（需要時詢問授權）。why：對話框中說明用途
  async function acquireFolder(why) {
    const fh = state.origHandle;
    if (!fh || !canFolder()) return null;
    let r = await findParentDir(fh, false);
    if (r && r.needPerm) {
      // 先直接要求（若此時有使用者點擊就會成功），不行再請使用者按一下
      if (!(await ensurePerm(r.needPerm, true))) {
        const v = await ask('允許存取資料夾', `${why}<br>需要允許存取資料夾「${esc(r.needPerm.name)}」。`,
          [{ label: '允許', value: true, primary: true }, { label: '略過', value: false }]);
        if (!v || !(await ensurePerm(r.needPerm, true))) return null;
      }
      r = await findParentDir(fh, false);
    }
    if (r && r.dir) return r.dir;
    const v = await ask('授權原檔所在的資料夾',
      `${why}<br>第一次使用這個資料夾時需要授權一次，之後會記住，自動讀取與儲存「${esc(sessionFileName())}」。<br>` +
      '<span class="muted">只會讀寫 .pvs 檔，不會更動原檔。</span>',
      [{ label: '選擇資料夾並授權…', value: true, primary: true }, { label: '略過', value: false }]);
    if (!v) return null;
    return authorizeFolder(fh);
  }

  async function readSessionIn(dir) {
    try {
      const h = await dir.getFileHandle(sessionFileName());
      return { handle: h, text: await (await h.getFile()).text() };
    } catch (e) {
      return null; // 尚無存檔
    }
  }

  // 開啟原檔後：讀取同資料夾的「原檔名.副檔名.pvs」
  async function linkFolder(readPvs) {
    state.dirHandle = null;
    if (!state.origHandle || !canFolder()) return;
    const dir = readPvs
      ? await acquireFolder(`開啟原檔時會自動讀取同資料夾的「${esc(sessionFileName())}」。`)
      : (await findParentDir(state.origHandle, false) || {}).dir;
    if (!dir) return;
    state.dirHandle = dir;
    if (readPvs) {
      const s = await readSessionIn(dir);
      if (s) applySessionText(s.text, s.handle, true);
      else { state.saveHandle = null; updateFileInfo(); }
    }
  }

  async function writeTo(h, data) {
    const w = await h.createWritable();
    await w.write(data);
    await w.close();
  }
  function saved(name, where) {
    state.sessionName = name;
    setDirty(false);
    toast(`已存檔：${name}${where ? '（' + where + '）' : ''}`);
  }

  async function saveSession(saveAs) {
    if (!needRec()) return;
    if (!(await checkOriginal(true))) return;
    const name = sessionFileName();

    // 1) 直接寫在原檔旁邊
    if (!saveAs && state.origHandle && canFolder()) {
      if (!state.dirHandle) state.dirHandle = await acquireFolder(`存檔會寫在原檔旁邊：「${esc(name)}」。`);
      if (state.dirHandle) {
        try {
          const existing = await readSessionIn(state.dirHandle);
          // 資料夾裡已有存檔，但目前畫面不是從它讀取的 → 確認後才覆蓋
          if (existing && !(state.saveHandle && await state.saveHandle.isSameEntry(existing.handle))) {
            const v = await ask('已有存檔', `資料夾裡已經有「${esc(name)}」。`, [
              { label: '覆蓋', value: 'over', primary: true },
              { label: '先讀取它（放棄目前修改）', value: 'load' },
              { label: '取消', value: null },
            ]);
            if (v === 'load') { applySessionText(existing.text, existing.handle, true); return; }
            if (v !== 'over') return;
          }
          const h = await state.dirHandle.getFileHandle(name, { create: true });
          if (!h.name.toLowerCase().endsWith(SESSION_EXT) || await state.origHandle.isSameEntry(h)) throw new Error('檔名錯誤');
          await writeTo(h, JSON.stringify(buildSession(), null, 1));
          state.saveHandle = h;
          saved(name, '與原檔同資料夾');
          return;
        } catch (e) {
          toast('無法寫入原檔所在資料夾：' + e.message, true);
        }
      }
    }

    const data = JSON.stringify(buildSession(), null, 1);
    // 2) 另存新檔，或沒有資料夾權限：存檔對話框（從原檔資料夾開始）
    if (window.showSaveFilePicker) {
      try {
        let h = !saveAs && !state.origHandle && state.saveHandle;
        if (!h) {
          h = await window.showSaveFilePicker(Object.assign({
            suggestedName: name,
            types: [{ description: 'Plasmid Viewer 存檔', accept: { 'application/json': [SESSION_EXT] } }],
          }, startIn()));
        }
        if (!h.name.toLowerCase().endsWith(SESSION_EXT) ||
            (state.origHandle && await state.origHandle.isSameEntry(h))) {
          toast(`存檔副檔名必須是 ${SESSION_EXT}，未寫入任何檔案（避免覆蓋原檔）`, true);
          return;
        }
        await writeTo(h, data);
        state.saveHandle = h;
        saved(h.name);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    // 3) 不支援的瀏覽器：下載
    download(new Blob([data], { type: 'application/json' }), name);
    state.sessionName = name;
    setDirty(false);
    toast(`此瀏覽器無法直接寫入原資料夾，已下載「${name}」，請放到原檔旁邊（建議使用 Chrome / Edge）`, true);
  }

  // ---- 原檔在編輯中被其他程式修改 ----
  // 回傳 null = 沒變；{ missing } = 找不到原檔；{ file, text } = 內容已改變
  async function originalChanged() {
    const h = state.origHandle;
    if (!h || !state.origMeta) return null;
    let f;
    try { f = await h.getFile(); } catch (e) { return { missing: true }; }
    if (f.lastModified === state.origMeta.lastModified && f.size === state.origMeta.size) return null;
    const text = await f.text();
    if (hashText(text) === hashText(state.sourceText)) {
      state.origMeta = { lastModified: f.lastModified, size: f.size };
      return null;
    }
    return { file: f, text };
  }

  let checkingOrig = false;
  // onSave = true 時可選「取消」；回傳 false 代表取消存檔
  async function checkOriginal(onSave) {
    if (checkingOrig || !state.rec) return true;
    checkingOrig = true;
    try {
      const ch = await originalChanged();
      if (!ch) return true;
      if (ch.missing) {
        if (!state.origMissingNotified) {
          state.origMissingNotified = true;
          toast(`找不到原檔「${state.fileName}」（可能已被移動、改名或刪除）。`, true);
        }
        return true;
      }
      const v = await ask('原檔已被修改',
        `「${esc(state.fileName)}」在開啟後被其他程式修改了（${esc(fmtTime(ch.file.lastModified))}）。<br>` +
        '要重新載入新版原檔，並把目前的顯示設定、PCR 產物與標籤位置對應過去嗎？<br>' +
        '<span class="muted">原檔本身不會被更動。</span>',
        [
          { label: '重新載入並套用目前設定', value: 'reload', primary: true },
          { label: onSave ? '直接存檔' : '暫時不要', value: 'keep' },
          ...(onSave ? [{ label: '取消', value: null }] : []),
        ]);
      if (v === 'reload') { reloadOriginal(ch); return true; }
      if (v === 'keep') {
        state.origMeta = { lastModified: ch.file.lastModified, size: ch.file.size };
        return true;
      }
      return !onSave;
    } finally {
      checkingOrig = false;
    }
  }

  function reloadOriginal(ch) {
    const sess = buildSession();
    const keep = { saveHandle: state.saveHandle, sessionName: state.sessionName, origHandle: state.origHandle, dir: state.dirHandle };
    if (!loadText(ch.text, state.fileName, { handle: keep.origHandle, file: ch.file })) return;
    state.dirHandle = keep.dir;
    applySession(sess, keep.saveHandle, false);
    state.sessionName = keep.sessionName;
    setDirty(true);
  }

  // ---- 對話框 ----
  let modalResolve = null;
  function ask(title, html, buttons) {
    $('#modalTitle').textContent = title;
    $('#modalMsg').innerHTML = html;
    $('#modalBtns').innerHTML = buttons.map((b, i) => `<button class="btn${b.primary ? ' primary' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('');
    $('#modal').hidden = false;
    return new Promise((ok) => {
      modalResolve = (i) => { $('#modal').hidden = true; modalResolve = null; ok(i === null ? null : buttons[i].value); };
    });
  }
  const fmtTime = (t) => { try { return new Date(t).toLocaleString('zh-TW'); } catch (e) { return String(t); } };

  function parseSession(text) {
    let sess;
    try { sess = JSON.parse(text); } catch (e) { toast('存檔格式錯誤', true); return null; }
    if (!sess || sess.app !== SESSION_APP) { toast('這不是 Plasmid Viewer 存檔', true); return null; }
    return sess;
  }
  function applySessionText(text, handle, auto) {
    const sess = parseSession(text);
    if (sess) applySession(sess, handle, auto);
  }

  // 單獨開啟 .pvs：找同資料夾的原檔，找不到再請使用者選
  let pendingSession = null;
  async function openSessionFile(file, handle, haveOriginal) {
    const sess = parseSession(await file.text());
    if (!sess) return;
    const origName = file.name.slice(0, -SESSION_EXT.length);
    if (state.rec && (haveOriginal || state.fileName === origName)) {
      applySession(sess, handle, false);
      return;
    }
    if (handle && canFolder()) {
      const r = await findParentDir(handle, true);
      if (r && r.dir) {
        try {
          const oh = await r.dir.getFileHandle(origName);
          const of = await oh.getFile();
          if (loadText(await of.text(), of.name, { handle: oh, file: of })) {
            state.dirHandle = r.dir;
            applySession(sess, handle, false);
            return;
          }
        } catch (e) { /* 同資料夾沒有原檔 */ }
      }
    }
    const v = await ask('選擇原檔',
      `「${esc(file.name)}」只記錄顯示設定，需要搭配原檔「${esc(origName)}」使用。`,
      [{ label: '選擇原檔…', value: true, primary: true }, { label: '取消', value: false }]);
    if (!v) return;
    pendingSession = { sess, handle, origName };
    if (FSA) {
      const keep = state.saveHandle;
      state.saveHandle = handle || null; // 讓選檔視窗從 .pvs 所在資料夾開始
      const r = await pickFiles(false);
      state.saveHandle = keep;
      if (r) { if (r.length) applyPendingWith(r[0].file, r[0].handle); else pendingSession = null; return; }
    }
    $('#origInput').click();
  }

  async function applyPendingWith(file, handle) {
    const p = pendingSession;
    pendingSession = null;
    if (!p) return;
    if (file.name !== p.origName) {
      const v = await ask('檔名不同',
        `選擇的檔案「${esc(file.name)}」不是存檔對應的「${esc(p.origName)}」。仍要套用嗎？`,
        [{ label: '套用', value: true, primary: true }, { label: '取消', value: false }]);
      if (!v) return;
    }
    if (!loadText(await file.text(), file.name, { handle, file })) return;
    applySession(p.sess, p.handle, false);
    linkFolder(false);
  }

  // 依類型 / 位置字串 / 名稱把存檔中的設定對應到目前的特徵（原檔修改過也能對應）
  function applySession(sess, saveHandle, auto) {
    replaceSettings(sess.settings);
    replaceTypePrefs(sess.typeStyles);

    let ri = sess.record ? state.records.findIndex((r) => r.name === sess.record) : 0;
    if (ri < 0) ri = 0;
    selectRecord(ri);
    const rec = state.rec;

    const missing = [];
    const claimed = new Set();
    const userMap = {};

    for (const up of sess.userPrimers || []) {
      let hit = null;
      if (rec.sequence && up.seq) {
        const hits = findPrimer(rec.sequence, up.seq, rec.topology === 'circular').filter((h) => h.strand === up.strand);
        hits.sort((a, b) => Math.abs(a.start - up.start) - Math.abs(b.start - up.start));
        hit = hits[0];
      } else if (!rec.sequence) hit = { start: up.start, end: up.end, strand: up.strand };
      if (!hit) { missing.push(`引子「${up.name}」（序列中找不到結合位置）`); continue; }
      const f = addUserPrimer(up.name, up.seq, hit);
      f.ov = Object.assign({}, up.ov);
      userMap[up.key] = f.id;
    }

    const resolve = (ref) => {
      if (!ref) return null;
      if (ref.u) return userMap[ref.u] || null;
      const same = state.features.filter((f) => !f.user && f.type === ref.t);
      let c = same.filter((f) => f.locStr === ref.loc && f.label === ref.l);
      if (!c.length) c = same.filter((f) => f.label === ref.l);
      if (!c.length) c = same.filter((f) => f.locStr === ref.loc);
      if (!c.length) return null;
      c.sort((a, b) => (claimed.has(a.id) - claimed.has(b.id)) || Math.abs(a.start - ref.s) - Math.abs(b.start - ref.s));
      return c[0].id;
    };

    for (const it of sess.features || []) {
      if (!it || !it.ref) continue;
      const id = resolve(it.ref);
      if (!id) { missing.push(`特徵「${it.ref.l}」（${it.ref.t} ${it.ref.loc}）的設定`); continue; }
      claimed.add(id);
      featById(id).ov = Object.assign({}, it.ov);
    }

    state.pcrPairs = [];
    for (const p of sess.pcrPairs || []) {
      const fwd = resolve(p.fwd), rev = resolve(p.rev);
      const nm = p.name || `${(p.fwd && (p.fwd.l || p.fwd.u)) || '?'} / ${(p.rev && (p.rev.l || p.rev.u)) || '?'}`;
      if (!fwd || !rev) { missing.push(`PCR 產物「${nm}」（找不到引子）`); continue; }
      state.pcrPairs.push({ id: 'p' + ++state.pcrSeq, fwd, rev, name: p.name || '', color: p.color || null, visible: p.visible !== false });
    }

    state.labelOffsets = {};
    for (const o of sess.labelOffsets || []) {
      if (o.key) { state.labelOffsets[o.key] = { dx: o.dx, dy: o.dy }; continue; }
      const id = resolve(o.ref);
      if (id) state.labelOffsets['f:' + id] = { dx: o.dx, dy: o.dy };
    }

    // 讀取的 .pvs 就是之後 Ctrl+S 覆寫的對象
    state.saveHandle = saveHandle && saveHandle.name.toLowerCase().endsWith(SESSION_EXT) ? saveHandle : null;
    state.sessionName = state.saveHandle ? state.saveHandle.name : '';
    refreshPanels();
    draw();
    setDirty(false);
    updateFileInfo();

    if (missing.length) {
      ask('部分設定無法對應',
        `原檔可能已修改，以下 ${missing.length} 項找不到對應的特徵，已略過：<ul>${missing.slice(0, 20).map((m) => `<li>${esc(m)}</li>`).join('')}</ul>${missing.length > 20 ? `…另有 ${missing.length - 20} 項` : ''}其餘設定已套用。`,
        [{ label: '確定', value: true, primary: true }]);
    } else {
      toast(auto ? `已自動讀取 ${state.sessionName || '存檔'}` : '已套用存檔');
    }
  }

  // ---- 未存檔提示 ----
  function setDirty(v) {
    state.dirty = !!(v && state.rec);
    const b = $('#btnSave');
    if (b) b.classList.toggle('dirty', state.dirty);
    document.title = (state.dirty ? '● ' : '') + 'Plasmid Viewer 質體圖譜';
    updateFileInfo();
  }
  function updateFileInfo() {
    const rec = state.rec;
    if (!rec) return;
    $('#fileInfo').innerHTML = `<b>${esc(rec.name)}</b> · ${fmtNum(rec.length)} bp · ${rec.topology === 'circular' ? '環狀' : '線性'} · ${rec.features.length} 個特徵` +
      (state.fileName ? ` · <span class="muted">${esc(state.fileName)}</span>` : '') +
      (state.sessionName ? ` · <span class="muted">存檔：${esc(state.sessionName)}</span>` : '');
  }

  // ---------------- 載入資料 ----------------
  // opts.handle：原檔的檔案控制代碼（可取得時），用來在原資料夾存檔與偵測原檔被修改
  function loadText(text, fileName, opts) {
    opts = opts || {};
    let recs;
    try {
      recs = PV.GenBank.parse(text);
    } catch (e) {
      toast(e.message, true);
      return false;
    }
    state.records = recs;
    state.fileName = fileName || '';
    state.sourceText = String(text);
    state.sessionName = '';
    state.saveHandle = null;
    state.origHandle = opts.handle || null;
    state.origMeta = opts.file ? { lastModified: opts.file.lastModified, size: opts.file.size } : null;
    state.origMissingNotified = false;
    state.dirHandle = null;
    state.userSeq = 0;
    const sel = $('#recordSelect');
    sel.hidden = recs.length < 2;
    sel.innerHTML = recs.map((r, i) => `<option value="${i}">${esc(r.name)} (${fmtNum(r.length)} bp)</option>`).join('');
    selectRecord(0);
    setDirty(false);
    return true;
  }

  function selectRecord(i) {
    const rec = state.records[i];
    state.rec = rec;
    state.selected = null;
    state.labelOffsets = {};
    let ci = 0;
    state.features = rec.features.map((f) => {
      const shape = typeStyle(f.type).shape;
      return Object.assign({}, f, { ov: {}, cycleIdx: f.type !== 'source' && shape !== 'marker' ? ci++ : -1 });
    });
    state.sites = rec.sequence ? PV.findSites(rec.sequence, rec.topology === 'circular') : {};
    state.pcrPairs = [];
    $('#recordSelect').value = String(i);
    updateFileInfo();
    $('#dropHint').hidden = true;
    refreshPanels();
    scheduleRender();
    if (rec.warnings.length) toast(rec.warnings.slice(0, 3).join('\n'), true);
  }

  const isSessionFile = (f) => f.name.toLowerCase().endsWith(SESSION_EXT);

  // 可一次選取 / 拖入原檔與 .pvs。只開原檔時，自動讀取同資料夾的 .pvs
  // 每一項可以是 File，或 { file, handle }（瀏覽器支援檔案存取 API 時）
  async function readFiles(list) {
    const entries = [...list].map((x) => (x instanceof File ? { file: x, handle: null } : x));
    if (!entries.length) return;
    if (state.dirty && !(await confirmDiscard())) return;
    const original = entries.find((x) => !isSessionFile(x.file));
    const session = entries.find((x) => isSessionFile(x.file));
    let loaded = false;
    if (original) {
      const { file, handle } = original;
      if (/\.(dna|xdna)$/i.test(file.name)) {
        toast('不支援二進位格式，請先轉存為 GenBank (.gb)', true);
      } else {
        try { loaded = loadText(await file.text(), file.name, { handle, file }); } catch (e) { toast('讀取檔案失敗', true); }
      }
    }
    if (session) {
      try { await openSessionFile(session.file, session.handle, loaded); } catch (e) { toast('讀取存檔失敗', true); }
      if (loaded) linkFolder(false);
    } else if (loaded) {
      if (state.origHandle) await linkFolder(true);
      else if (canFolder()) toast('用拖放或「開啟檔案」按鈕開啟，才能自動讀取同資料夾的 .pvs');
    }
  }

  // ---- 檔案存取 API（Chrome / Edge）：取得檔案控制代碼才能讀寫原檔旁邊的 .pvs ----
  const FSA = !!(window.showOpenFilePicker && window.showSaveFilePicker);
  const OPEN_EXTS = ['.gb', '.gbk', '.genbank', '.gbff', '.gbf', '.ape', '.txt', '.fa', '.fasta', '.fna'];
  const startIn = () => {
    const h = state.origHandle || state.saveHandle;
    return h ? { startIn: h } : {};
  };
  async function pickFiles(withSession) {
    const types = [{ description: withSession ? '序列檔 / Plasmid Viewer 存檔' : '序列檔', accept: { 'text/plain': withSession ? OPEN_EXTS.concat(SESSION_EXT) : OPEN_EXTS } }];
    try {
      const hs = await window.showOpenFilePicker(Object.assign({ multiple: withSession, types }, startIn()));
      return await Promise.all(hs.map(async (h) => ({ file: await h.getFile(), handle: h })));
    } catch (e) {
      if (e && e.name === 'AbortError') return [];
      return null; // 不支援，改用傳統選檔
    }
  }
  async function openFiles() {
    if (FSA) {
      const r = await pickFiles(true);
      if (r) { if (r.length) readFiles(r); return; }
    }
    $('#fileInput').click();
  }

  async function confirmDiscard() {
    const v = await ask('尚未存檔', '目前的修改還沒存檔，要先存檔嗎？', [
      { label: '存檔', value: 'save', primary: true },
      { label: '不存檔', value: 'discard' },
      { label: '取消', value: null },
    ]);
    if (v === 'save') { await saveSession(false); return !state.dirty; }
    return v === 'discard';
  }

  // ---------------- 繪圖 ----------------
  function buildModel() {
    const rec = state.rec;
    if (!rec) return null;
    const items = [];
    for (const f of state.features) {
      if (!effVisible(f)) continue;
      items.push({
        id: f.id, label: effLabel(f), color: effColor(f), shape: effShape(f),
        strand: effStrand(f), start: f.start, end: f.end, labelPos: f.ov.labelPos,
      });
    }
    const enzymes = [];
    if (S.showEnzymes) {
      for (const n of S.enzymes) {
        const pos = state.sites[n] || [];
        if (pos.length && pos.length <= S.enzymeMaxCuts) pos.forEach((p) => enzymes.push({ name: n, pos: p }));
      }
    }
    return { name: rec.name, length: rec.length, topology: rec.topology, items, enzymes, pcr: pcrModel() };
  }

  let raf = 0;
  // changed = false 時只是重畫（例如選取特徵），不算修改
  function scheduleRender(changed = true) {
    if (changed && state.rec && !state.dirty) setDirty(true);
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; draw(); });
  }
  function draw() {
    const res = PV.render(buildModel(), S, { selected: state.selected, offsets: state.labelOffsets });
    const pv = $('#preview');
    pv.innerHTML = res.svg;
    pv.classList.toggle('checker', !!S.transparent);
    applyZoom();
    $('#sizeInfo').textContent = `${res.width} × ${res.height} px`;
  }
  function applyZoom() {
    const svg = $('#preview svg');
    if (!svg) return;
    const wrap = $('#previewWrap');
    wrap.classList.toggle('fit', state.zoom === 'fit');
    if (state.zoom === 'fit') { svg.style.width = ''; svg.style.height = ''; }
    else {
      svg.style.width = svg.getAttribute('width') * state.zoom + 'px';
      svg.style.height = svg.getAttribute('height') * state.zoom + 'px';
    }
  }

  // ---------------- 匯出 ----------------
  function exportSvgString() {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + PV.render(buildModel(), S, { export: true, offsets: state.labelOffsets }).svg;
  }
  const baseName = () => recFileBase() + (S.mapType === 'linear' ? '_linear' : '_map');

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function toCanvas(fillWhite) {
    const res = PV.render(buildModel(), S, { export: true, offsets: state.labelOffsets });
    const scale = +S.pngScale || 1;
    const img = new Image();
    await new Promise((ok, fail) => {
      img.onload = ok;
      img.onerror = () => fail(new Error('SVG 轉換失敗'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(res.svg);
    });
    const c = document.createElement('canvas');
    c.width = Math.round(res.width * scale);
    c.height = Math.round(res.height * scale);
    const ctx = c.getContext('2d');
    if (fillWhite) { ctx.fillStyle = S.transparent ? '#ffffff' : S.bg; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const canvasBlob = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  async function pngWithDpi(blob, dpi) {
    const src = new Uint8Array(await blob.arrayBuffer());
    const hasPhys = new TextDecoder('latin1').decode(src.subarray(0, Math.min(src.length, 200))).includes('pHYs');
    if (hasPhys) return blob;
    const ppm = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(21);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4);
    dv.setUint32(8, ppm);
    dv.setUint32(12, ppm);
    chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const out = new Uint8Array(src.length + 21);
    out.set(src.subarray(0, 33));
    out.set(chunk, 33);
    out.set(src.subarray(33), 54);
    return new Blob([out], { type: 'image/png' });
  }

  const actions = {
    exportSvg() {
      if (!needRec()) return;
      download(new Blob([exportSvgString()], { type: 'image/svg+xml' }), baseName() + '.svg');
    },
    async exportPng() {
      if (!needRec()) return;
      try {
        const c = await toCanvas(false);
        const blob = await pngWithDpi(await canvasBlob(c, 'image/png'), 96 * (+S.pngScale || 1));
        download(blob, baseName() + '.png');
      } catch (e) { toast(e.message, true); }
    },
    async exportJpg() {
      if (!needRec()) return;
      try {
        const c = await toCanvas(true);
        download(await canvasBlob(c, 'image/jpeg', 0.95), baseName() + '.jpg');
      } catch (e) { toast(e.message, true); }
    },
    async copyPng() {
      if (!needRec()) return;
      try {
        const c = await toCanvas(false);
        const blob = await canvasBlob(c, 'image/png');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('已複製圖片到剪貼簿');
      } catch (e) { toast('此瀏覽器不允許複製圖片，請改用匯出 PNG', true); }
    },
    exportGb() {
      if (!needRec()) return;
      const feats = state.features.map((f) => {
        const q = Object.assign({}, f.qualifiers);
        if (f.ov.label !== undefined) q.label = f.ov.label;
        if (f.ov.color) { q.ApEinfo_fwdcolor = f.ov.color; q.ApEinfo_revcolor = f.ov.color; }
        return { type: f.type, locStr: f.locStr, start: f.start, end: f.end, strand: f.strand, qualifiers: q };
      });
      const txt = PV.GenBank.toGenBank(state.rec, feats);
      download(new Blob([txt], { type: 'text/plain' }), recFileBase() + '.gb');
    },
    saveCfg() {
      const cfg = { app: 'plasmid-viewer', version: 1, settings: S, typeStyles: state.typePrefs };
      download(new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }), 'plasmid-viewer-settings.json');
    },
    loadCfg() { $('#cfgInput').click(); },
    async resetCfg() {
      const v = await ask('還原預設值', '確定要把所有參數與類型樣式還原為預設值？手動拖曳的標籤位置也會重設。',
        [{ label: '還原', value: true, primary: true }, { label: '取消', value: false }]);
      if (!v) return;
      replaceSettings(null);
      replaceTypePrefs(null);
      state.labelOffsets = {};
      refreshPanels();
      scheduleRender();
    },
    pcrAdd() {
      if (!needRec()) return;
      const fwd = $('#pcrFwd').value, rev = $('#pcrRev').value;
      if (!fwd || !rev) { toast('此序列沒有可選的特徵，請先用序列新增引子', true); return; }
      const pair = { id: 'p' + ++state.pcrSeq, fwd, rev, name: '', color: null, visible: true };
      const c = pcrCompute(pair);
      if (c.err) { toast(c.err, true); return; }
      state.pcrPairs.push(pair);
      if (c.warn) toast(c.warn, true);
      renderPcr();
      scheduleRender();
    },
    primerAdd() {
      if (!needRec()) return;
      const rec = state.rec;
      if (!rec.sequence) { toast('此檔案沒有序列，無法搜尋', true); return; }
      const seq = $('#primerSeq').value.toUpperCase().replace(/[^ACGTU]/g, '').replace(/U/g, 'T');
      const name = $('#primerName').value.trim() || `primer ${state.userSeq + 1}`;
      if (seq.length < 10) { toast('請輸入至少 10 nt 的引子序列', true); return; }
      const hits = findPrimer(rec.sequence, seq, rec.topology === 'circular');
      if (!hits.length) { toast(`找不到「${name}」的結合位置`, true); return; }
      for (const h of hits) addUserPrimer(name, seq, h);
      const h = hits[0];
      toast(`已加入「${name}」：${h.start}..${h.end} ${h.strand > 0 ? '正股 →' : '反股 ←'}` +
        (h.partial ? '（僅 3\' 端 18 nt 相符）' : '') + (hits.length > 1 ? `，共 ${hits.length} 個結合位置` : ''), hits.length > 1);
      $('#primerSeq').value = '';
      $('#primerName').value = '';
      renderTypeStyles();
      renderTable();
      renderPcr();
      scheduleRender();
    },
    saveSession() { saveSession(false); },
    resetLabels() { state.labelOffsets = {}; scheduleRender(); },
    hlFromSel() {
      const f = featById(state.selected);
      if (!f) { toast('請先在圖上或表格中點選一個特徵', true); return; }
      setSetting('hlStart', f.start);
      setSetting('hlEnd', f.end);
      setSetting('hlEnabled', true);
    },
    enzCommon() { setSetting('enzymes', PV.DEFAULT_ENZYMES.slice()); renderEnzymes(); },
    enzNone() { setSetting('enzymes', []); renderEnzymes(); },
    enzUnique() {
      setSetting('enzymes', PV.ENZYMES.map(([n]) => n).filter((n) => (state.sites[n] || []).length === 1));
      renderEnzymes();
    },
    // 有篩選時只套用到列出的特徵；沒有篩選時就是全部
    showAll() { listedFeatures().forEach((f) => { f.ov.visible = true; }); renderTable(); scheduleRender(); },
    hideAll() { listedFeatures().forEach((f) => { f.ov.visible = false; }); renderTable(); scheduleRender(); },
    resetFeats() { listedFeatures().forEach((f) => { f.ov = {}; }); renderTable(); renderPcr(); scheduleRender(); },
    clearFilter() {
      for (const id of ['#featFilter', '#featTypeFilter', '#featStateFilter']) $(id).value = '';
      renderTable();
    },
  };
  function needRec() {
    if (!state.rec) { toast('請先載入檔案', true); return false; }
    return true;
  }

  // ---------------- 互動 ----------------
  let toastTimer = 0;
  function toast(msg, isErr) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, isErr ? 6000 : 2500);
  }

  function selectFeature(id, scroll) {
    state.selected = id;
    document.querySelectorAll('#featBody tr').forEach((tr) => tr.classList.toggle('sel', tr.dataset.fid === id));
    if (id && scroll) {
      const tr = document.querySelector(`#featBody tr[data-fid="${id}"]`);
      if (tr) tr.scrollIntoView({ block: 'nearest' });
    }
    scheduleRender(false);
  }

  function svgPoint(e) {
    const svg = $('#preview svg');
    const m = svg && svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  function tooltipFor(fid) {
    const f = featById(fid);
    if (!f) return '';
    const st = effStrand(f);
    return `<b>${esc(effLabel(f))}</b><div>${esc(f.type)} · ${locText(f)}</div><div>${fmtNum(featLen(f, state.rec.length))} bp · ${st > 0 ? '正股 →' : st < 0 ? '反股 ←' : '無方向'}</div>`;
  }

  function pcrTooltip(pid) {
    const p = pcrModel().find((x) => x.id === pid);
    if (!p) return '';
    return `<b>PCR：${esc(p.name)}</b><div>${fmtNum(p.start)}..${fmtNum(p.end)}${p.end < p.start ? '（跨原點）' : ''}</div><div>${p.sizeText}</div><div>F：${esc(p.fwdName)} · R：${esc(p.revName)}</div>`;
  }

  function bindPreview() {
    const pv = $('#preview');
    const tip = $('#tooltip');
    let drag = null;
    let justDragged = false;

    pv.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('[data-lkey]');
      if (!g || e.button !== 0) return;
      const p = svgPoint(e);
      const key = g.dataset.lkey;
      const o = state.labelOffsets[key] || { dx: 0, dy: 0 };
      drag = { key, sx: p.x, sy: p.y, dx: o.dx, dy: o.dy, moved: false };
      pv.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    pv.addEventListener('pointermove', (e) => {
      if (drag) {
        const p = svgPoint(e);
        const dx = p.x - drag.sx, dy = p.y - drag.sy;
        if (Math.abs(dx) + Math.abs(dy) > 1) drag.moved = true;
        state.labelOffsets[drag.key] = { dx: drag.dx + dx, dy: drag.dy + dy };
        tip.hidden = true;
        scheduleRender();
        return;
      }
      const g = e.target.closest('[data-fid],[data-lfid],[data-pid]');
      if (g && state.rec) {
        tip.innerHTML = g.dataset.pid ? pcrTooltip(g.dataset.pid) : tooltipFor(g.dataset.fid || g.dataset.lfid);
        tip.hidden = false;
        const pad = 14;
        let x = e.clientX + pad, y = e.clientY + pad;
        const r = tip.getBoundingClientRect();
        if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
        if (y + r.height > innerHeight - 8) y = e.clientY - r.height - pad;
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
      } else tip.hidden = true;
    });
    const end = () => {
      if (drag) { justDragged = drag.moved; drag = null; }
    };
    pv.addEventListener('pointerup', end);
    pv.addEventListener('pointercancel', end);
    pv.addEventListener('pointerleave', () => { if (!drag) tip.hidden = true; });
    pv.addEventListener('click', (e) => {
      if (justDragged) { justDragged = false; return; }
      const g = e.target.closest('[data-fid],[data-lfid]');
      selectFeature(g ? g.dataset.fid || g.dataset.lfid : null, true);
    });
    pv.addEventListener('dblclick', (e) => {
      const g = e.target.closest('[data-lkey]');
      if (g) { delete state.labelOffsets[g.dataset.lkey]; scheduleRender(); }
    });
  }

  function bindUI() {
    const side = $('#settings');
    side.addEventListener('input', (e) => {
      if (e.target.id === 'enzFilter') { renderEnzymes(); return; }
      if (e.target.dataset.pcr) { onPcrInput(e); return; }
      const ts = e.target.dataset.ts;
      if (ts) {
        const type = e.target.closest('[data-type]').dataset.type;
        setTypeStyle(type, ts, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
        return;
      }
      if (e.target.dataset.enz) {
        const set = new Set(S.enzymes);
        if (e.target.checked) set.add(e.target.dataset.enz); else set.delete(e.target.dataset.enz);
        setSetting('enzymes', [...set]);
        return;
      }
      onSettingInput(e);
    });
    document.addEventListener('click', (e) => {
      const del = e.target.closest('[data-pcr="del"]');
      if (del) {
        const id = del.closest('[data-pid]').dataset.pid;
        state.pcrPairs = state.pcrPairs.filter((p) => p.id !== id);
        renderPcr();
        scheduleRender();
        return;
      }
      const b = e.target.closest('[data-act]');
      if (b && actions[b.dataset.act]) { e.preventDefault(); actions[b.dataset.act](); }
    });

    // 支援檔案存取 API 時改用新的選檔視窗，才能取得原檔位置
    $('#fileInput').closest('label').addEventListener('click', (e) => {
      if (FSA && e.target !== $('#fileInput')) { e.preventDefault(); openFiles(); }
    });
    // 回到視窗時檢查原檔是否被其他程式修改
    window.addEventListener('focus', () => {
      if (state.rec && !modalResolve) setTimeout(() => checkOriginal(false), 200);
    });
    $('#fileInput').addEventListener('change', (e) => {
      const files = [...e.target.files];
      e.target.value = '';
      readFiles(files);
    });
    $('#origInput').addEventListener('change', (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) applyPendingWith(f);
    });
    $('#modalBtns').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b && modalResolve) modalResolve(+b.dataset.i);
    });
    window.addEventListener('beforeunload', (e) => {
      if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
    });
    $('#cfgInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      file.text().then((txt) => {
        const cfg = JSON.parse(txt);
        if (!cfg || typeof cfg.settings !== 'object') throw new Error('not a settings file');
        // 設定檔沒寫到的參數維持目前的值
        replaceSettings(Object.assign({}, S, cfg.settings));
        replaceTypePrefs(cfg.typeStyles);
        refreshPanels();
        scheduleRender();
        toast('已載入設定');
      }).catch(() => toast('設定檔格式錯誤', true));
    });
    $('#btnSample').addEventListener('click', async () => {
      if (state.dirty && !(await confirmDiscard())) return;
      loadText(PV.sampleGenBank(), SRC_SAMPLE);
    });
    $('#recordSelect').addEventListener('change', (e) => { selectRecord(+e.target.value); setDirty(true); });
    $('#mapTypeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) setSetting('mapType', b.dataset.v);
    });
    $('#zoomSel').addEventListener('change', (e) => {
      state.zoom = e.target.value === 'fit' ? 'fit' : +e.target.value;
      applyZoom();
    });

    // 表格
    const tb = $('#featBody');
    tb.addEventListener('input', onTableInput);
    tb.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-fid]');
      if (!tr) return;
      if (e.target.dataset.f === 'reset') {
        featById(tr.dataset.fid).ov = {};
        renderTable();
        renderPcr();
        scheduleRender();
        return;
      }
      if (e.target.matches('input,select,button')) { selectFeature(tr.dataset.fid, false); return; }
      selectFeature(state.selected === tr.dataset.fid ? null : tr.dataset.fid, false);
    });
    $('#featFilter').addEventListener('input', renderTable);
    $('#featTypeFilter').addEventListener('change', renderTable);
    $('#featStateFilter').addEventListener('change', renderTable);
    // 點欄位標題排序；同一欄連按：遞增 → 遞減 → 取消（回到檔案中的順序）
    $('#featHead').addEventListener('click', (e) => {
      const th = e.target.closest('th');
      const b = th && th.querySelector('[data-sort]'); // 點到標題格的留白也算
      if (!b) return;
      const key = b.dataset.sort;
      if (!tableSort || tableSort.key !== key) tableSort = { key, dir: 1 };
      else tableSort = tableSort.dir > 0 ? { key, dir: -1 } : null;
      renderTable();
      const sel = tb.querySelector('tr.sel');
      if (sel) sel.scrollIntoView({ block: 'nearest' });
    });

    // 拖放檔案
    let depth = 0;
    window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; document.body.classList.add('dragging'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0;
      document.body.classList.remove('dragging');
      const files = [...e.dataTransfer.files];
      const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file');
      // 必須在事件當下同步取得控制代碼
      const hp = items.length === files.length && items[0] && items[0].getAsFileSystemHandle
        ? items.map((i) => i.getAsFileSystemHandle().catch(() => null)) : null;
      if (!hp) { readFiles(files); return; }
      Promise.all(hp).then((hs) => readFiles(files.map((file, i) => ({ file, handle: hs[i] && hs[i].kind === 'file' ? hs[i] : null }))));
    });
    // 貼上文字
    window.addEventListener('paste', async (e) => {
      if (e.target.matches('input,textarea')) return;
      const txt = e.clipboardData.getData('text');
      if (!/^\s*(LOCUS|>)/.test(txt)) return;
      if (state.dirty && !(await confirmDiscard())) return;
      loadText(txt, SRC_PASTE);
    });
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveSession(e.shiftKey);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openFiles();
        return;
      }
      if (e.key === 'Escape') {
        if (modalResolve) { modalResolve(null); return; }
        if (state.selected) selectFeature(null);
      }
    });
  }

  // ---------------- 啟動 ----------------
  buildSettings();
  bindUI();
  bindPreview();
  refreshPanels();
  scheduleRender();
  // 程式本身不使用：供瀏覽器主控台除錯 / 測試
  PV.app = { state, loadText, actions, buildSession, applySession };
})();
