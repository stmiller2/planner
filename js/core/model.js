'use strict';
/* The planner's data and its rules (no DOM).
   state = { version, title?, projects: [{ id, name, threads, unordered? }], archive: [...], conflicts: [...] }
     thread = { id, name, color (null = shade of its parent's), tasks: [...], threads: [sub-threads], afterTask, unordered? }
     task   = { id, title, date (YYYY-MM-DD or null), done, linkToPrev (null | 'sameDay' | 'nextDay'), plan?, notes?, fails?, multi?, occ? }
       fails = earlier failed attempts [{ id, date, start?, dur?, done?, prev?, next?, joined? }]: drawn where they happened (see failTasks)
       multi / occ = a multi-day task and its days [{ id, date, done, start?, dur? }] (see syncMulti)
   Every change goes through mutate(), which normalizes, records undo, re-renders, saves and raises warnings. */

// link types a task can have to the task before it (the "+1d" kind adds a day; see offsets())
const LINKS = { sameDay: { badge: '=', label: 'Same day as' }, nextDay: { badge: '+1d', label: 'Day after' } };

/* ---------- state ---------- */
let state = { version: 5, projects: [], archive: [], conflicts: [] };
const undoStack = [], redoStack = [];
// stateGen counts changes to `state`; anything derived from it (index, colors, warnings, JSON) is cached per generation.
// Call touch() after changing state in place outside mutate().
let stateGen = 0;
const touch = () => { stateGen++; };
// a value computed from the current state, recomputed only when state has changed since (or `key` differs)
function memo(compute) {
  let of = null, gen = -1, key, val;
  return k => {
    if (of !== state || gen !== stateGen || key !== k) { val = compute(k); of = state; gen = stateGen; key = k; }
    return val;
  };
}
function nextColor() {
  const used = {}; PALETTE.forEach(c => used[c] = 0);
  state.projects.forEach(p => p.threads.forEach(t => { if (t.color in used) used[t.color]++; }));
  return PALETTE.reduce((best, c) => used[c] < used[best] ? c : best, PALETTE[0]);
}

// thread id -> color shown, for every live thread
let colors = new Map();
const liveColors = memo(() => { const m = new Map(); state.projects.forEach(p => colorTree(p.threads, null, m)); return m; });
function computeColors() { colors = liveColors(); }
const colorOf = t => colors.get(t.id) || t.color || PALETTE[0];

// a task's failed attempts: [{ id, date, start?, dur?, done?, prev?, next?, joined? }] (start / dur: its day-view slot
// then, minutes; done / prev / next: it was done, and the links cut from it, for unfailTask; joined: the id of the
// attempt it failed same-day linked to, see failInto), oldest first
function migFails(a) {
  return (Array.isArray(a) ? a : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '')).map(x => {
    const o = { id: x.id || uid(), date: x.date };
    if (Number.isFinite(x.start) && Number.isFinite(x.dur) && x.dur > 0) { o.start = x.start; o.dur = x.dur; }
    if (x.done === true) o.done = true;                        // done / prev / next: for unfailTask
    if (x.prev in LINKS) o.prev = x.prev;
    if (x.next in LINKS) o.next = x.next;
    if (typeof x.joined === 'string' || x.joined === true) o.joined = x.joined;   // true: from an earlier version, see migThread
    return o;
  }).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
