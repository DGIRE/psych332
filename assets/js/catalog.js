// Friendly names, categories and search words for map pickers.
// The data files keep their original column names; this file only decides how they are shown.
// SPDX-License-Identifier: MIT

// PET maps: protein, system, gene(s) and tracer study
const PET = {
  '5HT1a_way_hc36_savli': ['5-HT1A receptor', 'Serotonin', 'HTR1A', 'WAY-100635 · Savli et al., 2012'],
  '5HT1b_p943_hc65_gallezot': ['5-HT1B receptor', 'Serotonin', 'HTR1B', 'P943 · Gallezot et al., 2010'],
  '5HT2a_cimbi_hc29_beliveau': ['5-HT2A receptor', 'Serotonin', 'HTR2A', 'Cimbi-36 · Beliveau et al., 2017'],
  '5HT4_sb20_hc59_beliveau': ['5-HT4 receptor', 'Serotonin', 'HTR4', 'SB207145 · Beliveau et al., 2017'],
  '5HT6_gsk_hc30_radhakrishnan': ['5-HT6 receptor', 'Serotonin', 'HTR6', 'GSK215083 · Radhakrishnan et al., 2018'],
  '5HTT_dasb_hc100_beliveau': ['Serotonin transporter (SERT, 5-HTT)', 'Serotonin', 'SLC6A4', 'DASB · Beliveau et al., 2017'],
  'A4B2_flubatine_hc30_hillmer': ['α4β2 nicotinic receptor', 'Acetylcholine', 'CHRNA4 CHRNB2', 'flubatine · Hillmer et al., 2016'],
  'M1_lsn_hc24_naganawa': ['M1 muscarinic receptor', 'Acetylcholine', 'CHRM1', 'LSN3172176 · Naganawa et al., 2021'],
  'VAChT_feobv_hc18_aghourian_sum': ['Vesicular acetylcholine transporter (VAChT)', 'Acetylcholine', 'SLC18A3', 'FEOBV · Aghourian et al., 2017'],
  'CB1_omar_hc77_normandin': ['CB1 cannabinoid receptor', 'Cannabinoid', 'CNR1', 'OMAR · Normandin et al., 2015'],
  'D1_SCH23390_hc13_kaller': ['D1 dopamine receptor', 'Dopamine', 'DRD1', 'SCH23390 · Kaller et al., 2017'],
  'D2_flb457_hc55_sandiego': ['D2 dopamine receptor', 'Dopamine', 'DRD2', 'FLB457 · Sandiego et al., 2015'],
  'DAT_fpcit_hc174_dukart_spect': ['Dopamine transporter (DAT)', 'Dopamine', 'SLC6A3', 'FP-CIT SPECT · Dukart et al., 2018'],
  'GABAa-bz_flumazenil_hc16_norgaard': ['GABA-A receptor (benzodiazepine site)', 'GABA', 'GABRA1 GABRB2 GABRG2', 'flumazenil · Nørgaard et al., 2021'],
  'mGluR5_abp_hc73_smart': ['mGluR5 metabotropic glutamate receptor', 'Glutamate', 'GRM5', 'ABP688 · Smart et al., 2019'],
  'NMDA_ge179_hc29_galovic': ['NMDA receptor', 'Glutamate', 'GRIN1 GRIN2A GRIN2B', 'GE-179 · Galovic et al., 2021'],
  'H3_cban_hc8_gallezot': ['H3 histamine receptor', 'Histamine', 'HRH3', 'GSK189254 · Gallezot et al., 2017'],
  'MU_carfentanil_hc204_kantonen': ['μ-opioid receptor (MOR)', 'Opioid', 'OPRM1', 'carfentanil · Kantonen et al., 2020'],
};
const PET_WORDS = { Serotonin: '5-ht 5ht serotonin', Dopamine: 'dopamine da', Acetylcholine: 'acetylcholine cholinergic ach nicotinic muscarinic',
  GABA: 'gaba benzodiazepine', Glutamate: 'glutamate', Histamine: 'histamine', Norepinephrine: 'norepinephrine noradrenaline ne', Opioid: 'opioid opiate', Cannabinoid: 'cannabinoid cannabis thc' };

