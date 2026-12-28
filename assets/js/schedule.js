// This Week and Calendar, both read from assets/data/schedule.json.
// Add ?date=2027-01-20 to any of these pages to preview another day.
// SPDX-License-Identifier: MIT
import { ROOT } from './site.js';

const DAY = 86400000;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const d = s => new Date(s.length === 10 ? s + 'T12:00:00' : s);
const fmtDate = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }) => d(s).toLocaleDateString('en-US', o);

export async function loadSchedule() { return (await fetch(ROOT + 'assets/data/schedule.json')).json(); }
export function today() {
  const q = new URLSearchParams(location.search).get('date');
  return q ? d(q) : new Date();
}
export function weekOf(s, date) {
  const start = d(s.quarter_start);
  return Math.floor((date - start) / (7 * DAY)) + 1;
}
function quizFor(s, title) {
  const m = /Quiz (\d)|Practice quiz|warm-up/i.exec(title);
  if (!m) return null;
  const id = m[1] || (/practice/i.test(title) ? 'practice' : 'warm-up');
  return s.quizzes.find(q => q.id === id);
}
function dueItem(s, a) {
  const q = quizFor(s, a.title);
  const lab = /Lab (\d) checkpoint/.exec(a.title);
  const extra = q ? ` · <a href="${ROOT}quizzes/${q.id}/">workspace</a>`
    : lab ? ` · <a href="${ROOT}labs/lab-${lab[1]}/">lab page</a>`
    : /Module 1 (report|proposal)/.test(a.title) ? ` · <a href="${ROOT}reports/module-1/">report hub</a>`
    : /protocol/i.test(a.title) ? ` · <a href="${ROOT}labs/eeg-task/">design your task</a> · <a href="${ROOT}labs/eeg-planning/">plan your contacts</a> · <a href="${ROOT}data/brain-3d/?t=eeg">contacts in 3D</a>`
    : /Module 2/.test(a.title) ? ` · <a href="${ROOT}reports/module-2/">report hub</a>` : '';
  return `<li><strong>${fmtDate(a.date)}</strong> — <a href="${esc(a.href)}">${esc(a.title)}</a>${extra}</li>`;
}
function session(kind, x) {
  const lab = /Lab (\d)/.exec(x.sub || '');
  const labLink = lab ? ` · <a href="${ROOT}labs/lab-${lab[1]}/">Lab ${lab[1]} page</a>` : '';
  const q = /Quiz (\d)|Practice quiz|warm-up/.exec(x.sub || '');
  const qid = q ? (q[1] || (/Practice/.test(q[0]) ? 'practice' : 'warm-up')) : null;
  const qLink = qid ? ` · <a href="${ROOT}quizzes/${qid}/">quiz workspace</a>` : '';
  const lessonLink = x.lesson ? ` · <a href="${ROOT}${esc(x.lesson)}">interactive lesson</a>` : '';
  const toolLink = x.tool ? ` · <a href="${ROOT}${esc(x.tool)}">${esc(x.toolLabel || 'website page')}</a>` : '';
  return `<div class="session"><div class="when">${kind}<br>${fmtDate(x.date)}</div>
    <div><a href="${esc(x.page)}">${esc(x.title)}</a><br><span class="muted small">${esc(x.sub || '')}</span>${labLink}${lessonLink}${toolLink}${qLink}</div></div>`;
}

export function renderWeek(s, w, current = false) {
  const tue = s.tuesdays.find(x => x.week === w), thu = s.thursdays.find(x => x.week === w);
  if (!tue && !thu) return '';
  const start = new Date(d(s.quarter_start).getTime() + (w - 1) * 7 * DAY);
  const end = new Date(start.getTime() + 7 * DAY);
  const due = s.assignments.filter(a => { const t = d(a.date); return t >= start && t < end; });
  const hol = s.holidays.filter(h => { const t = d(h.date); return t >= start && t < end; });
  const mod = (tue || thu).module;
  return `<section class="week${current ? ' current' : ''}" id="week-${w}" aria-label="Week ${w}">
    <h3>Week ${w} ${w === 6 ? '<span class="badge m2">Modules 1 and 2</span>' : `<span class="badge m${mod}">Module ${mod}</span>`}${current ? ' <span class="badge new">This week</span>' : ''}</h3>
    ${tue ? session('Tuesday (Zoom)', tue) : ''}${thu ? session('Thursday (in person)', thu) : ''}
    ${hol.map(h => `<p class="small muted">${fmtDate(h.date)}: ${esc(h.title)}</p>`).join('')}
    ${due.length ? `<p class="small" style="margin:8px 0 0"><strong>Due this week</strong> (11:59 PM unless stated)</p><ul class="due-list small">${due.map(a => dueItem(s, a)).join('')}</ul>` : ''}
  </section>`;
}

export function countdown(s, now) {
  return `<div class="countdown">${s.reports.map(r => {
    const days = Math.ceil((d(r.due) - now) / DAY);
    return `<div class="item"><div class="days">${days > 0 ? days : '✓'}</div><div class="small">${days > 0 ? 'days until the ' : ''}${esc(r.label)}${days > 0 ? '' : ' deadline has passed'}<br><span class="muted">due ${fmtDate(r.due.slice(0, 10))}, 11:59 PM</span></div></div>`;
  }).join('')}</div>`;
}

export async function mountThisWeek(el) {
  const s = await loadSchedule();
  const now = today();
  let w = weekOf(s, now);
  let note = '';
  if (w < 1) { note = `<p class="callout info">The quarter starts on ${fmtDate(s.quarter_start, { weekday: 'long', month: 'long', day: 'numeric' })}. Here is Week 1.</p>`; w = 1; }
  if (w > 10) { note = w === 11 ? '<p class="callout info">Finals week: no class meetings. Module 2 reports are due Monday, March 15.</p>' : '<p class="callout info">The quarter has ended. The full calendar is still available.</p>'; w = Math.min(w, 11); }
  const weekHTML = w <= 10 ? renderWeek(s, w, true) + renderWeek(s, w + 1) : '';
  el.innerHTML = `${note}${countdown(s, now)}
    <h2>${w <= 10 ? `Week ${w} of 10` : 'After the last class'}</h2>${weekHTML}
    <p class="small muted">Dates come from Canvas (${esc(s.source)}). If Canvas and this page ever disagree, Canvas is right. <a href="${ROOT}info/calendar/">Full calendar</a>.</p>`;
}

export async function mountCalendar(el) {
  const s = await loadSchedule();
  const now = today();
  const cw = weekOf(s, now);
  let html = countdown(s, now);
  for (let w = 1; w <= 10; w++) html += renderWeek(s, w, w === cw);
  const fin = s.assignments.filter(a => d(a.date) >= d('2027-03-13'));
  html += `<section class="week" id="finals"><h3>Finals week</h3><ul class="due-list small">${fin.map(a => dueItem(s, a)).join('')}</ul></section>`;
  el.innerHTML = html;
  if (cw >= 1 && cw <= 10 && !location.hash) document.getElementById('week-' + cw).scrollIntoView({ block: 'start' });
}

const tw = document.getElementById('this-week');
if (tw) mountThisWeek(tw);
const cal = document.getElementById('calendar');
if (cal) mountCalendar(cal);

const hw = document.getElementById('home-week');
if (hw) (async () => {
  const s = await loadSchedule();
  const now = today();
  const w = Math.min(Math.max(weekOf(s, now), 1), 10);
  hw.innerHTML = countdown(s, now) + renderWeek(s, w, weekOf(s, now) === w);
})();