// a multi-day task's days: [{ id, date, done, start?, dur? }] (start / dur: its day-view slot that day), by date, one a day
function migOcc(a) {
  const out = [];
  (Array.isArray(a) ? a : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '')).forEach(x => {
    if (out.some(o => o.date === x.date)) return;
    const o = { id: x.id || uid(), date: x.date, done: x.done === true };
    if (Number.isFinite(x.start) && Number.isFinite(x.dur) && x.dur > 0) { o.start = x.start; o.dur = x.dur; }
    out.push(o);
  });
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
function migThread(t, top, counter) {
  const T = { ...t, id: t.id || uid(), name: String(t.name ?? 'Thread'),
    color: /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : (top ? PALETTE[counter.n % PALETTE.length] : null), tasks: [], threads: [] };
  if (T.unordered !== true) delete T.unordered;   // unordered: its tasks have no order (see isLoose)
  if (top) counter.n++;
  for (const k of (Array.isArray(t.tasks) ? t.tasks : [])) {
    const link = k.linkToPrev in LINKS ? k.linkToPrev : (k.sameDayAsPrev ? 'sameDay' : null);
    const K = { ...k, id: k.id || uid(), title: String(k.title ?? ''), date: /^\d{4}-\d{2}-\d{2}$/.test(k.date) ? k.date : null, done: !!k.done, linkToPrev: link };
    if (typeof K.notes !== 'string' || !K.notes.trim()) delete K.notes;   // notes: free text (see setTaskNotes)
    delete K.seq;   // seq: briefly recorded by an earlier version (when it was put on its day), no longer used
    const fl = migFails(k.fails); if (fl.length) K.fails = fl; else delete K.fails;   // fails: earlier failed attempts (see failTasks)
    if (K.multi === true) K.occ = migOcc(k.occ); else { delete K.multi; delete K.occ; }   // multi / occ: a multi-day task's days (see syncMulti)
    delete K.sameDayAsPrev; delete K.doneOn;   // doneOn: briefly recorded by an earlier version, no longer used
    T.tasks.push(K);
  }
  // joined (see failInto) wasn't always an attempt's id. Files before version 5 didn't record it: an attempt there
  // counts as joined when its task is still same-day linked to the one before it, and that one has an attempt on the
  // same day. A version-5 file may say just `true` (joined to the task before it, then): the nearest earlier task
  // in the thread with an attempt on that day.
  const sameDayFail = (i, d) => { for (let h = i - 1; h >= 0; h--) { const x = (T.tasks[h].fails || []).find(f => f.date === d); if (x) return x; } return null; };
  T.tasks.forEach((K, i) => (K.fails || []).forEach(fl => {
    if (!(counter.version >= 5) && i > 0 && K.linkToPrev === 'sameDay') { const x = (T.tasks[i - 1].fails || []).find(f => f.date === fl.date); if (x) fl.joined = x.id; }
    if (fl.joined === true) { const x = sameDayFail(i, fl.date); if (x) fl.joined = x.id; else delete fl.joined; }
  }));
  for (const c of (Array.isArray(t.threads) ? t.threads : [])) {
    const C = migThread(c, false, counter);
    // older files had no interleaving: sub-threads came after all of the parent's tasks
    C.afterTask = 'afterTask' in c ? c.afterTask : (T.tasks.length ? T.tasks[T.tasks.length - 1].id : null);
    T.threads.push(C);
  }
  if (top) delete T.afterTask;
  normalize(T);
  return T;
}
function migrate(d) {
  const s = { version: 5, projects: [] };
  if (d && typeof d.title === 'string' && d.title.trim()) s.title = d.title.trim();   // custom name shown top-left
  const counter = { n: 0, version: d && d.version };   // (version: what the file was saved as, for migThread)
  for (const p of (d && Array.isArray(d.projects) ? d.projects : [])) {
    const P = { ...p, id: p.id || uid(), name: String(p.name ?? 'Project'), threads: [] };
    delete P.color;
    if (P.unordered !== true) delete P.unordered;   // a whole project unordered: every thread in it (see isLoose)
    for (const t of (Array.isArray(p.threads) ? p.threads : [])) P.threads.push(migThread(t, true, counter));
    s.projects.push(P);
  }
  // archived projects / threads / tasks (see "archive" below): kept as they were, with where they came from
  s.archive = (d && Array.isArray(d.archive) ? d.archive : []).filter(e => e && e.item && ['task', 'thread', 'project'].includes(e.kind));
  // conflicts (holidays, travel…): days that are blocked, { id, title, start, end } with end inclusive; no date = null
  const okD = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
  s.conflicts = (d && Array.isArray(d.conflicts) ? d.conflicts : []).filter(c => c && typeof c === 'object').map(c => {
    const st = okD(c.start) ? c.start : null, en = st && okD(c.end) && c.end >= st ? c.end : st;
    return { ...c, id: c.id || uid(), title: String(c.title ?? 'Conflict'), start: st, end: en };
  });
  // the Settings-window preferences (see settingsToPlan, prefs.js); each value is checked when it's applied
  if (d && d.settings && typeof d.settings === 'object' && !Array.isArray(d.settings)) s.settings = { ...d.settings };
  return s;
}