// Gene families from the official symbol, so students can browse by kind of gene
const FAMILIES = [
  [/^DRD/, 'Dopamine receptors'], [/^HTR/, 'Serotonin receptors'], [/^ADR[AB]/, 'Adrenergic receptors'], [/^GABR/, 'GABA receptors'],
  [/^GRI[ANKD]/, 'Glutamate receptors (ionotropic)'], [/^GRM/, 'Glutamate receptors (metabotropic)'], [/^CHRN/, 'Acetylcholine receptors (nicotinic)'],
  [/^CHRM/, 'Acetylcholine receptors (muscarinic)'], [/^OPR|^PENK|^PDYN|^POMC/, 'Opioid system'], [/^CNR|^FAAH|^MGLL/, 'Cannabinoid system'],
  [/^HRH/, 'Histamine receptors'], [/^KCN/, 'Potassium channels'], [/^SCN/, 'Sodium channels'], [/^CACN/, 'Calcium channels'], [/^HCN/, 'HCN channels'],
  [/^SLC/, 'Transporters (SLC)'], [/^P2R|^ADORA/, 'Purinergic and adenosine receptors'], [/^NPY|^SST|^VIP|^CCK|^TAC|^OXT|^AVP|^CRH|^NTS|^GAL|^HCRT/, 'Neuropeptides'],
];
export function geneFamily(sym, group) {
  for (const [re, name] of FAMILIES) if (re.test(sym)) return name;
  return group && !/^Original course set/.test(group) ? group : 'Other genes';
}
const title = s => s.toLowerCase().replace(/(^|[\s-(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const words = s => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());

/** Picker items for a dataset: [{ value, label, category, search }] */
export function itemsFor(ds, index) {
  const names = Object.keys(ds.maps);
  const groups = ds.map_groups || {};
  const info = ds.map_info || {};
  switch (ds.id) {
    case 'receptors':
      return names.map(n => { const [p, sys, gene, src] = PET[n] || [n, 'Other', '', '']; return { value: n, label: `${p} — ${gene.split(' ')[0]} (${src})`, short: p, category: sys, gene: gene.split(' ')[0], search: `${p} ${sys} ${gene} ${src} ${n} ${PET_WORDS[sys] || ''}` }; });
    case 'drugs':
      return names.map(n => { const cls = (groups[n] || 'Other').split(';')[0]; const t = (info[n] && info[n].targets) || ''; return { value: n, label: title(n), category: cls, search: `${n} ${cls} ${t}`, note: t ? 'targets ' + t : '' }; });
    case 'antipsychotics':
      return names.map(n => ({ value: n, label: title(n), category: '', search: n }));
    case 'genes':
      return names.map(n => { const fam = geneFamily(n, groups[n]); return { value: n, label: n, category: fam, search: `${n} ${fam} ${groups[n] || ''}` }; });
    case 'functions':
      return names.map(n => ({ value: n, label: words(n), category: '', search: `${n} ${words(n)}` }));
    case 'wiring': case 'connectivity':
      return names.map(n => {
        // Connectivity also offers each seed map with the average of all seed maps removed.
        const base = seedName(n), resid = base !== n;
        return { value: n, label: n, category: resid ? 'Average seed map removed' : (index.groups[base] ? title(index.groups[base]) : 'Other'),
                 search: `${n} ${index.groups[base] || ''} ${index.abbr[base] || ''}${resid ? ' residual minus mean average removed' : ''}` };
      });
    case 'rhythms':
      return names.map(n => ({ value: n, label: words(n), category: n.includes('(z') ? 'z-scored across regions' : n.includes('log-ratio') ? 'Centered log-ratio' : 'Normalized log power', search: `${n} ${n.includes('log-ratio') ? 'clr compositional' : ''}` }));
    default:
      return names.map(n => ({ value: n, label: (ds.map_labels && ds.map_labels[n]) || n, category: '', search: n }));
  }
}
/** The seed region a connectivity or wiring map belongs to (its name without any suffix). */
export function seedName(n) { return String(n).replace(/ \(average removed\)$/, ''); }
export function petGene(n) { return PET[n] ? PET[n][2].split(' ')[0] : null; }

// Gene -> the PET maps whose tracer binds the protein that gene makes
const PET_BY_GENE = {};
for (const [key, row] of Object.entries(PET)) for (const g of row[2].split(' ')) (PET_BY_GENE[g] = PET_BY_GENE[g] || []).push(key);
/** PET map keys for a gene symbol, or an empty array when no tracer map covers it. */
export function petForGene(sym) { return (PET_BY_GENE[String(sym).trim().toUpperCase()] || []).slice(); }
/** [protein, system, genes, tracer and study] for a PET map key. */
export function petInfo(key) { const r = PET[key]; return r ? { protein: r[0], system: r[1], genes: r[2].split(' '), source: r[3] } : null; }

/**
 * A category drop-down, an item drop-down and a filter box.
 * Typing any part of a name, protein, gene, drug class or target narrows both lists.
 */
export function makePicker(el, { id, label = 'Map', onChange }) {
  el.classList.add('picker');
  el.innerHTML = `
    <div class="cat-box"><label for="${id}-cat">Category</label><select id="${id}-cat"></select></div>
    <div style="max-width:100%"><label for="${id}-item">${label}</label><span style="display:flex;gap:4px;max-width:100%">
      <button type="button" class="secondary step" data-d="-1" aria-label="Previous ${label.toLowerCase()}">‹</button>
      <select id="${id}-item" style="max-width:min(420px, calc(100vw - 150px))"></select>
      <button type="button" class="secondary step" data-d="1" aria-label="Next ${label.toLowerCase()}">›</button></span></div>
    <div><label for="${id}-find">Find (any part of a name)</label><input id="${id}-find" type="search" autocomplete="off" placeholder="e.g. dopamine, D2, halo…" style="width:200px"></div>`;
  const cat = el.querySelector(`#${id}-cat`), item = el.querySelector(`#${id}-item`), find = el.querySelector(`#${id}-find`);
  let items = [], value = null;
  function visible() {
    const q = find.value.trim().toLowerCase();
    const c = cat.value;
    return items.filter(i => (!c || i.category === c) && (!q || (i.label + ' ' + i.search).toLowerCase().includes(q)));
  }
  function fill(keep) {
    const shown = visible();
    item.innerHTML = shown.length ? shown.map(i => `<option value="${esc(i.value)}">${esc(i.label)}${i.note ? ' · ' + esc(i.note) : ''}</option>`).join('')
      : '<option value="" disabled>No match</option>';
    if (keep && shown.some(i => i.value === value)) item.value = value;
    return shown;
  }
  function choose(v, notify = true) { value = v; item.value = v; if (notify && onChange) onChange(v); }
  cat.addEventListener('change', () => { const s = fill(true); if (s.length && !s.some(i => i.value === value)) choose(s[0].value); });
  item.addEventListener('change', () => item.value && choose(item.value));
  find.addEventListener('input', () => { const s = fill(true); if (s.length === 1 || (s.length && !s.some(i => i.value === value))) choose(s[0].value); });
  find.addEventListener('keydown', e => { if (e.key === 'Enter') { const s = fill(true); if (s.length) choose(s[0].value); } });
  el.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => {
    const opts = [...item.options].filter(o => o.value);
    const i = opts.findIndex(o => o.value === item.value);
    const j = Math.min(opts.length - 1, Math.max(0, i + +b.dataset.d));
    if (opts[j]) choose(opts[j].value);
  }));
  return {
    setItems(list, selected) {
      items = list.slice().sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
      // Page-specific example in the Find box, taken from this list (2026-12 review, D4)
      if (items.length > 1) find.placeholder = `e.g. ${items[0].label.split(/[ (]/)[0]}, ${items[Math.floor(items.length / 2)].label.split(/[ (]/)[0]}…`;
      const cats = [...new Set(items.map(i => i.category).filter(Boolean))].sort();
      cat.innerHTML = `<option value="">All (${items.length})</option>` + cats.map(c => `<option value="${esc(c)}">${esc(c)} (${items.filter(i => i.category === c).length})</option>`).join('');
      el.querySelector('.cat-box').hidden = cats.length < 2;
      find.value = ''; cat.value = '';
      fill(false);
      if (selected != null) { value = selected; if (!items.some(i => i.value === selected)) item.insertAdjacentHTML('afterbegin', `<option value="${esc(selected)}">${esc(selected)}</option>`); item.value = selected; }
      else if (items[0]) value = item.value;
    },
    set(v) { if (!items.some(i => i.value === v)) { item.insertAdjacentHTML('afterbegin', `<option value="${esc(v)}">${esc(v)}</option>`); } value = v; item.value = v; },
    get value() { return value; },
    /** The items the list is showing now: the chosen category, narrowed by the find box. */
    shown() { return visible(); },
    /** The category the list is limited to, or '' for all. */
    get category() { return cat.value; },
    item(v) { return items.find(i => i.value === (v ?? value)); },
  };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
