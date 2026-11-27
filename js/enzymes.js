// 限制酶資料與切位搜尋
(function () {
  'use strict';
  const PV = window.PV || (window.PV = {});

  // [名稱, 辨識序列, 上股切點 (自辨識序列起點算), 下股切點 (選填，非迴文型 IIS 用)]
  const ENZYMES = [
    ['AatII', 'GACGTC', 5], ['AccI', 'GTMKAC', 2], ['AflII', 'CTTAAG', 1], ['AgeI', 'ACCGGT', 1],
    ['ApaI', 'GGGCCC', 5], ['ApaLI', 'GTGCAC', 1], ['AscI', 'GGCGCGCC', 2], ['AvrII', 'CCTAGG', 1],
    ['BamHI', 'GGATCC', 1], ['BbsI', 'GAAGAC', 8, 12], ['BclI', 'TGATCA', 1], ['BglII', 'AGATCT', 1],
    ['BsaI', 'GGTCTC', 7, 11], ['BsiWI', 'CGTACG', 1], ['BsmBI', 'CGTCTC', 7, 11], ['BspEI', 'TCCGGA', 1],
    ['BsrGI', 'TGTACA', 1], ['BstBI', 'TTCGAA', 2], ['ClaI', 'ATCGAT', 2], ['DraI', 'TTTAAA', 3],
    ['EagI', 'CGGCCG', 1], ['EcoRI', 'GAATTC', 1], ['EcoRV', 'GATATC', 3], ['FseI', 'GGCCGGCC', 6],
    ['HindIII', 'AAGCTT', 1], ['HpaI', 'GTTAAC', 3], ['KasI', 'GGCGCC', 1], ['KpnI', 'GGTACC', 5],
    ['MfeI', 'CAATTG', 1], ['MluI', 'ACGCGT', 1], ['NarI', 'GGCGCC', 2], ['NcoI', 'CCATGG', 1],
    ['NdeI', 'CATATG', 2], ['NheI', 'GCTAGC', 1], ['NotI', 'GCGGCCGC', 2], ['NruI', 'TCGCGA', 3],
    ['NsiI', 'ATGCAT', 5], ['PacI', 'TTAATTAA', 5], ['PciI', 'ACATGT', 1], ['PmeI', 'GTTTAAAC', 4],
    ['PstI', 'CTGCAG', 5], ['PvuI', 'CGATCG', 4], ['PvuII', 'CAGCTG', 3], ['SacI', 'GAGCTC', 5],
    ['SacII', 'CCGCGG', 4], ['SalI', 'GTCGAC', 1], ['SapI', 'GCTCTTC', 8, 11], ['SbfI', 'CCTGCAGG', 6],
    ['ScaI', 'AGTACT', 3], ['SfiI', 'GGCCNNNNNGGCC', 8], ['SmaI', 'CCCGGG', 3], ['SnaBI', 'TACGTA', 3],
    ['SpeI', 'ACTAGT', 1], ['SphI', 'GCATGC', 5], ['SrfI', 'GCCCGGGC', 4], ['StuI', 'AGGCCT', 3],
    ['SwaI', 'ATTTAAAT', 4], ['XbaI', 'TCTAGA', 1], ['XhoI', 'CTCGAG', 1], ['XmaI', 'CCCGGG', 1],
    ['XmnI', 'GAANNNNTTC', 5], ['ZraI', 'GACGTC', 3],
  ];

  const DEFAULT_ENZYMES = ['BamHI', 'EcoRI', 'HindIII', 'KpnI', 'NcoI', 'NdeI', 'NheI', 'NotI', 'PstI',
    'SacI', 'SalI', 'SpeI', 'XbaI', 'XhoI', 'BglII', 'EcoRV', 'AgeI', 'MluI'];

  const IUPAC = {
    A: 'A', C: 'C', G: 'G', T: 'T', U: 'T', R: '[AG]', Y: '[CT]', S: '[GC]', W: '[AT]', K: '[GT]',
    M: '[AC]', B: '[CGT]', D: '[AGT]', H: '[ACT]', V: '[ACG]', N: '[ACGT]',
  };
  const COMP = {
    A: 'T', C: 'G', G: 'C', T: 'A', R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K',
    B: 'V', V: 'B', D: 'H', H: 'D', N: 'N',
  };
  const revcomp = (s) => s.split('').reverse().map((c) => COMP[c] || 'N').join('');
  const toRegex = (site) => new RegExp('(?=' + site.split('').map((c) => IUPAC[c] || c).join('') + ')', 'g');

  function scan(re, text, limit, fn) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index >= limit) break;
      fn(m.index);
      re.lastIndex = m.index + 1;
    }
  }

  // 回傳 {名稱: [切點位置 (切在此鹼基之後, 1-based)]}
  function findSites(seq, circular) {
    seq = (seq || '').toUpperCase();
    const L = seq.length;
    const result = {};
    if (!L) return result;
    for (const [name, site, cutTop, cutBot] of ENZYMES) {
      const len = site.length;
      const text = circular ? seq + seq.slice(0, len - 1) : seq;
      const pos = new Set();
      const norm = (p) => ((p % L) + L) % L || L;
      scan(toRegex(site), text, L, (i) => pos.add(norm(i + cutTop)));
      const rc = revcomp(site);
      if (rc !== site) {
        const bottom = cutBot !== undefined ? cutBot : len - cutTop;
        scan(toRegex(rc), text, L, (i) => pos.add(norm(i + len - bottom)));
      }
      result[name] = [...pos].sort((a, b) => a - b);
    }
    return result;
  }

  PV.ENZYMES = ENZYMES;
  PV.DEFAULT_ENZYMES = DEFAULT_ENZYMES;
  PV.findSites = findSites;
  PV.revcomp = revcomp;
})();