/* Index of the current state, rebuilt only after it changes:
   every thread at any depth, in display order, as { p (project), t (thread), parent (thread or null), siblings, path (names) },
   plus lookups by thread id, by task id and by date. */
const index = memo(() => {
  const threads = [], byThread = new Map(), byTask = new Map(), byDate = new Map(), failDate = new Map(), byFail = new Map();
  let n = 0;   // n: sidebar order, shared by live tasks and failed attempts (so a day's list can mix them in order)
  const rec = (list, p, parent, path) => list.forEach(t => {
    const pth = path.concat(t.name), x = { p, t, parent, siblings: list, path: pth };
    threads.push(x);
    if (!byThread.has(t.id)) byThread.set(t.id, x);
    t.tasks.forEach((k, i) => {
      if (!byTask.has(k.id)) byTask.set(k.id, [x, i]);
      const put = (d, kk) => { if (!byDate.has(d)) byDate.set(d, []); byDate.get(d).push({ ...x, k: kk, i, n: n++ }); };
      if (k.multi) (k.occ || []).forEach(o => put(o.date, occView(k, o)));   // (a multi-day task: each of its days)
      else if (k.date) put(k.date, k);
      (k.fails || []).forEach((fl, a) => {
        const e = { ...x, k, i, fl, a, n: n++ };   // a: which attempt this was - 1
        if (!failDate.has(fl.date)) failDate.set(fl.date, []); failDate.get(fl.date).push(e);
        byFail.set(fl.id, e);
      });
    });
    rec(t.threads, p, t, pth);
  });
  state.projects.forEach(p => rec(p.threads, p, null, []));
  return { threads, byThread, byTask, byDate, failDate, byFail };
});
const allThreads = () => index().threads;
// a thread whose tasks have no set order: set on the thread itself or on its whole project (p). Its tasks give no
// order warnings, moving one doesn't shift the others, the sidebar doesn't number them, and the Timeline shows
// them as loose dots instead of a line.
const isLoose = (p, t) => !!(t.unordered || (p && p.unordered));
function findTask(id) { const f = index().byTask.get(id); return f ? { ...f[0], i: f[1], task: f[0].t.tasks[f[1]] } : null; }
/* Multi-day tasks (task.multi): one task in the sidebar, on several days. Its days are task.occ = [{ id, date, done,
   start?, dur? }], by date, one a day; each is drawn as the task (calendar chip, day-view item / block, Timeline dot)
   with data-oc = that day's id, and is done, moved, timed or taken off on its own (setOccDone, moveOcc, setOccPlan;
   addOcc: a drop from the sidebar adds a day). task.date is its first day and task.done whether every day is done
   (occDerive). It has no links (normalize cuts them) and can't be marked failed.
   occView: a day as the task looks on it (date, done and plan that day's; oc = its id): what dayTasks lists for it, so
   views that read k.date / k.done / planOf(k) need nothing else. Changes go to the task (findTask), never the view. */
