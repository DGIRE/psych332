// Synthetic scalp-EEG spectra: brain rhythms against eye, muscle and mains artifacts.
// Used by the signal-processing tutorial and Lessons 6 and 9. All values are invented
// to illustrate the concepts; the real recordings are on the EEG demo page.
/* global Plotly */

export const BANDS = [
  { name: 'Delta', lo: 1, hi: 4, color: '#3050c0' },
  { name: 'Theta', lo: 4, hi: 8, color: '#10a0c0' },
  { name: 'Alpha', lo: 8, hi: 13, color: '#10b860' },
  { name: 'Beta', lo: 13, hi: 30, color: '#b8b800' },
  { name: 'Gamma', lo: 30, hi: 45, color: '#c86010' },
];
const ABOVE = { lo: 45, hi: 70 };

// Where each source is strong. alpha/theta: size of the rhythm at that site;
// eye, muscle: how much of each artifact reaches the site (0–1).
export const SITES = {
  midline: { label: 'Midline (Cz, Pz)', alpha: 6, theta: 0.9, eye: 0.25, muscle: 0.15 },
  back: { label: 'Back of the head (O1, O2)', alpha: 9, theta: 0.5, eye: 0.1, muscle: 0.7 },
  temple: { label: 'Edge, over the temple (FT11, T8)', alpha: 2.5, theta: 0.5, eye: 0.4, muscle: 1.0 },
  eyes: { label: 'Low front, near the eyes (F11, F12)', alpha: 2, theta: 0.6, eye: 1.0, muscle: 0.6 },
};

const F = Array.from({ length: 277 }, (_, i) => 1 + i * 0.25); // 1–70 Hz
const gauss = (f, mu, sd) => Math.exp(-((f - mu) ** 2) / (2 * sd * sd));

// Power spectral density (µV²/Hz) at one site, in one condition.
export function spectrum(site, cond, opt) {
  const s = SITES[site];
  return F.map((f) => {
    const background = 30 / f ** 1.3;
    const alphaAmp = s.alpha * (1 - 0.7 * cond.load);
    const alphaF = 10.5 - 1.2 * cond.load;
    const alpha = alphaAmp * gauss(f, alphaF, 1.1);
    const theta = s.theta * (1 + (site === 'midline' ? 0.6 : 0.1) * cond.load) * gauss(f, 6, 1.0);
    const eye = 220 * s.eye * cond.eye * Math.exp(-f / 1.2);
    const muscle = 3 * s.muscle * cond.muscle / (1 + (25 / f) ** 4);
    const mains = opt.mains ? 4 * gauss(f, 60, 0.25) : 0;
    return background + alpha + theta + eye + muscle + mains;
  });
}

const bandPower = (S, lo, hi) => { let s = 0; F.forEach((f, i) => { if (f >= lo && f < hi) s += S[i] * 0.25; }); return s; };
const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));

const REST = { load: 0, eye: 0.1, muscle: 0.1 };

