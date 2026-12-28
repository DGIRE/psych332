// Design your EEG task (labs/eeg-task/): checks a design and writes a draft protocol. Nothing is stored or sent.
// SPDX-License-Identifier: MIT
const $ = id => document.getElementById(id);
const SITES = 'Fp1 Fp2 F11 F7 F3 Fz F4 F8 F12 FT11 FC3 FCz FC4 FT12 T7 C3 Cz C4 T8 CP3 CPz CP4 M1 M2 P7 P3 Pz P4 P8 O1 Oz O2'.split(' ');
const EDGE = ['Fp1', 'Fp2', 'F11', 'F7', 'F8', 'F12', 'FT11', 'FT12', 'T7', 'T8', 'M1', 'M2'];
const RANGE = { Delta: '1–4 Hz', Theta: '4–8 Hz', Alpha: '8–13 Hz', Beta: '13–30 Hz', Gamma: '30–45 Hz' };
const MAX = 40;   // minutes of recording planned per session (labs/eeg-system/)
const EX = {
  'Imagined movement': { q: 'Does imagining a hand movement change the rhythm over the sensorimotor cortex?', c: 'imagine: imagine squeezing your right hand, over and over\nstill: imagine a still scene you know well', b: 'Alpha', d: 'lower', s: 'C3, CP3', r: 'imagined movement reduces the rhythm of the sensorimotor cortex, as real movement does (McFarland et al., 2000)', w: 'vividness rating from 1 to 9 after each block', k: 'fixation cross, posture, hands resting in the lap, eyes open' },
  'Watching actions': { q: 'Does watching someone else’s hands change the rhythm over our own sensorimotor cortex?', c: 'hands: watch videos of hands using objects\nshapes: watch moving patterns with similar motion', b: 'Alpha', d: 'lower', s: 'C3, C4', r: 'watching an action engages some of the same cortex as doing it (Fox et al., 2016)', w: 'count a rare event in each video', k: 'screen, brightness, amount of motion, posture, no sound' },
  'Attention inward or outward': { q: 'Does alpha rise when attention turns inward?', c: 'inside: replay a familiar walk in your mind, eyes on the cross\noutside: watch the same cross and count its rare changes', b: 'Alpha', d: 'higher', s: 'P3, Pz, P4', r: 'alpha is larger when attention is turned inward and the outside world is ignored (Cooper et al., 2003)', w: 'number of changes counted; vividness rating from 1 to 9', k: 'the same cross with the same changes, posture, eyes open' },
  'Breath focus': { q: 'Does attending to the breath differ from letting plans run through the mind?', c: 'breath: attend to your natural breathing\nplan: think through tomorrow’s schedule', b: 'Alpha', d: 'higher', s: 'P3, Pz, P4', r: 'mindfulness is most often linked to more alpha and theta (Lomas et al., 2015), although alpha also rises when the mind wanders (Compton et al., 2019)', w: 'focus rating from 1 to 9 after each block', k: 'fixation cross, posture, eyes open, natural breathing' },
  'Creative thinking': { q: 'Does thinking of new ideas raise alpha more than recalling facts?', c: 'uses: silently think of unusual uses for an object\nfacts: silently list its ordinary features', b: 'Alpha', d: 'higher', s: 'P3, Pz, P4', r: 'alpha increases are among the most consistent findings on creative ideas (Fink and Benedek, 2014)', w: 'write down the ideas after the block and count them', k: 'the same objects on the screen for the same time, posture, silence' },
  'Familiar music': { q: 'Does familiar music hold attention more than new music?', c: 'known: listen to music you know well\nunknown: listen to new music of the same style, speed and loudness', b: 'Alpha', d: 'lower', s: 'Fz, FCz', r: 'familiar music lowered alpha in an earlier study (Malekmohammadi et al., 2023), perhaps by holding attention more strongly', w: 'familiarity and liking ratings from 1 to 9', k: 'loudness, style, speed, loudspeaker, fixation cross, no tapping' },
  'Working memory': { q: 'Does holding more in mind raise theta at the frontal midline?', c: 'back2: press when a letter matches the one two before\nback0: press when one fixed letter appears', b: 'Theta', d: 'higher', s: 'Fz, FCz', r: 'frontal midline theta grows with memory load (Gevins et al., 1997)', w: 'accuracy, reaction time and an effort rating from 1 to 9', k: 'letters, timing, number of key presses, screen, posture' }
};
const read = () => {
  const cond = $('et-c').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return i < 0 ? { n: l, t: '' } : { n: l.slice(0, i).trim(), t: l.slice(i + 1).trim() }; });
  const typed = $('et-s').value.split(/[\s,;]+/).filter(Boolean), sites = [], bad = [];
  typed.forEach(x => { const s = SITES.find(y => y.toLowerCase() === x.toLowerCase()); if (s) { if (!sites.includes(s)) sites.push(s); } else bad.push(x); });
  const v = id => $(id).value.trim().replace(/[.\s]+$/, '');
  return { cond, sites, bad, q: $('et-q').value.trim(), a: $('et-a').value, b: $('et-b').value, band: $('et-band').value, dir: $('et-dir').value, m: +$('et-m').value || 0, runs: Math.max(1, Math.round(+$('et-n').value || 1)), r: v('et-r').replace(/^because\s+/i, ''), w: v('et-w'), k: v('et-k') };
};
function fillPairs(a, b) {
  const names = [...new Set(read().cond.map(c => c.n))];
  [['et-a', a ?? $('et-a').value, 0], ['et-b', b ?? $('et-b').value, 1]].forEach(([id, keep, i]) => {
    $(id).replaceChildren(...names.map(n => new Option(n, n))); $(id).value = names.includes(keep) ? keep : (names[i] ?? names[0] ?? '');
  });
}
function update() {
  const d = read(), names = d.cond.map(c => c.n), total = 6 + d.m * d.cond.length * d.runs, C = [];
  const add = (ok, good, fix) => C.push([ok ? 'ok' : 'fix', ok ? good : fix]), warn = t => C.push(['note', t]);
  add(d.cond.length >= 2 && d.cond.length <= 3, `${d.cond.length} conditions`, 'Use two or three conditions, so that three runs fit in one session.');
  add(d.runs >= 3, `${d.runs} runs per person: ${d.runs * 3} experiments for a group of three`, `${d.runs * 3} experiments for a group of three. Plan three runs per person, for nine.`);
  const badN = names.filter(n => !/^[a-z][a-z0-9]*$/.test(n) || /^rest\d*$/.test(n)), dup = new Set(names).size !== names.length;
  add(!badN.length && !dup && names.length, 'File names work', dup ? 'Give each condition its own name.' : `Use short lower-case names without spaces, and keep “rest” for the two rests${badN.length ? ': ' + badN.join(', ') : ''}.`);
  add(d.a && d.b && d.a !== d.b, 'Two different conditions to compare', 'Choose two different conditions to compare.');
  add(d.m >= 3, `${d.m} minutes for each condition in each run`, 'Record each condition for at least 3 minutes each time.');
  add(total <= MAX, `${total} minutes of recording, with both rests`, `${total} minutes of recording is too long for one session. Aim for ${MAX} or less.`);
  add(d.sites.length && !d.bad.length, `Contacts: ${d.sites.join(', ')}`, d.bad.length ? `Not on our cap: ${d.bad.join(', ')}. Use names such as Fz, C3 or Pz.` : 'Name the contacts you will test.');
  add(d.r.length > 15, 'A reason for the prediction', 'Give the reason for your prediction.');
  if (d.r.length > 15 && !/\b(19|20)\d\d\b/.test(d.r)) warn('Add a published source to your reason (author and year).');
  add(d.w, 'A check that people did the task', 'Say how you will check that people did the task.');
  add(d.k, 'What stays the same is written down', 'List what is the same in both conditions.');
  if (d.sites.length > 6) warn('With many contacts the prediction gets vague. Name the few that matter most.');
  if (d.sites.some(s => s === 'Cz' || s === 'CPz')) warn('Cz and CPz sit beside the reference electrode and were nearly flat in the demo recordings. FCz, C3, C4 or Pz are safer.');
  if (d.band === 'Beta' || d.band === 'Gamma') warn(`${d.band} is easily imitated by muscle. Explain how you will tell the two apart, for example by comparing edge and midline contacts.`);
  if (d.sites.some(s => EDGE.includes(s))) warn('Some of your contacts lie near the eyes, jaw or temples, where muscle and eye activity are strongest.');
  $('et-checks').replaceChildren(...C.map(([k, t]) => { const li = document.createElement('li'); li.textContent = `${{ ok: '✓', fix: '✗ To do:', note: '! Note:' }[k]} ${t}`; if (k === 'fix') li.style.fontWeight = '600'; return li; }));
  const back = [...names].reverse(), runs = who => Array.from({ length: d.runs }, (_, i) => ((i + who) % 2 ? back : names).map(n => `${n}_${i + 1}`)),
    line = who => ['rest', ...runs(who).map(r => r.join(' → ')), 'rest2'].join('  |  '), site = d.sites.join(', ') || '…', up = d.dir;
  $('et-out').textContent = [
    `QUESTION\n${d.q || '…'}`,
    `HYPOTHESIS\n${d.band} power (${RANGE[d.band]}) at ${site} will be ${up} during ${d.a || '…'} than during ${d.b || '…'}, because ${d.r || '…'}.`,
    `WHAT WOULD COUNT AGAINST IT\n${d.band} at these contacts is not ${up} during ${d.a || '…'}, or it changes no more than it does between the two rests. [Add what else would.]`,
    `CONDITIONS (${d.m} minutes each, in every run)\n${d.cond.map(c => `${c.n}: ${c.t || '…'}`).join('\n') || '…'}\nThe same in both: ${d.k || '…'}`,
    `CHECK THAT PEOPLE DID THE TASK\n${d.w || '…'}`,
    `EXPERIMENTS\nOne experiment is one run of all conditions. ${d.runs} runs × 3 people = ${d.runs * 3} experiments.`,
    `ORDER (the number is the run)\nFirst and third participant: ${line(0)}\nSecond participant: ${line(1)}\nEach rest lasts 3 minutes, eyes open on a cross. Recording time: ${total} minutes.`,
    `STATISTICS\nOne value per experiment: ${d.a || '…'} minus ${d.b || '…'} in the same run. Wilcoxon signed-rank test, n = ${d.runs * 3} experiments from 3 people. We will also say whether all three people show the effect. The conclusion is about these three people.`,
    `FILES (first participant; change G1_P1 to your codes)\n${['rest', ...runs(0).flat(), 'rest2'].map(n => `G1_P1_EEG_${n}`).join('\n')}`,
    `NOTEBOOK 2 SETTINGS\nCOMPARE: ${d.a}, ${d.b}\nBAND: ${d.band}\nSITES: ${site}`
  ].join('\n\n');
  $('et-plan').href = `../eeg-planning/${d.sites.length ? '?e=' + d.sites.join(',') : ''}#optimizer`; $('et-ok').textContent = '';
}
function load(k) {
  const e = EX[k] || { q: '', c: '', b: 'Alpha', d: 'lower', s: '', r: '', w: '', k: '' };
  Object.entries({ 'et-q': e.q, 'et-c': e.c, 'et-band': e.b, 'et-dir': e.d, 'et-s': e.s, 'et-r': e.r, 'et-w': e.w, 'et-k': e.k }).forEach(([id, v]) => { $(id).value = v; });
  const n = read().cond.map(c => c.n); fillPairs(n[0] ?? '', n[1] ?? ''); update();
}
$('et-ex').replaceChildren(...[...Object.keys(EX), 'Our own idea (blank)'].map(k => new Option(k, k)));
$('et-ex').addEventListener('change', e => load(e.target.value));
$('et-c').addEventListener('input', () => { fillPairs(); update(); });
['et-q', 'et-a', 'et-b', 'et-band', 'et-dir', 'et-s', 'et-m', 'et-n', 'et-r', 'et-w', 'et-k'].forEach(id => $(id).addEventListener('input', update));
$('et-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('et-out').textContent); $('et-ok').textContent = 'Copied.'; }
  catch { const r = document.createRange(); r.selectNodeContents($('et-out')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $('et-ok').textContent = 'Selected: press Ctrl+C or Cmd+C.'; }
});
load($('et-ex').value);