const occView = (k, o) => ({ ...k, date: o.date, done: o.done, plan: o.dur ? { date: o.date, start: o.start, dur: o.dur } : undefined, oc: o.id });
const occOf = (k, oc) => (k.multi && oc && (k.occ || []).find(o => o.id === oc)) || null;
// task id as shown on its day oc (a multi-day task's day, as occView), else the task itself; null: no such task
function taskView(id, oc) { const f = findTask(id); if (!f) return null; const o = occOf(f.task, oc); return o ? occView(f.task, o) : f.task; }
// (after changing a multi-day task's days) their order, and the task's date and done from them
function occDerive(k) {
  k.occ.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  k.date = k.occ.length ? k.occ[0].date : null;
  if (k.occ.length) k.done = k.occ.every(o => o.done);
}
/* A multi-day task changed by code that only knows task.date / task.done (moving or unscheduling the task, later tasks
   shifting, its sidebar checkbox, a selection's date): its days follow. Every day moves by as much as its first day
   did; unscheduled, it has no days left; dated with none, that's its one day. Ticked or unticked, every day is. */
function syncMulti(k) {
  k.occ = migOcc(k.occ);
  const first = k.occ.length ? k.occ[0].date : null;
  if (k.date !== first) {
    if (!k.date) k.occ = [];
    else if (!first) k.occ = [{ id: uid(), date: k.date, done: !!k.done }];
    else { const dd = diffDays(k.date, first); k.occ.forEach(o => { o.date = addDays(o.date, dd); }); }
  }
  if (k.occ.length && k.done !== k.occ.every(o => o.done)) k.occ.forEach(o => { o.done = !!k.done; });
  occDerive(k);
  delete k.plan; k.linkToPrev = null;
}
function findThread(id) { return index().byThread.get(id) || null; }
// the tasks dated d, as { ...thread entry, k (task), i (its number - 1) }, in sidebar order
const dayTasks = d => (index().byDate.get(d) || []).slice();
// failed attempts on day d, as { ...thread entry, k (the task), fl (the attempt), a (its number - 1), n }; findFail by id
const dayFails = d => (index().failDate.get(d) || []).slice();
const findFail = id => index().byFail.get(id) || null;
/* A day's live tasks and failed attempts in one list, thread by thread (index order). Within a thread the live
   tasks - done or not, first try or retry - keep the thread's order, and each failed attempt goes just above the
   first of them that comes after it: a task on a later attempt (a retry, picked up after the failure), or one
   further down the thread. So on the day a sequence was found to have failed, its failed attempt sits on top and
   the redone steps below it, though the thread puts them first, while what worked earlier that day stays above
   what failed after it, and a step nobody has tried yet stays in its place after the retries. Nothing here depends
   on the order things were marked.
   attemptOf: which attempt an item is, from 0 (a live task: how often it failed before; an attempt: its number - 1) */
// task id -> [its thread's place (index order), its own place in the thread]
const dayRank = memo(() => { const m = new Map(); allThreads().forEach((x, ti) => x.t.tasks.forEach((k, i) => m.set(k.id, [ti, i]))); return m; });
const attemptOf = it => it.fl ? it.a : (it.k.fails ? it.k.fails.length : 0);
function orderDay(live, fails) {
  const pl = it => dayRank().get(it.k.id), out = [];
  const tis = [...new Set(live.concat(fails).map(it => pl(it)[0]))].sort((a, b) => a - b);
  for (const ti of tis) {
    const L = live.filter(it => pl(it)[0] === ti).sort((a, b) => pl(a)[1] - pl(b)[1]);
    const F = fails.filter(it => pl(it)[0] === ti).sort((a, b) => attemptOf(a) - attemptOf(b) || pl(a)[1] - pl(b)[1]);
    const at = F.map(f => { const i = L.findIndex(l => attemptOf(l) > attemptOf(f) || pl(l)[1] > pl(f)[1]); return i < 0 ? L.length : i; });
    let j = 0;
    for (let i = 0; i <= L.length; i++) {   // one pass, so the attempts stay in their order even if their places don't
      while (j < F.length && at[j] <= i) out.push(F[j++]);
      if (i < L.length) out.push(L[i]);
    }
  }
  return out;
}
const dayItems = d => orderDay(dayTasks(d), dayFails(d));
/* a day's failed attempts in day order, in runs: an attempt right after the one it failed same-day linked to (joined,
   see failInto) joins its run, which the calendar draws as one bubble like a same-day group. By id, not by place in
   the thread: a task put between the two since (a new step in the redone chain, say) doesn't split them. */
