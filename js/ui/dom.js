'use strict';
/* Shared UI building blocks used by every view: element lookup, icons, popup menu, inline text / date boxes,
   warning bar, toasts, modal windows, drop / insert guide lines, and the animation + scroll-gesture helpers. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICON = {
  x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>'),
  unlink: svg('<path d="M18.84 12.25l1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M5.17 11.75l-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71"/><path d="M8 2v3M2 8h3M16 22v-3M22 16h-3"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  failed: svg('<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>'),
  undone: svg('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  auto: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
  dleft: svg('<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>'),
  dright: svg('<path d="m6 17 5-5-5-5M13 17l5-5-5-5"/>'),
  clearDone: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="m9 13 2 2 4-4"/>'),
  up: svg('<path d="m18 15-6-6-6 6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  calendar: svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9.5h18M9 9.5V21M15 9.5V21M3 15.25h18"/>'),
  // unschedule: a calendar struck through (not ICON.x — that is "remove", used for deleting a failed attempt)
  nodate: svg('<path d="M4.2 4.2A2 2 0 0 0 3 6v13a2 2 0 0 0 2 2h14a2 2 0 0 0 1.8-1.2"/><path d="M21 16V6a2 2 0 0 0-2-2H9"/><path d="M3 9.5h5.5M12.5 9.5h8.5"/><path d="M2 2l20 20"/>'),
  day: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  timeline: svg('<path d="M4 4v16"/><path d="M8 7h7"/><path d="M11 12h9"/><path d="M8 17h5"/>'),
  archive: svg('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8"/><path d="M10 12h4"/>'),
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
  notes: svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>'),
  download: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'),
  upload: svg('<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>'),
  signout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'),
  gear: svg('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
};

/* ---------- inline text boxes ----------
   Wires up a box typed into in place: Enter (or `enter`) and clicking away finish saving, Esc finishes without
   saving; done(save) runs once. Returns finish(save); finish.claim() ends the box without calling done. */
function inlineBox(inp, done, { enter, keys } = {}) {
  let over = false;
  const claim = () => { if (over) return false; over = true; inp.dataset.done = '1'; return true; };
  const finish = save => { if (claim()) done(save); };
  finish.claim = claim;
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') enter ? enter() : finish(true);
    else if (e.key === 'Escape') finish(false);
    else if (keys) keys(e);
  });
  inp.addEventListener('blur', () => finish(true));
  return finish;
}