export function mountArtifactSim(root, opts = {}) {
  const id = (s) => `${opts.prefix || 'eas'}-${s}`;
  const showSites = opts.sites !== false;
  root.innerHTML = `
  <div class="controls" style="display:flex;flex-wrap:wrap;gap:10px 22px;align-items:flex-end">
    ${showSites ? `<label>Recording site <select id="${id('site')}">${Object.entries(SITES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>` : ''}
    <label>Mental load (brain) <input type="range" id="${id('load')}" min="0" max="1" step="0.05" value="${opts.load ?? 0.6}"> <span id="${id('loadL')}"></span></label>
    <label>Jaw and forehead tension (muscle) <input type="range" id="${id('muscle')}" min="0" max="1" step="0.05" value="${opts.muscle ?? 0.6}"> <span id="${id('muscleL')}"></span></label>
    <label>Eye movements and blinks <input type="range" id="${id('eye')}" min="0" max="1" step="0.05" value="${opts.eye ?? 0.5}"> <span id="${id('eyeL')}"></span></label>
    <label><input type="checkbox" id="${id('mains')}"> Mains (60 Hz)</label>
  </div>
  <div id="${id('spec')}" style="min-height:330px"></div>
  <div id="${id('ratio')}" style="min-height:260px"></div>
  <div style="overflow-x:auto"><table id="${id('tbl')}" style="width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:0.9rem"></table></div>
  <div id="${id('ro')}" style="margin-top:10px;font-size:0.92rem;line-height:1.6"></div>`;
  const $ = (s) => root.querySelector('#' + id(s));
  const BG = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { color: '#dbe7f3' } };
  const GRID = 'rgba(255,255,255,0.12)';
  const CFG = { displaylogo: false, responsive: true };
  // the frequency axis is logarithmic: Plotly takes shape positions in Hz but annotation positions in log10 units
  const L = Math.log10;
  const bandShapes = (yref) => [...BANDS.map((b) => ({ type: 'rect', xref: 'x', yref, x0: b.lo, x1: b.hi, y0: 0, y1: 1, fillcolor: b.color, opacity: 0.14, line: { width: 0 }, layer: 'below' })),
    { type: 'rect', xref: 'x', yref, x0: ABOVE.lo, x1: ABOVE.hi, y0: 0, y1: 1, fillcolor: '#888', opacity: 0.08, line: { width: 0 }, layer: 'below' }];
  const bandLabels = [...BANDS.map((b) => ({ x: (L(b.lo) + L(b.hi)) / 2, yref: 'paper', y: 1.0, yanchor: 'bottom', showarrow: false, text: `<b>${b.name}</b><br>${b.lo}–${b.hi} Hz`, font: { size: 11, color: b.color } })),
    { x: (L(ABOVE.lo) + L(ABOVE.hi)) / 2, yref: 'paper', y: 1.0, yanchor: 'bottom', showarrow: false, text: '<b>45+ Hz</b><br>muscle', font: { size: 11, color: '#a9bfd6' } }];
  const XAX = { title: 'frequency (Hz, log scale)', type: 'log', range: [0, L(70)], tickvals: [1, 2, 4, 8, 13, 20, 30, 45, 60], gridcolor: 'rgba(255,255,255,0.12)' };

  function draw() {
    const site = showSites ? $('site').value : (opts.site || 'midline');
    const cond = { load: +$('load').value, muscle: +$('muscle').value, eye: +$('eye').value };
    const o = { mains: $('mains').checked };
    $('loadL').textContent = cond.load.toFixed(2); $('muscleL').textContent = cond.muscle.toFixed(2); $('eyeL').textContent = cond.eye.toFixed(2);
    const rest = spectrum(site, REST, o), task = spectrum(site, cond, o);
    const lay = { ...BG, height: 330, margin: { l: 70, r: 12, t: 46, b: 45 }, shapes: bandShapes('paper'), annotations: bandLabels, legend: { x: 0.98, xanchor: 'right', y: 0.95 },
      xaxis: XAX, yaxis: { title: 'power (µV²/Hz, log)', type: 'log', gridcolor: GRID, exponentformat: 'power' } };
    Plotly.react($('spec'), [
      { x: F, y: rest, name: 'rest', type: 'scatter', mode: 'lines', line: { color: '#9fb8ce', width: 2 } },
      { x: F, y: task, name: 'task', type: 'scatter', mode: 'lines', line: { color: '#f2c14e', width: 2 } }], lay, CFG);
    const ratio = task.map((v, i) => v / rest[i]);
    Plotly.react($('ratio'), [{ x: F, y: ratio, type: 'scatter', mode: 'lines', line: { color: '#f2c14e', width: 2 }, name: 'task ÷ rest', hovertemplate: '%{x} Hz: ×%{y:.2f}<extra></extra>' }],
      { ...BG, height: 260, margin: { l: 70, r: 12, t: 46, b: 45 }, showlegend: false, shapes: [...bandShapes('paper'), { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 1, y1: 1, line: { color: '#dbe7f3', dash: 'dash', width: 1 } }], annotations: bandLabels,
        xaxis: XAX, yaxis: { title: 'task ÷ rest (log)', type: 'log', gridcolor: GRID } }, CFG);
    // band changes at every site: the topography is evidence too
    const ch = {};
    for (const s of Object.keys(SITES)) {
      const r = spectrum(s, REST, o), t = spectrum(s, cond, o);
      ch[s] = BANDS.map((b) => 100 * (bandPower(t, b.lo, b.hi) / bandPower(r, b.lo, b.hi) - 1));
    }
    const th = 'style="text-align:right;padding:5px 8px;border-bottom:1px solid rgba(255,255,255,.2)"';
    $('tbl').innerHTML = `<caption style="text-align:left;padding:4px 0;color:#a9bfd6">Change from rest (%), every band at every site (synthetic)</caption><tr><th style="text-align:left;padding:5px 8px;border-bottom:1px solid rgba(255,255,255,.2)">Site</th>${BANDS.map((b) => `<th ${th}><span style="color:${b.color}">${b.name}</span></th>`).join('')}</tr>` +
      Object.entries(SITES).map(([k, v]) => `<tr style="${k === site ? 'background:rgba(242,193,78,.12)' : ''}"><td style="padding:5px 8px">${v.label}</td>${ch[k].map((x) => `<td style="text-align:right;padding:5px 8px">${sgn(x)}</td>`).join('')}</tr>`).join('');
    // evidence readout
    const rT = spectrum('temple', REST, o), tT = spectrum('temple', cond, o);
    const at = (hz) => { const k = F.indexOf(hz); return tT[k] / rT[k]; };
    const notes = [];
    if (cond.muscle > 0.2) notes.push(`<b>Muscle:</b> over the temple the task ÷ rest ratio grows with frequency (×${at(20).toFixed(1)} at 20 Hz, ×${at(40).toFixed(1)} at 40 Hz). No brain rhythm does that; the gamma change is ${sgn(ch.temple[4])}% over the temple but ${sgn(ch.midline[4])}% at the midline.`);
    if (cond.eye > 0.2) notes.push(`<b>Eyes:</b> the delta change is ${sgn(ch.eyes[0])}% near the eyes but ${sgn(ch.midline[0])}% at the midline, and it sits below 4 Hz, where blinks and eye movements put their power.`);
    if (cond.load > 0.2) notes.push(`<b>Brain:</b> alpha falls by ${sgn(-ch.back[2]).replace('+', '')}% at the back of the head and ${sgn(-ch.midline[2]).replace('+', '')}% at the midline: a dip confined to 8–13 Hz, with the peak moving down by ${(1.2 * cond.load).toFixed(1)} Hz.`);
    if (o.mains) notes.push('<b>Mains:</b> one narrow line at 60 Hz, the same size at rest and in the task and at every site: the ratio stays at 1.');
    if (!notes.length) notes.push('Raise one of the sliders to see its signature.');
    $('ro').innerHTML = notes.map((n) => `<p style="margin:4px 0">${n}</p>`).join('');
  }
  if (showSites && opts.site) $('site').value = opts.site;
  root.querySelectorAll('input,select').forEach((e) => e.addEventListener('input', draw));
  draw();
}