function dayFailRuns(d) {
  const out = []; let prev = null;
  dayItems(d).forEach(it => {
    if (it.fl && it.fl.joined && prev && prev.fl && prev.fl.id === it.fl.joined) out[out.length - 1].push(it);
    else if (it.fl) out.push([it]);
    prev = it;
  });
  return out;
}
/* Where tasks dropped on day d would land in its list: the id of the item they would sit above (a task's or an
   attempt's), or null for the end of the list. Worked out by listing the day with them on it (dropping doesn't
   change their attempt), so it's where dayItems will put them; the calendar's drag opens its gap there (calGapAt). */
function dayDropBefore(d, ids) {
  const drop = ids.map(findTask).filter(Boolean).map(f => ({ ...f, k: f.task }));
  if (!drop.length) return null;
  const list = orderDay(dayTasks(d).filter(it => !ids.includes(it.k.id)).concat(drop), dayFails(d));
  const nx = list.slice(Math.min(...drop.map(x => list.indexOf(x))) + 1).find(it => !drop.includes(it));
  return nx ? (nx.fl ? nx.fl.id : nx.k.id) : null;
}
// where a day's items sit in that order: task id / attempt id -> its place (-1 = not on the day)
function dayOrder(d) { const m = new Map(dayItems(d).map((it, j) => [it.fl ? it.fl.id : it.k.id, j])); return id => m.has(id) ? m.get(id) : -1; }
// which attempt a task is on now (1 = never failed)
const attemptNo = k => (k.fails ? k.fails.length : 0) + 1;
function subtreeTasks(t) { return t.tasks.concat(...t.threads.map(subtreeTasks)); }
function inSubtree(root, id) { return root.id === id || root.threads.some(c => inSubtree(c, id)); }
// A chain = contiguous tasks joined by links (same day or next day). Chains always move together.
function runOf(t, i) {
  let s = i, e = i;
  while (s > 0 && t.tasks[s].linkToPrev) s--;
  while (e + 1 < t.tasks.length && t.tasks[e + 1].linkToPrev) e++;
  return [s, e];
}
// a same-day group: the tasks around task i joined to each other by same-day links (part of a chain)
function dayRunOf(t, i) {
  let s = i, e = i;
  while (s > 0 && t.tasks[s].linkToPrev === 'sameDay') s--;
  while (e + 1 < t.tasks.length && t.tasks[e + 1].linkToPrev === 'sameDay') e++;
  return [s, e];
}
function offsets(t, s, e) {
  const off = [0];
  for (let k = s + 1; k <= e; k++) off.push(off[off.length - 1] + (t.tasks[k].linkToPrev === 'nextDay' ? 1 : 0));
  return off;
}
function normalize(t) {
  const ts = t.tasks;
  ts.forEach(k => { if (!(k.linkToPrev in LINKS)) k.linkToPrev = null; });
  if (ts.length) ts[0].linkToPrev = null;
  ts.forEach((k, i) => { if (k.multi) { k.linkToPrev = null; if (ts[i + 1]) ts[i + 1].linkToPrev = null; } });   // (a multi-day task stands alone)
  let i = 0;
  while (i < ts.length) {
    const [s, e] = runOf(t, i);
    if (e > s) {
      const off = offsets(t, s, e);
      const m = ts.slice(s, e + 1).findIndex(x => x.date);
      if (m < 0) for (let k = s; k <= e; k++) ts[k].date = null;
      else { const base = addDays(ts[s + m].date, -off[m]); for (let k = s; k <= e; k++) ts[k].date = addDays(base, off[k - s]); }
    }
    i = e + 1;
  }
  ts.forEach(k => { if (k.multi) syncMulti(k); });
  // sub-thread anchors: must point at an existing task and never sit inside a linked chain
  t.threads.forEach(s => {
    if (!s.afterTask) { s.afterTask = null; return; }
    let a = ts.findIndex(k => k.id === s.afterTask);
    if (a < 0) a = ts.length - 1;
    while (a >= 0 && a + 1 < ts.length && ts[a + 1].linkToPrev) a++;
    s.afterTask = a >= 0 ? ts[a].id : null;
  });
  t.threads = layout(t).filter(x => x.kind === 'sub').map(x => x.obj);   // keep array in display order
}