/* typed dates */
const dayLabel = d => { const x = parseD(d); return `${DOW[x.getDay()]}, ${MON[x.getMonth()]} ${x.getDate()}${x.getFullYear() !== new Date().getFullYear() ? ', ' + x.getFullYear() : ''}`; };
const dhint = document.createElement('div'); dhint.id = 'dhint'; document.body.appendChild(dhint);
// a small line under a date box saying what it reads as (or how to type one)
function dateHint(inp, opt = {}) {
  const v = parseDateText(inp.value), bad = v === null || (v === '' && !opt.allowEmpty && inp.value.trim() !== '') || (v && opt.min && v < opt.min);
  inp.classList.toggle('bad', !!bad);
  dhint.textContent = v ? (opt.min && v < opt.min ? `before ${fmtShort(opt.min)}` : dayLabel(v)) : v === '' ? (opt.emptyText || '')
    : 'try td, tm, Nov 26, etc.';
  if (!dhint.textContent || document.activeElement !== inp) { dhint.style.display = 'none'; return bad ? null : v; }
  const r = inp.getBoundingClientRect(); dhint.style.display = 'block';
  dhint.style.left = Math.min(innerWidth - dhint.offsetWidth - 8, Math.max(8, r.left)) + 'px';
  dhint.style.top = (r.bottom + 4 + dhint.offsetHeight > innerHeight - 4 ? r.top - 4 - dhint.offsetHeight : r.bottom + 4) + 'px';   // (no room below: above)
  return bad ? null : v;
}
// swap a date button for a box you type into: Enter / clicking away saves, Esc cancels, ↑ / ↓ move a day
function editDateIn(btn, opt) {
  const inp = document.createElement('input'); inp.className = 'inl dinp'; inp.spellcheck = false;
  inp.value = opt.value ? fmtShort(opt.value) : ''; inp.placeholder = opt.placeholder || 'e.g. Nov 26';
  if (opt.clear) {   // a quiet × inside the box: unschedule
    const wrap = document.createElement('span'); wrap.className = 'dwrap';
    const x = document.createElement('button'); x.className = 'dclr'; x.title = 'Unschedule'; x.innerHTML = ICON.x; x.tabIndex = -1;
    x.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (!finish.claim()) return; dhint.style.display = 'none'; opt.clear(); });
    wrap.append(inp, x); btn.replaceWith(wrap);
  } else btn.replaceWith(inp);
  inp.focus(); inp.select();
  const finish = inlineBox(inp, save => {
    const v = save ? dateHint(inp, opt) : null;   // (reading the box can show the hint again: hide it after)
    dhint.style.display = 'none';
    // v === '' is "no date": always commit it (the box may have been opened on tasks with different dates, or on
    // nothing at all) — mutate() drops the change if it turns out to be a no-op.
    if (save && v !== null && (v === '' || v !== (opt.value || null))) opt.commit(v || null); else render();
  }, {
    enter: () => { if (dateHint(inp, opt) !== null) finish(true); },
    keys: e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault(); const v = parseDateText(inp.value) || opt.value || opt.min || todayISO();
      inp.value = fmtShort(addDays(v, e.key === 'ArrowUp' ? 1 : -1)); dateHint(inp, opt);
    },
  });
  inp.addEventListener('input', () => dateHint(inp, opt));
  dateHint(inp, opt);
}

/* ---------- popup menu (the link menu) ---------- */
const menu = $('#menu');
function closeMenu() { menu.style.display = 'none'; delete menu.dataset.for; }
// it stays put while what it belongs to moves: scrolling (or a wheel step to other weeks / days) closes it
// (mobile: never; it's a sheet along the bottom, not beside its task, and what's behind it scrolls freely: mMenuEat)
document.addEventListener('scroll', e => { if (menu.style.display === 'block' && !menu.contains(e.target) && !MOBILE) closeMenu(); }, true);
document.addEventListener('wheel', e => { if (menu.style.display === 'block' && !menu.contains(e.target)) closeMenu(); }, { capture: true, passive: true });

