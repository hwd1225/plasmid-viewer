// 內建範例質體（序列為隨機產生，僅供展示）
(function () {
  'use strict';
  const PV = window.PV || (window.PV = {});

  function makeSample() {
    const L = 5400;
    let seed = 20261103;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const seq = Array.from({ length: L }, () => 'ACGT'[Math.floor(rnd() * 4)]);

    // MCS 內放置的酶切位
    const sites = [
      [2992, 'GAATTC'], [3000, 'GGATCC'], [3008, 'CTCGAG'], [3016, 'GCGGCCGC'], [3028, 'CTGCAG'],
      [2240, 'CATATG'], [1990, 'AAGCTT'], [3380, 'TCTAGA'],
    ];
    const put = () => sites.forEach(([p, s]) => s.split('').forEach((c, i) => { seq[p - 1 + i] = c; }));
    // 移除其他位置的相同切位，讓範例中的切位都是單一切點
    for (let round = 0; round < 5; round++) {
      put();
      const str = seq.join('');
      let changed = false;
      for (const [p, s] of sites) {
        let i = str.indexOf(s);
        while (i >= 0) {
          if (i !== p - 1) { seq[i + 2] = seq[i + 2] === 'A' ? 'C' : 'A'; changed = true; }
          i = str.indexOf(s, i + 1);
        }
      }
      if (!changed) break;
    }
    put();

    const F = (type, loc, label, extra) => ({ type, locStr: loc, qualifiers: Object.assign({ label }, extra || {}) });
    const features = [
      F('promoter', '100..204', 'AmpR promoter'),
      F('CDS', '205..1065', 'AmpR', { gene: 'bla', product: 'beta-lactamase' }),
      F('rep_origin', 'complement(1236..1824)', 'ori'),
      F('primer_bind', '2040..2056', 'M13 fwd'),
      F('promoter', '2100..2130', 'lac promoter'),
      F('protein_bind', '2138..2154', 'lac operator'),
      F('promoter', '2200..2218', 'T7 promoter'),
      F('CDS', '2245..2262', '6xHis'),
      F('CDS', '2245..2964', 'EGFP', { product: 'enhanced GFP' }),
      F('misc_feature', '2500..2760', 'chromophore region'),
      F('misc_feature', '2990..3040', 'MCS'),
      F('terminator', '3060..3107', 'T7 terminator'),
      F('primer_bind', 'complement(3110..3126)', 'M13 rev'),
      F('CDS', 'complement(3420..4214)', 'KanR', { gene: 'aph(3\')-II' }),
      F('promoter', 'complement(4215..4320)', 'KanR promoter'),
      F('rep_origin', 'complement(4400..4855)', 'f1 ori'),
      F('misc_feature', 'join(5300..5400,1..60)', 'origin span'),
    ];
    return PV.GenBank.toGenBank(
      { name: 'pDemo-EGFP', topology: 'circular', definition: 'Demo plasmid (random sequence) for Plasmid Viewer.', sequence: seq.join('') },
      features,
    );
  }

  PV.sampleGenBank = makeSample;
})();