/* layout: a thread's tasks and sub-threads interleaved in display order.
   Each sub-thread stores afterTask = id of the parent task it follows (null = before all tasks). */
function layout(t) {
  const out = [], at = new Map(), ids = new Set(t.tasks.map(k => k.id)), pre = [], post = [];
  t.threads.forEach(s => {
    if (!s.afterTask) pre.push(s);
    else if (ids.has(s.afterTask)) { if (!at.has(s.afterTask)) at.set(s.afterTask, []); at.get(s.afterTask).push(s); }
    else post.push(s);
  });
  pre.forEach(s => out.push({ kind: 'sub', obj: s }));
  t.tasks.forEach(k => { out.push({ kind: 'task', obj: k }); (at.get(k.id) || []).forEach(s => out.push({ kind: 'sub', obj: s })); });
  post.forEach(s => out.push({ kind: 'sub', obj: s }));
  return out;
}
function writeLayout(t, list) {
  t.tasks = []; t.threads = []; let last = null;
  for (const x of list) {
    if (x.kind === 'task') { t.tasks.push(x.obj); last = x.obj.id; }
    else { x.obj.afterTask = last; t.threads.push(x.obj); }
  }
}
// index in layout(t) where something dropped at {refId, side} lands (no ref = end)
function layoutIndex(L, refId, side) {
  if (!refId) return L.length;
  const i = L.findIndex(x => x.obj.id === refId);
  return i < 0 ? L.length : i + (side === 'after' ? 1 : 0);
}

/* Order rules (fork/join): within a thread, tasks and sub-threads run in display order.
   Consecutive sub-threads form a parallel block: each starts after whatever precedes the block,
   and whatever follows the block waits for all of them. */
function violations() {
  const out = [];
  const check = (t, p, path, floor) => {
    let cur = floor; const L = layout(t); let i = 0;
    while (i < L.length) {
      if (L[i].kind === 'task') {
        const k = L[i].obj;
        if (k.date && !isLoose(p, t)) {   // (an unordered thread's own tasks are neither checked nor checked against)
          if (cur && k.date < cur.d) out.push({ key: k.id + '>' + cur.task.id, p, path, task: k, i: t.tasks.indexOf(k), prev: cur.task, prevPath: cur.path });
          if (!cur || k.date > cur.d) cur = { d: k.date, task: k, path };
        }
        i++;
      } else {
        let blockMax = cur;
        while (i < L.length && L[i].kind === 'sub') {
          const s = L[i].obj, r = check(s, p, path.concat(s.name), cur);
          if (r && (!blockMax || r.d > blockMax.d)) blockMax = r;
          i++;
        }
        cur = blockMax;
      }
    }
    return cur;
  };
  state.projects.forEach(p => p.threads.forEach(t => check(t, p, [t.name], null)));
  return out;
}
// shift every not-fully-done scheduled chain in a thread and all its sub-threads
function shiftSubtree(t, delta) {
  let k = 0;
  while (k < t.tasks.length) {
    const [rs, re] = runOf(t, k); const run = t.tasks.slice(rs, re + 1);
    if (run[0].date && run.some(x => !x.done)) run.forEach(x => x.date = addDays(x.date, delta));
    k = re + 1;
  }
  t.threads.forEach(s => shiftSubtree(s, delta));
}

/* conflicts (holidays, travel…): { id, title, start, end } with end inclusive; no date = null.
   Which not-done scheduled tasks sit on a blocked day. */