/* ---------- hover tips: warm after the first ---------- */
// The tips that open after resting the pointer a moment (a task's notes, a short day-view block's note, a timeline
// dot's list, a day-view thread heading's path): once one kind has shown, that kind opens at once on the next thing
// hovered, while it is showing and for HOVER_WARM ms after it goes, so a row of them can be read without waiting on
// each. Pressing (outside the tips), typing or dragging ends that. kind: 'notes' / 'blk' / 'adm' / 'th'.
const HOVER_WARM = 2000, hoverWarm = {};   // kind → true (showing) or when it went
const hoverDelay = (kind, ms) => hoverWarm[kind] === true || Date.now() - (hoverWarm[kind] || -Infinity) < HOVER_WARM ? 0 : ms;
const hoverShown = kind => { hoverWarm[kind] = true; };
const hoverGone = kind => { if (hoverWarm[kind] === true) hoverWarm[kind] = Date.now(); };
const hoverCool = () => { for (const k in hoverWarm) delete hoverWarm[k]; };
document.addEventListener('pointerdown', e => { if (!e.target.closest || !e.target.closest('#ntip, #admtip, #dvtip')) hoverCool(); }, true);
document.addEventListener('keydown', e => { if (!['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) hoverCool(); }, true);
document.addEventListener('dragstart', hoverCool, true);

/* ---------- inline rename ---------- */
// rename in place: in the sidebar (default), or on a calendar chip / day-view block or list item (el given)
let revealTimer = null;
// Pressing anywhere outside an open rename box saves and closes it right away, even on spots that
// would otherwise keep focus (other chips, day-view blocks).
document.addEventListener('pointerdown', e => {
  const inp = document.querySelector('.inl');
  if (inp && e.target !== inp && !e.target.closest('.dclr')) inp.blur();
}, true);
// fresh: it was just added (addProject / addThread / addSubThread); on mobile, cancelling its name takes it away again
// fresh: just added (addProject / addThread / addSubThread). A new project is scrolled into view in the sidebar (on
// mobile, the drawer's tree), which can be long
function startRename(kind, id, el, fresh) {
  el = el || $(`[data-act="rename-${kind}"][data-id="${id}"]`);
  const sec = fresh && kind === 'p' && $(`#tree section.proj[data-pid="${id}"], #tree .mt-node[data-mt="${id}"]`);
  if (sec) sec.scrollIntoView({ block: MOBILE ? 'center' : 'nearest', behavior: MOTION() ? 'smooth' : 'auto' });   // (mobile: clear of the Add task button over the drawer's foot)
  if (!el) { if (MOBILE && ['k', 't', 'p'].includes(kind)) mRenameAny(kind, id, fresh); return; }   // (mobile's tree has no names to type over: a box instead)
  let cur, commit;
  if (kind === 'p') { const p = state.projects.find(x => x.id === id); cur = p.name; commit = v => mutate(() => p.name = v); }
  else if (kind === 't') { const f = findThread(id); cur = f.t.name; commit = v => mutate(() => f.t.name = v); }
  else if (kind === 'c') { const c = confs().find(x => x.id === id); cur = c.title; commit = v => mutate(() => c.title = v); }
  else if (kind === 'b') { cur = state.title || DEFAULT_TITLE; commit = v => mutate(() => { if (v === DEFAULT_TITLE) delete state.title; else state.title = v; }); }
  else { const f = findTask(id); cur = f.task.title; commit = v => mutate(() => f.task.title = v); }
  const inp = document.createElement('input'); inp.className = 'inl'; inp.value = cur;
  el.replaceChildren(inp); el.style.overflow = 'visible'; el.classList.add('editing');
  const row = el.closest('[draggable]'); if (row) row.draggable = false;
  inp.focus({ preventScroll: !!sec }); inp.select();
  inlineBox(inp, save => { const v = inp.value.trim(); if (save && v && v !== cur) commit(v); else render(); });
}

/* ---------- warnings / toasts / modal ---------- */
function showWarn(list) {
  // conflicts: one line per conflict, however many tasks land on it
  const byC = new Map(); list.filter(v => v.kind === 'cf').forEach(v => { if (!byC.has(v.c.id)) byC.set(v.c.id, { c: v.c, ks: new Set() }); byC.get(v.c.id).ks.add(v.task.id); });
  const cfLines = [...byC.values()].map(({ c, ks }) => {
    const one = ks.size === 1 && list.find(v => v.kind === 'cf' && v.c.id === c.id);
    return `<div><b>Conflict</b>: ${one ? `“${esc(one.task.title)}” is` : `${ks.size} tasks are`} scheduled during “${esc(c.title)}” (${cfSpan(c)}).</div>`;
  });
  list = list.filter(v => v.kind !== 'cf');
  // a task as its title: “Submit”
  const where = k => `“${esc(k.title)}”`;
  const lines = [...cfLines, ...list.slice(0, Math.max(0, 3 - cfLines.length)).map(v => { const pf = findTask(v.prev.id);
    return `<div><b>Out of order</b>: ${where(v.task)} comes before ${where(v.prev)}, which should be done first.</div>`; })];
  const extra = list.length - Math.max(0, 3 - cfLines.length); if (extra > 0) lines.push(`<div>…and ${extra} more out of order.</div>`);
  $('#warn .msg').innerHTML = lines.join('');
  $('#warn').style.display = 'flex';
  armWarn();
}
// warnings go away by themselves after WARN_MS, the count starting over once the pointer leaves the bar (app.js)
const WARN_MS = 5000;
let warnTimer = 0;
function armWarn() { clearTimeout(warnTimer); warnTimer = setTimeout(hideWarn, WARN_MS); }
function hideWarn() { clearTimeout(warnTimer); $('#warn').style.display = 'none'; }
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.style.display = 'flex';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.style.display = 'none', ms);
}
function showModal(html, dismissable = true) {
  const m = $('#modal'), c = $('.card', m); c.innerHTML = html; c.className = 'card'; c.onclick = c.onchange = c.oninput = null; m.style.display = 'grid';
  m.dataset.dismiss = dismissable ? '1' : ''; m.dataset.kind = '';   // kind: 'help' / 'settings' (set by those windows)
  m.onclick = e => { if (dismissable && e.target === m) hideModal(); };
}
function hideModal() { $('#modal').style.display = 'none'; }

// a modal with a fixed title bar (title + ×) above a scrolling body; returns the body element
function framedModal(title, body) {
  showModal(`<div class="mhead"><h3>${title}</h3><button class="ic mx" title="Close">${ICON.x}</button></div><div class="mbody">${body}</div>`);
  const card = $('#modal .card'); card.classList.add('framed');
  card.querySelector('.mx').onclick = hideModal;
  return card.querySelector('.mbody');
}
/* ---------- hover hints (data-hint) ----------
   Like the header's labels (data-tip), but drawn on top of everything, so panels that hide their
   overflow can't clip them: below the element after a moment, kept inside the window. */
const hintEl = document.createElement('div'); hintEl.id = 'hint'; document.body.appendChild(hintEl);
let hintFor = null;
function hideHint() { hintFor = null; hintEl.classList.remove('on'); }
document.addEventListener('mouseover', e => {
  const el = e.target.closest && e.target.closest('[data-hint]');
  if (el === hintFor) return;
  hideHint(); if (!el) return;
  hintFor = el; hintEl.textContent = el.dataset.hint;
  const r = el.getBoundingClientRect(), w = hintEl.offsetWidth;
  hintEl.style.left = clamp(r.left + r.width / 2 - w / 2, 6, innerWidth - w - 6) + 'px';
  hintEl.style.top = (r.bottom + 7 + hintEl.offsetHeight > innerHeight - 4 ? r.top - 7 - hintEl.offsetHeight : r.bottom + 7) + 'px';   // (no room below: above)
  void hintEl.offsetWidth; hintEl.classList.add('on');
});
document.addEventListener('pointerdown', hideHint, true);
document.addEventListener('mouseleave', hideHint);

/* ---------- guide lines ----------
   dropline: where a dragged item will land; insline: the "+" line for click-to-insert (sidebar and day list).
   Shown at height y, from x to the right edge `right` of the list it belongs to. */
const dropline = $('#dropline');
const insline = $('#insline');
function showGuide(el, y, x, right) {
  const inset = el === insline ? 18 : 4;   // (insline: its + sits in the first 13px, 5px clear of the line)
  Object.assign(el.style, { display: 'block', top: (y - (el === insline ? 0.5 : 1)) + 'px', left: (x + inset) + 'px', width: Math.max(20, right - x - inset - 8) + 'px' });
}
function hideInsline() { insline.style.display = 'none'; }
// any scroll (sidebar, day list) moves the rows out from under the line: hide it until the next mousemove
document.addEventListener('scroll', hideInsline, true);

/* ---------- motion ---------- */
// run frame(k) on every animation frame for ms milliseconds (k eases out from 0 to 1), then done(); returns { cancel }
function tween(ms, frame, done) {
  const t0 = performance.now(), ease = t => 1 - Math.pow(1 - t, 3), h = { raf: 0, cancel: () => cancelAnimationFrame(h.raf) };
  const step = now => {
    const t = clamp((now - t0) / ms, 0, 1);   // (a frame's timestamp can be a hair before t0)
    frame(ease(t));
    if (t < 1) h.raf = requestAnimationFrame(step); else done();
  };
  h.raf = requestAnimationFrame(step);
  return h;
}

/* Scroll gestures that step one unit (a week, a day) per swipe, used by the calendar and the day view. While you
   scroll, the view follows your fingers a little (follow(acc)); once you've pulled past `pull` px it takes a step
   (step(±1)); let go before that and it springs back (back()). One step per push: the trackpad's momentum after a
   step is ignored until a fresh push, which can come while the step still slides (a second quick swipe): once the
   speed has fallen well below its peak since the step, it rising again over two events in a row starts a new pull
   (o.land() first lands a step still sliding). Timing uses each event's
   own timestamp, so events that queue up while a busy view is drawn don't look like a pause (= a new gesture).
   o.axis(e) -> [px along the stepping axis, px across]; o.claim(e, along, across) decides, at the start of a
   gesture, whether it's ours (else the browser scrolls as usual); o.busy() is true while a step is animating;
   o.land() (optional) ends that animation at once.
   handler(e, canPrevent): canPrevent = false for events from a passive listener (it then can't stop the scroll). */
const WEEK_GAP = 160, WEEK_SLIDE_MS = 280;   // ms of quiet that ends a gesture; ms a step's slide takes
function wheelSteps(o) {
  // (peak / fell: the fastest it has gone since a step, and whether it has since slowed well below that)
  let g = { acc: 0, last: 0, v: 0, rises: 0, locked: false, stepAt: 0, mine: false, endT: null, peak: 0, fell: false };
  const handler = (e, canPrevent = true) => {
    if (o.skip(e)) return;
    const t = e.timeStamp, dt = t - g.last, fresh = dt > WEEK_GAP;
    const [d, across] = o.axis(e);
    if (o.ignore && o.ignore(e)) { g.last = t; return; }
    if (fresh) {
      g = { acc: 0, last: t, v: 0, rises: 0, locked: false, stepAt: 0, mine: o.claim(e, d, across), endT: null, extra: 0, peak: 0, fell: false };
      if (g.mine && o.land && o.busy()) o.land();   // (a new swipe while the last step slides: it lands first)
    }
    g.last = t;
    // speed rather than per-event size: when events bunch up, one event can carry several events' worth of scroll
    const v = Math.abs(d) / Math.max(dt, 8);
    const rising = v > g.v * 1.15; g.rises = rising ? g.rises + 1 : 0; g.v = v;
    // a gesture left to something else (a day's list) is taken over once that has nothing left to scroll (o.reclaim:
    // the extra pull it then needs). What's left of it may be the swipe's momentum, so, as after a step, it only
    // counts from a fresh push.
    if (!g.mine) {
      if (!(o.reclaim && o.claim(e, d, across))) return;
      g.mine = true; g.acc = 0; g.extra = o.reclaim; g.locked = true; g.stepAt = t - WEEK_SLIDE_MS - 1; g.rises = 0; g.fell = true;
    }
    if (canPrevent) e.preventDefault();
    if (g.locked) {
      g.peak = Math.max(g.peak, v); if (v < g.peak * 0.6) g.fell = true;
      if (g.fell && t - g.stepAt > 50 && g.rises >= 2 && v > 0.3) { g.locked = false; g.acc = 0; if (o.land && o.busy()) o.land(); }
      else return;
    }
    if (o.waitWhileBusy && o.busy()) return;
    g.acc += d;
    clearTimeout(g.endT);
    if (Math.abs(g.acc) >= o.pull + g.extra) { g.locked = true; g.stepAt = t; g.rises = 0; g.peak = v; g.fell = false; g.extra = 0; const dir = Math.sign(g.acc); g.acc = 0; o.step(dir); return; }
    o.follow(g.acc);
    g.endT = setTimeout(o.back, WEEK_GAP);
  };
  handler.reset = () => { g.acc = 0; };
  return handler;
}
const wheelPx = (e, d) => e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * 400 : d;   // lines / pages → px

/* ---------- drag motion ----------
   While something is dragged, the planner makes room for it: a gap opens where it would land (sidebar, day list,
   calendar day) and closes behind it as it moves on. When it's dropped, everything slides from where it was to where
   it is now (FLIP), so a drop settles instead of jumping. Day-view blocks snap softly (softSnap). All of it is off
   when the system asks for reduced motion. */
const MOTION = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE_OUT = 'cubic-bezier(.2,.75,.3,1)';
// a gap that opens where the dragged item would land: a spacer whose height grows from 0 (css .dgap). One per list.
// show(key, place, h): place(el) puts the spacer in the DOM; the same key leaves the open gap where it is (easing to
// height h if that changed: what lands there can depend on where, and on Option).
function makeGap(cls = '') {
  let cur = null, key = null;
  const close = el => { el.classList.add('closing'); el.style.height = '0px'; setTimeout(() => el.remove(), MOTION() ? 200 : 0); };
  return {
    show(k, place, h) {
      if (k === key && cur && cur.isConnected) { if (cur.style.height !== h + 'px') cur.style.height = h + 'px'; return; }
      if (cur) close(cur);
      key = k; cur = document.createElement('div'); cur.className = 'dgap ' + cls; cur.style.height = '0px';
      place(cur); void cur.offsetHeight; cur.style.height = h + 'px';
    },
    hide() { if (cur) close(cur); cur = null; key = null; },
    size(h) { if (cur && cur.isConnected && cur.style.height !== h + 'px') cur.style.height = h + 'px'; },
    get el() { return cur && cur.isConnected ? cur : null; },
    // the pointer is on the open gap (so the target it stands for still holds)
    over: e => !!(cur && cur.isConnected && e.target && e.target.closest && e.target.closest('.dgap') === cur),
  };
}
// where elements are now: key -> rect, for flipTo after a redraw
function snapRects(sel, keyOf) {
  const m = new Map();
  $$(sel).forEach(el => { const k = keyOf(el); if (k && !m.has(k)) m.set(k, el.getBoundingClientRect()); });
  return m;
}
/* after a redraw, slide each element matching sel from its old rect (before.get(key)) to where it is now. Ones that
   weren't there before (or moved further than max px) fade in instead when `fade`; size: also animate the height
   (day-view blocks). same(el, key): false = don't slide this one (fade it instead). */
function flipTo(sel, keyOf, before, { ms = 260, max = 900, fade = false, size = false, same } = {}) {
  if (!MOTION()) return;
  $$(sel).forEach(el => {
    const k = keyOf(el), r0 = k && before.get(k), r = el.getBoundingClientRect();
    const appear = () => { if (fade) el.animate([{ opacity: .25, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: ms, easing: EASE_OUT }); };
    if (!r0 || (same && !same(el, k))) return appear();
    const dx = r0.left - r.left, dy = r0.top - r.top, dh = size ? r0.height - r.height : 0;
    if (Math.abs(dx) < .5 && Math.abs(dy) < .5 && Math.abs(dh) < .5) return;
    if (Math.hypot(dx, dy) > max) return appear();
    const from = { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)` }, to = { transform: 'none' };
    if (dh) { from.height = r0.height + 'px'; to.height = r.height + 'px'; }
    el.animate([from, to], { duration: ms, easing: EASE_OUT });
  });
}
/* soft snapping: a value that follows x smoothly but lingers near each multiple of step (a firm pull toward the grid
   rather than a jump from one step to the next). The pull is applied twice for wider, flatter rests; k < 1 keeps it
   moving forward the whole way. */
const softPull = (x, step, k) => x - k * step / (2 * Math.PI) * Math.sin(2 * Math.PI * x / step);
const softSnap = (x, step, k = .7) => softPull(softPull(x, step, k), step, k);