const confs = () => (state.conflicts || []);
const confsOn = d => confs().filter(c => c.start && c.start <= d && d <= c.end);
const cfSpan = c => fmtShort(c.start) + (c.end !== c.start ? ' – ' + fmtShort(c.end) : '');   // "Nov 3 – Nov 5"
const cfTip = c => `${esc(c.title)} · ${cfSpan(c)}`;
// give overlapping date ranges separate lines (in list order): line number by id, and how many lines
function packLines(list) {
  const line = new Map(), ends = [];
  list.forEach(c => { let k = ends.findIndex(e => e < c.start); if (k < 0) { k = ends.length; ends.push(c.end); } else ends[k] = c.end; line.set(c.id, k); });
  return { line, count: ends.length };
}
function conflictHits() {
  const out = [], cs = confs().filter(c => c.start); if (!cs.length) return out;
  for (const { p, t, path } of allThreads()) for (const k0 of t.tasks) for (const k of k0.multi ? (k0.occ || []).map(o => occView(k0, o)) : [k0]) {
    if (k.done || !k.date) continue;
    for (const c of cs) if (c.start <= k.date && k.date <= c.end) out.push({ kind: 'cf', key: k.id + '@' + c.id + '@' + k.date, p, path, task: k, c });
  }
  return out;
}
const warningsOf = memo(() => [...(ui.orderWarn ? violations() : []), ...(ui.conflictWarn ? conflictHits() : [])]);
const warnings = () => warningsOf(`${ui.orderWarn}${ui.conflictWarn}`);
const stateJSON = memo(() => JSON.stringify(state));
function mutate(fn, quiet) {   // quiet: don't raise warnings for this change
  const before = stateJSON();
  const vBefore = quiet ? null : new Set(warnings().map(v => v.key));
  const dated = ui.keepTimes ? new Map(allThreads().flatMap(x => x.t.tasks.map(k => [k, [k.date, !!planOf(k)]]))) : null;
  fn(); touch();
  allThreads().forEach(x => normalize(x.t)); touch();
  if (dated) { keepTimes(dated); touch(); }
  if (stateJSON() === before) { render(); return false; }
  undoStack.push(before); if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  afterChange(vBefore);
  return true;
}
function afterChange(vBefore) {
  render(); scheduleSave();
  const now = warnings();
  if (!now.length) hideWarn();
  else if (vBefore) { const fresh = now.filter(v => !vBefore.has(v.key)); if (fresh.length) showWarn(fresh); }
}
// (settings aren't part of undo / redo: they stay as they are now)
const keepSettings = (next, cur = state.settings) => { if (cur) next.settings = cur; else delete next.settings; return next; };
function undo() { if (!undoStack.length) return; redoStack.push(stateJSON()); state = keepSettings(JSON.parse(undoStack.pop())); hideWarn(); afterChange(null); }
function redo() { if (!redoStack.length) return; undoStack.push(stateJSON()); state = keepSettings(JSON.parse(redoStack.pop())); afterChange(null); }

/* A task's slot in day view: task.plan = { date, start, dur } (minutes from midnight). It only counts while plan.date
   matches the task's date, so moving a task to another day leaves its old slot dormant (it comes back if the task does). */
const planOf = k => (k.plan && k.plan.date === k.date && Number.isFinite(k.plan.start)) ? k.plan : null;
/* "Keep day-view times" (ui.keepTimes): after a change, a task now on another day keeps its time there. dated = task ->
   [its date, whether its slot counted] before the change. A task coming back from no date takes its last slot, or,
   having none (marking it failed moved its slot to the attempt), its latest failed attempt's. */
function keepTimes(dated) {
  allThreads().forEach(x => x.t.tasks.forEach(k => {
    const b = dated.get(k); if (!b || k.multi || !k.date || k.date === b[0] || planOf(k)) return;   // (a multi-day task's days keep their own times)
    if (b[0] ? b[1] && k.plan && k.plan.date === b[0] : k.plan) k.plan = { ...k.plan, date: k.date };
    else if (!b[0] && !k.plan && k.fails) { const fl = k.fails[k.fails.length - 1]; if (fl.dur) k.plan = { date: k.date, start: fl.start, dur: fl.dur }; }
  }));
}
