'use strict';
/* Every change a user can make to the plan: scheduling, links, adding / moving / deleting projects, threads and
   tasks, archive and restore, conflicts. Each public operation wraps its change in mutate() (one undo step). */
/* ---------- operations ---------- */
// Change a task's date (no undo step of its own; callers wrap it in mutate).
//   normal: the task's whole linked chain moves with it, and (if "Shift later tasks" is on) everything later in the
//           thread shifts by the same amount
//   split (Option held): only this task moves; it's unlinked from its chain first and nothing else shifts
function applyMove(t, i, newDate, split) {
  const ts = t.tasks, task = ts[i], old = task.date;
  if (split) {
    if (ts[i + 1] && ts[i + 1].linkToPrev) ts[i + 1].linkToPrev = null;   // the rest of the chain keeps its dates
    task.linkToPrev = null;
    task.date = newDate;
    return;
  }
  const [s, e] = runOf(t, i);
  if (newDate === null) { for (let k = s; k <= e; k++) ts[k].date = null; return; }
  const off = offsets(t, s, e), base = addDays(newDate, -off[i - s]);
  for (let k = s; k <= e; k++) ts[k].date = addDays(base, off[k - s]);
  if (old === null || !ui.shiftLater || isLoose((findThread(t.id) || {}).p, t)) return;
  const delta = diffDays(newDate, old);
  // shift everything that comes later in this thread: later task chains and later sub-threads (whole subtrees)
  const L = layout(t), from = L.findIndex(x => x.obj === ts[e]);
  let k = from + 1;
  while (k < L.length) {
    if (L[k].kind === 'sub') { shiftSubtree(L[k].obj, delta); k++; continue; }
    const ti = ts.indexOf(L[k].obj), [rs, re] = runOf(t, ti), run = ts.slice(rs, re + 1);
    if (run[0].date && run.some(x => !x.done)) run.forEach(x => x.date = addDays(x.date, delta));
    k += re - ti + 1;
  }
}
// oc: one day of a multi-day task (moveOcc)
function moveTask(id, newDate, split = false, oc = null) {
  if (oc) return moveOcc(id, oc, newDate);
  const f = findTask(id); if (!f) return;
  if (newDate === f.task.date) return;
  mutate(() => applyMove(f.t, f.i, newDate, split));
}
/* ---------- multi-day tasks (see occView, core/model.js) ---------- */
// the task's "Multi-day" switch. On: its date (and day-view slot) becomes its first day; its links are cut. Off: it
// keeps its first day only (done if every day was)
function setMulti(id, on) {
  const f = findTask(id); if (!f || !!f.task.multi === !!on) return;
  mutate(() => {
    const k = f.task;
    if (on) {
      const p = planOf(k);
      k.multi = true; k.occ = k.date ? [{ id: uid(), date: k.date, done: !!k.done, ...(p ? { start: p.start, dur: p.dur } : {}) }] : [];
      delete k.plan;
    } else {
      const o = k.occ[0];
      if (o && o.dur) k.plan = { date: o.date, start: o.start, dur: o.dur };
      delete k.multi; delete k.occ;
    }
  });
}
// a drop from the sidebar onto a day: one more day (none if it's on that day already)
function addOcc(id, date) {
  const f = findTask(id); if (!f || !f.task.multi || !date || f.task.occ.some(o => o.date === date)) return false;
  return mutate(() => { f.task.occ.push({ id: uid(), date, done: false }); occDerive(f.task); });
}
// one of its days to another date, keeping its time (null: that day comes off; onto another of its days: the two
// become one, done if either was)
function moveOcc(id, oc, date) {
  const f = findTask(id), o = f && occOf(f.task, oc); if (!o || o.date === date) return false;
  return mutate(() => {
    const k = f.task, other = date && k.occ.find(x => x.date === date && x !== o);
    if (!date || other) { k.occ = k.occ.filter(x => x !== o); if (other && o.done) other.done = true; }
    else o.date = date;
    occDerive(k);
  });
}
function setOccDone(id, oc, done) {
  const f = findTask(id), o = f && occOf(f.task, oc); if (!o) return false;
  return mutate(() => { o.done = !!done; occDerive(f.task); });
}
// a day's slot in day view: plan = { start, dur } (null: off the timeline); date: on that date instead (moveOcc's rules)
function setOccPlan(id, oc, plan, date) {
  const f = findTask(id), o = f && occOf(f.task, oc); if (!o) return false;
  return mutate(() => {
    const k = f.task, other = date && date !== o.date && k.occ.find(x => x.date === date);
    const at = other || o;
    if (other) { k.occ = k.occ.filter(x => x !== o); if (o.done) other.done = true; }
    else if (date) o.date = date;
    if (plan) { at.start = plan.start; at.dur = plan.dur; } else { delete at.start; delete at.dur; }
    occDerive(k);
  });
}
// done / not done: the task (every day of a multi-day one), or with oc that one day
function setDone(id, done, oc = null) {
  if (oc) return setOccDone(id, oc, done);
  const f = findTask(id); if (f) mutate(() => { f.task.done = !!done; });
}
// a task's slot in day view (null: off the timeline), or with oc one of its days'
function setPlan(id, plan, oc = null) {
  if (oc) return setOccPlan(id, oc, plan);
  const f = findTask(id); if (!f) return;
  mutate(() => { if (plan) f.task.plan = { date: f.task.date, start: plan.start, dur: plan.dur }; else delete f.task.plan; });
}
// a thread's "Ordered tasks" switch (off = unordered: no order warnings, moving a task doesn't shift the others)
function setThreadOrdered(id, on) {
  const f = findThread(id); if (!f) return;
  mutate(() => { if (on) delete f.t.unordered; else f.t.unordered = true; });
}
// the same for a whole project (every thread in it, whatever its own switch says)
function setProjectOrdered(id, on) {
  const p = state.projects.find(x => x.id === id); if (!p) return;
  mutate(() => { if (on) delete p.unordered; else p.unordered = true; });
}
function setLink(id, type) {
  const f = findTask(id); if (!f || f.i === 0) return;
  mutate(() => { f.task.linkToPrev = type || null; });
}
// a task's notes: free text, shown after resting on the task a moment (empty = none)
function setTaskNotes(id, text) {
  const f = findTask(id); if (!f) return;
  const v = String(text ?? '').trim();
  mutate(() => { if (v) f.task.notes = v; else delete f.task.notes; });
}
function delTask(id) {
  const f = findTask(id); if (!f) return;
  mutate(() => detachTask(f));
}
// add tasks at a spot in a thread ({refId, side}; no refId = the very end).
// Inserting inside a linked chain links the new tasks same-day to the task above, keeping the chain intact.
function addTasks(tid, titles, spot) {
  const f = findThread(tid); if (!f) return null;
  titles = titles.map(s => s.trim()).filter(Boolean); if (!titles.length) return null;
  const news = titles.map(title => ({ id: uid(), title, date: null, done: false, linkToPrev: null }));
  if (spot && inserting) inserting = { tid, refId: news[news.length - 1].id, side: 'after' };
  else { focusAdd = tid; addOpen = tid; }
  mutate(() => {
    const t = f.t, L = layout(t), at = layoutIndex(L, spot && spot.refId, spot && spot.side);
    if (L[at] && L[at].kind === 'task' && L[at].obj.linkToPrev) news.forEach(n => n.linkToPrev = 'sameDay');
    L.splice(at, 0, ...news.map(o => ({ kind: 'task', obj: o })));
    writeLayout(t, L);
  });
}
function addProject() {
  const id = uid();
  mutate(() => state.projects.push({ id, name: 'New project', threads: [] }));
  startRename('p', id, null, true);
}
function addThread(pid) {
  const p = state.projects.find(x => x.id === pid); if (!p) return;
  const id = uid(); ui.collapsed[pid] = false; saveUI();
  const color = nextColor();
  mutate(() => p.threads.push({ id, name: 'New thread', color, tasks: [], threads: [] }));
  startRename('t', id, null, true);
}
function addSubThread(tid) {
  const f = findThread(tid); if (!f) return;
  const id = uid(); ui.collapsed[tid] = false; saveUI();
  mutate(() => { const L = layout(f.t); L.push({ kind: 'sub', obj: { id, name: 'New sub-thread', color: null, tasks: [], threads: [] } }); writeLayout(f.t, L); });
  startRename('t', id, null, true);
}
// detach a task from its thread, repairing the link of the task that followed it
function detachTask(f) {
  const ts = f.t.tasks, nx = ts[f.i + 1], a = f.task.linkToPrev;
  if (nx && nx.linkToPrev) nx.linkToPrev = a ? (a === 'nextDay' || nx.linkToPrev === 'nextDay' ? 'nextDay' : 'sameDay') : null;
  writeLayout(f.t, layout(f.t).filter(x => x.obj !== f.task));
}
// ids that move when task `id` is dragged: its whole linked chain, or just itself with Option
function movingIds(id, single) {
  const f = findTask(id); if (!f) return [];
  if (single) return [id];
  const [s, e] = runOf(f.t, f.i); return f.t.tasks.slice(s, e + 1).map(x => x.id);
}
/* A drop spot: { tid, refId, side } = in thread tid, before/after the task or sub-thread refId (no refId = at the end);
   or { pid, refId, side } = among a project's top-level threads. */
// the tasks on either side of a drop spot in its thread (null: none, or a sub-thread there)
function spotNeighbours(t, spot) {
  const L = layout(t), at = layoutIndex(L, spot.refId, spot.side), tk = x => x && x.kind === 'task' ? x.obj : null;
  return { prev: tk(L[at - 1]), next: tk(L[at]) };
}
/* inChain drops (the sidebar): does dropping task `id` at `spot` move just that task rather than its whole chain?
   Yes with Option, for a task with no links, and for a spot inside its own chain or at an edge of its own same-day
   group (moving it around within that group). Otherwise the whole chain moves. */
function dropSingle(id, split, spot) {
  if (split) return true;
  const f = findTask(id); if (!f) return true;
  const [cs, ce] = runOf(f.t, f.i); if (cs === ce) return true;
  if (spot.tid !== f.t.id) return false;
  const ts = f.t.tasks, { prev, next } = spotNeighbours(f.t, spot), pi = ts.indexOf(prev), ni = ts.indexOf(next), [gs, ge] = dayRunOf(f.t, f.i);
  return (pi >= cs && ni >= 0 && ni <= ce) || (pi >= 0 && pi === ge) || (ni >= 0 && ni === gs);
}
function isNoopTasks(id, single, spot, inChain = false) {
  const f = findTask(id); if (!f || f.t.id !== spot.tid) return false;
  const ids = movingIds(id, inChain ? dropSingle(id, single, spot) : single), L = layout(f.t);
  const ms = L.findIndex(x => x.obj.id === ids[0]), me = L.findIndex(x => x.obj.id === ids[ids.length - 1]);
  const at = layoutIndex(L, spot.refId, spot.side);
  return at >= ms && at <= me + 1;
}
function isNoopThread(id, spot) {
  const f = findThread(id); if (!f) return true;
  if (spot.pid) {
    if (f.parent || f.p.id !== spot.pid) return false;
    const a = f.p.threads, m = a.indexOf(f.t);
    const at = spot.refId ? a.findIndex(x => x.id === spot.refId) + (spot.side === 'after' ? 1 : 0) : a.length;
    return at === m || at === m + 1;
  }
  if (!f.parent || f.parent.id !== spot.tid) return false;
  const L = layout(f.parent), m = L.findIndex(x => x.obj === f.t), at = layoutIndex(L, spot.refId, spot.side);
  return at === m || at === m + 1;
}
/* move task `id` (with its linked chain unless `single`) to a drop spot.
   inChain (the sidebar): the spot may be inside a linked chain (see dropSingle for what moves). Dropped into a same-day
   group, the task joins it (same day). Dropped between two next-day-linked tasks, it unlinks them (it sits between
   them on its own). Moved within its own same-day group, the group keeps its links and its place in the chain. */
function moveTasksTo(id, single, spot, inChain = false) {
  const f = findTask(id), g = findThread(spot.tid); if (!f || !g) return;
  const split = single;
  if (inChain) single = dropSingle(id, split, spot);
  if (spot.refId && movingIds(id, single).includes(spot.refId)) return;
  if (isNoopTasks(id, single, spot)) return;
  ui.collapsed[spot.tid] = false; saveUI();
  // the rest of the task's own same-day group (it may be moving around inside it)
  const grp = new Set();
  if (inChain && single && !split) { const [gs, ge] = dayRunOf(f.t, f.i); f.t.tasks.slice(gs, ge + 1).forEach(k => { if (k !== f.task) grp.add(k); }); }
  mutate(() => {
    let moved;
    if (single) { detachTask(f); moved = [f.task]; }
    else {
      const [s, e] = runOf(f.t, f.i); moved = f.t.tasks.slice(s, e + 1);
      writeLayout(f.t, layout(f.t).filter(x => !moved.includes(x.obj)));
    }
    moved[0].linkToPrev = null;
    const { prev, next } = inChain ? spotNeighbours(g.t, spot) : {};
    const L = layout(g.t);
    L.splice(layoutIndex(L, spot.refId, spot.side), 0, ...moved.map(o => ({ kind: 'task', obj: o })));
    writeLayout(g.t, L);
    if (!inChain || !next && !grp.has(prev)) return;
    const gap = prev && next ? next.linkToPrev : null;
    if (grp.has(next)) { moved[0].linkToPrev = gap; next.linkToPrev = 'sameDay'; }        // first in its own group
    else if (grp.has(prev)) moved[0].linkToPrev = 'sameDay';                             // last in its own group
    else if (gap === 'sameDay') moved[0].linkToPrev = 'sameDay';                         // joins that same-day group
    else if (gap === 'nextDay') next.linkToPrev = null;                                  // splits that next-day link
  });
}
// move a thread to a drop spot (inside a thread, or top level of a project)
function moveThreadTo(id, spot) {
  const f = findThread(id); if (!f) return;
  if (spot.tid && inSubtree(f.t, spot.tid)) return;
  if (isNoopThread(id, spot)) return;
  const c = colorOf(f.t);
  ui.collapsed[spot.tid || spot.pid] = false; saveUI();
  mutate(() => {
    if (f.parent) writeLayout(f.parent, layout(f.parent).filter(x => x.obj !== f.t));
    else f.p.threads.splice(f.p.threads.indexOf(f.t), 1);
    if (spot.pid) {
      const p = state.projects.find(x => x.id === spot.pid), a = p.threads;
      const at = spot.refId ? a.findIndex(x => x.id === spot.refId) + (spot.side === 'after' ? 1 : 0) : a.length;
      a.splice(at < 0 ? a.length : at, 0, f.t);
      delete f.t.afterTask;
      if (f.parent) f.t.color = f.t.color || c;          // becoming top-level: keep the color it was showing
    } else {
      const g = findThread(spot.tid), L = layout(g.t);
      L.splice(layoutIndex(L, spot.refId, spot.side), 0, { kind: 'sub', obj: f.t });
      writeLayout(g.t, L);
      if (g.t !== f.parent) f.t.color = null;            // new parent: take a shade of its color
    }
  });
}
/* ---------- several tasks at once (a selection in the sidebar) ----------
   Each operation is one undo step. Tasks are handled in sidebar order (taskRank), so an earlier task's move (and the
   shifting of later tasks it causes) happens before a later task's. */
// task id -> its position in sidebar display order (projects, threads and sub-threads, interleaved as shown)
const taskRank = memo(() => {
  const m = new Map(), walk = t => layout(t).forEach(x => x.kind === 'task' ? m.set(x.obj.id, m.size) : walk(x.obj));
  state.projects.forEach(p => p.threads.forEach(walk));
  return m;
});
// the ids that still exist, once each, in sidebar order
const inOrder = ids => { const r = taskRank(); return [...new Set(ids)].filter(id => r.has(id)).sort((a, b) => r.get(a) - r.get(b)); };
// ids that move when several tasks are dragged together: with their linked chains, or (single) just those tasks
function movingMany(ids, single) {
  if (single) return inOrder(ids);
  return inOrder(ids.flatMap(id => movingIds(id, false)));
}
// give every task the date `date` (null = unschedule). Normally each one moves as a drag would: its linked chain moves
// with it (a chain with several of the tasks in it is placed by its first one) and later tasks in the thread shift.
// split (Option): only these tasks move; links between them are kept, links to other tasks are cut, nothing shifts.
function dateTasks(ids, date, split = false) {
  const list = inOrder(ids); if (!list.length) return false;
  const chosen = new Set(list);
  return mutate(() => {
    const placed = new Set();
    for (const id of list) {
      const f = findTask(id);   // (moving dates leaves every task where it is, so the index stays valid in here)
      if (split) {
        const ts = f.t.tasks, i = f.i, nx = ts[i + 1];
        if (nx && nx.linkToPrev && !chosen.has(nx.id)) nx.linkToPrev = null;
        if (f.task.linkToPrev && !chosen.has(ts[i - 1].id)) f.task.linkToPrev = null;
        f.task.date = date;      // (a run of linked chosen tasks: normalize spaces the rest from its first)
        continue;
      }
      if (placed.has(id)) continue;
      const [s, e] = runOf(f.t, f.i); f.t.tasks.slice(s, e + 1).forEach(k => placed.add(k.id));
      if (f.task.date !== date) applyMove(f.t, f.i, date, false);
    }
  });
}
// link the tasks to each other (same day / day after each one before), thread by thread: in each thread with two or
// more of them, the rest are moved up to sit right after the first one, in order. Returns how many threads were linked.
function linkTasks(ids, type) {
  const by = new Map();
  for (const id of inOrder(ids)) { const f = findTask(id); if (!by.has(f.t)) by.set(f.t, []); by.get(f.t).push(f.task); }
  const groups = [...by].filter(([, ks]) => ks.length > 1); if (!groups.length) return 0;
  mutate(() => {
    for (const [t, ks] of groups) {
      const [first, ...rest] = ks;
      rest.forEach(k => detachTask({ t, i: t.tasks.indexOf(k), task: k }));   // (repairs the links around each one)
      const L = layout(t);
      L.splice(L.findIndex(x => x.obj === first) + 1, 0, ...rest.map(o => ({ kind: 'task', obj: o })));
      writeLayout(t, L);
      rest.forEach(k => k.linkToPrev = type);
    }
  });
  return groups.length;
}
// each task's own link to the task before it is removed ("Not linked")
function unlinkTasks(ids) {
  const fs = inOrder(ids).map(findTask);
  return mutate(() => fs.forEach(f => { f.task.linkToPrev = null; }));
}
function setTasksDone(ids, done) {
  const fs = inOrder(ids).map(findTask);
  return mutate(() => fs.forEach(f => { f.task.done = !!done; }));
}
/* ---------- failed attempts ----------
   Marking a task failed files its current date (and day-view slot) under task.fails and unschedules the task, so it
   can be rescheduled while the failed attempt keeps its place on the calendar, day view and Timeline. Links to tasks
   that aren't failing with it are cut (they keep their dates); links among the failed ones stay, so a failed chain is
   rescheduled as one. The attempt remembers what unfailTask needs to undo it (done, cut links). Undated tasks can't
   fail. Returns { failed, laterDone, later, relink } for the follow-up prompt (markFailed, ui/sidebar.js), or null:
     laterDone / later = per thread, the done / not-done scheduled tasks after its last failed one (in display order,
                         sub-threads after it included; ordered threads only): offered to failLater / unscheduleLater
     relink = [[id, link, failedId]]: links cut from a failed task to the task after it, put back by those two when
              both end up undated */
// (inside mutate) fail these task entries; links to tasks not in the set are cut, the forward ones noted in relink
function failInto(fs, relink) {
  const chosen = new Set(fs.map(f => f.task.id));
  fs.forEach(f => {
    const ts = f.t.tasks, i = ts.indexOf(f.task), k = f.task, nx = ts[i + 1], p = planOf(k);
    const fl = { id: uid(), date: k.date }; if (p) { fl.start = p.start; fl.dur = p.dur; }
    if (k.done) fl.done = true;
    // joined: same-day linked to the task before it, which fails too - with it, or earlier (failLater: the link was
    // cut then, and is in relink) - so the two attempts stay one group on the calendar (dayFailRuns). Its attempt's
    // id: that's its latest, made just now (tasks fail in order) or by the failTasks before.
    const pv = ts[i - 1], pf = pv && pv.fails && pv.fails[pv.fails.length - 1];
    if (pf && pf.date === k.date && ((k.linkToPrev === 'sameDay' && chosen.has(pv.id))
      || relink.some(([id, l, from]) => id === k.id && l === 'sameDay' && from === pv.id))) fl.joined = pf.id;
    if (k.linkToPrev && !chosen.has(ts[i - 1].id)) { fl.prev = k.linkToPrev; k.linkToPrev = null; }
    if (nx && nx.linkToPrev && !chosen.has(nx.id)) { fl.next = nx.linkToPrev; relink.push([nx.id, nx.linkToPrev, k.id]); nx.linkToPrev = null; }
    k.fails = (k.fails || []).concat(fl);
    k.date = null; k.done = false; delete k.plan;
  });
}
// (inside mutate) put back cut links whose two tasks are both undated now
function relinkUndated(relink) {
  relink.forEach(([id, link, from]) => {
    const f = findTask(id); if (!f || f.i === 0 || f.task.linkToPrev) return;
    const pv = f.t.tasks[f.i - 1]; if (pv.id === from && !pv.date && !f.task.date) f.task.linkToPrev = link;
  });
}
function failTasks(ids) {
  const fs = inOrder(ids).map(findTask).filter(f => f.task.date && !f.task.multi); if (!fs.length) return null;   // (multi-day tasks can't fail)
  const chosen = new Set(fs.map(f => f.task.id)), relink = [];
  mutate(() => failInto(fs, relink), true);
  // the last failed task in each thread, and what comes after it there
  const last = new Map(); fs.forEach(f => last.set(f.t, f.task));
  const later = [], seen = new Set(), add = k => { if (k.date && !chosen.has(k.id) && !seen.has(k.id)) { seen.add(k.id); later.push(k); } };
  last.forEach((k, t) => {
    if (isLoose(findThread(t.id).p, t)) return;
    const L = layout(t); L.slice(L.findIndex(x => x.obj === k) + 1).forEach(x => x.kind === 'task' ? add(x.obj) : subtreeTasks(x.obj).forEach(add));
  });
  return { failed: fs.map(f => f.task.id), laterDone: inOrder(later.filter(k => k.done).map(k => k.id)),
    later: inOrder(later.filter(k => !k.done).map(k => k.id)), relink };
}
// follow-ups: mark the later done tasks failed too (one undo step) ...
function failLater(ids, relink = []) {
  const fs = inOrder(ids).map(findTask).filter(f => f.task.date && !f.task.multi); if (!fs.length) return false;
  return mutate(() => { failInto(fs, relink); relinkUndated(relink); }, true);
}
// ... and unschedule the later not-done ones (each on its own: links to tasks keeping their dates are cut)
function unscheduleLater(ids, relink = []) {
  const fs = inOrder(ids).map(findTask).filter(f => f.task.date && !f.task.done); if (!fs.length) return false;
  return mutate(() => {
    fs.forEach(f => { f.task.date = null; });
    fs.forEach(f => {
      const ts = f.t.tasks, i = ts.indexOf(f.task), nx = ts[i + 1];
      if (f.task.linkToPrev && ts[i - 1].date) f.task.linkToPrev = null;
      if (nx && nx.linkToPrev && nx.date) nx.linkToPrev = null;
    });
    relinkUndated(relink);
  });
}
/* undo a task's latest failed attempt: the task goes back to that date (and time slot, and done if it was), and the
   attempt is gone. Tasks linked to it that failed with it come back with it. A link that was cut comes back if the
   task on the other side still sits where the link puts it. */
function unfailTask(id) {
  const f = findTask(id); if (!f || !f.task.fails) return;
  const [s, e] = runOf(f.t, f.i), ts = f.t.tasks, ks = ts.slice(s, e + 1).filter(k => k.fails);
  mutate(() => ks.forEach(k => {
    const fl = k.fails[k.fails.length - 1], i = ts.indexOf(k), pv = ts[i - 1], nx = ts[i + 1];
    k.fails = k.fails.slice(0, -1); if (!k.fails.length) delete k.fails;
    k.date = fl.date; k.done = !!fl.done;
    if (fl.dur) k.plan = { date: fl.date, start: fl.start, dur: fl.dur }; else delete k.plan;
    if (fl.prev && pv && !k.linkToPrev && pv.date === addDays(fl.date, fl.prev === 'nextDay' ? -1 : 0)) k.linkToPrev = fl.prev;
    if (fl.next && nx && !nx.linkToPrev && nx.date === addDays(fl.date, fl.next === 'nextDay' ? 1 : 0)) nx.linkToPrev = fl.next;
  }));
}
// take a failed attempt off the record (it no longer shows anywhere or counts as an attempt)
function removeFail(fid) {
  const e = findFail(fid); if (!e) return;
  mutate(() => { e.k.fails = e.k.fails.filter(x => x.id !== fid); if (!e.k.fails.length) delete e.k.fails; });
}
function archiveTasks(ids) {
  const fs = inOrder(ids).map(findTask); if (!fs.length) return;
  mutate(() => fs.forEach(f => {
    const from = { pid: f.p.id, tid: f.t.id, path: [f.p.name, ...f.path], ...neighbours(layout(f.t), f.task) };
    detachTask({ ...f, i: f.t.tasks.indexOf(f.task) });
    archiveEntry('task', { ...f.task, linkToPrev: null }, from);
  }), true);
  toast(`Archived ${plural(fs.length, 'task')}`, 4500);
}
function delTasks(ids) {
  const fs = inOrder(ids).map(findTask); if (!fs.length) return false;
  if (fs.length > 1 && ui.confirmDelete && !confirm(`Delete ${plural(fs.length, 'task')}?`)) return false;
  mutate(() => fs.forEach(f => detachTask({ ...f, i: f.t.tasks.indexOf(f.task) })));
  if (fs.length > 1 && !ui.confirmDelete) toast(`Deleted ${plural(fs.length, 'task')}`);
  return true;
}
// move several tasks (with their chains unless `single`) to a drop spot in the sidebar, in sidebar order. Links
// between tasks that move together and sat next to each other are kept; any other link is cut.
function moveManyTo(ids, single, spot) {
  const g = findThread(spot.tid); if (!g) return;
  const moving = movingMany(ids, single).map(findTask); if (!moving.length) return;
  if (spot.refId && moving.some(f => f.task.id === spot.refId)) return;
  const keep = moving.map((f, j) => !!f.task.linkToPrev && j > 0 && moving[j - 1].t === f.t && moving[j - 1].i === f.i - 1 ? f.task.linkToPrev : null);
  ui.collapsed[spot.tid] = false; saveUI();
  mutate(() => {
    moving.forEach(f => detachTask({ ...f, i: f.t.tasks.indexOf(f.task) }));
    const L = layout(g.t);
    L.splice(layoutIndex(L, spot.refId, spot.side), 0, ...moving.map(f => ({ kind: 'task', obj: f.task })));
    writeLayout(g.t, L);
    moving.forEach((f, j) => { f.task.linkToPrev = keep[j]; });
  });
}

/* ---------- duplicating ----------
   A copy goes right after the original (a task: after its linked chain). It's a fresh start: the same names, notes and
   structure (sub-threads where they sat, links between its tasks, Ordered tasks, Multi-day), with nothing dated or
   done and no failed attempts. A copied thread or project is named "… (copy)"; a top-level thread gets a color of its
   own. Each returns the copy's id. */
function copyTask(k, keepLink) {
  const c = { id: uid(), title: k.title, date: null, done: false, linkToPrev: keepLink ? k.linkToPrev || null : null };
  if (k.notes) c.notes = k.notes;
  if (k.multi) { c.multi = true; c.occ = []; }
  return c;
}
function copyThread(t) {
  const ids = new Map(), c = { id: uid(), name: t.name, color: t.color || null, tasks: t.tasks.map(k => { const n = copyTask(k, true); ids.set(k.id, n.id); return n; }), threads: [] };
  if (t.unordered) c.unordered = true;
  c.threads = t.threads.map(s => ({ ...copyThread(s), afterTask: s.afterTask ? ids.get(s.afterTask) || null : null }));
  return c;
}
function dupTask(id) {
  const f = findTask(id); if (!f) return null;
  const c = copyTask(f.task);
  mutate(() => {
    const L = layout(f.t), end = f.t.tasks[runOf(f.t, f.i)[1]];
    L.splice(L.findIndex(x => x.obj === end) + 1, 0, { kind: 'task', obj: c });
    writeLayout(f.t, L);
  });
  return c.id;
}
function dupThread(id) {
  const f = findThread(id); if (!f) return null;
  const c = copyThread(f.t); c.name += ' (copy)';
  if (!f.parent) c.color = nextColor();
  mutate(() => {
    if (f.parent) { const L = layout(f.parent); L.splice(L.findIndex(x => x.obj === f.t) + 1, 0, { kind: 'sub', obj: c }); writeLayout(f.parent, L); }
    else f.p.threads.splice(f.p.threads.indexOf(f.t) + 1, 0, c);
  });
  return c.id;
}
function dupProject(id) {
  const p = state.projects.find(x => x.id === id); if (!p) return null;
  const c = { id: uid(), name: p.name + ' (copy)', threads: p.threads.map(copyThread) };
  if (p.unordered) c.unordered = true;
  mutate(() => state.projects.splice(state.projects.indexOf(p) + 1, 0, c));
  return c.id;
}

function delProject(id) {
  const p = state.projects.find(x => x.id === id); if (!p) return;
  const n = p.threads.reduce((a, t) => a + subtreeTasks(t).length, 0);
  if (n && ui.confirmDelete && !confirm(`Delete project "${p.name}" and its ${plural(n, 'task')}?`)) return;
  mutate(() => state.projects.splice(state.projects.indexOf(p), 1));
  if (n && !ui.confirmDelete) toast(`Deleted project “${p.name}”`);
}
function moveProject(id, dir) {
  const i = state.projects.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= state.projects.length) return;
  mutate(() => { const a = state.projects; [a[i], a[j]] = [a[j], a[i]]; });
}
function delThread(id) {
  const f = findThread(id); if (!f) return;
  const n = subtreeTasks(f.t).length, subs = f.t.threads.length;
  if ((n || subs) && ui.confirmDelete && !confirm(`Delete thread "${f.t.name}"${subs ? ', its sub-threads' : ''} and ${plural(n, 'task')}?`)) return;
  mutate(() => f.siblings.splice(f.siblings.indexOf(f.t), 1));
  if ((n || subs) && !ui.confirmDelete) toast(`Deleted thread “${f.t.name}”`);
}
/* ---------- archive ----------
   Archiving takes a project, thread (with its sub-threads) or task out of the planner and files it in
   state.archive, newest first: { id, kind, at (date archived), item (the thing itself, untouched), from }.
   `from` remembers where it was (project, parent thread, the items next to it, the names along the way), so
   Restore can put it back in the same place. Archived things don't show anywhere else and don't take part in
   scheduling (shifting later tasks, links, order warnings). Archive / restore / delete are all undoable. */
function archiveEntry(kind, item, from) { state.archive = state.archive || []; state.archive.unshift({ id: uid(), kind, at: todayISO(), item, from }); }
// ids of the items just before and after `obj` in a list of {obj} (a thread's layout, or a project's threads)
function neighbours(list, obj) { const i = list.findIndex(x => (x.obj || x) === obj); return { prevId: i > 0 ? (list[i - 1].obj || list[i - 1]).id : null, nextId: i >= 0 && i + 1 < list.length ? (list[i + 1].obj || list[i + 1]).id : null }; }
function archivedToast(name) { toast(`Archived “${name}”`, 4500); }
function archiveTask(id) {
  const f = findTask(id); if (!f) return;
  mutate(() => {
    const from = { pid: f.p.id, tid: f.t.id, path: [f.p.name, ...f.path], ...neighbours(layout(f.t), f.task) };
    detachTask(f);                                       // repairs the link of the task that followed it
    archiveEntry('task', { ...f.task, linkToPrev: null }, from);
  }, true);
  archivedToast(f.task.title);
}
function archiveThread(id) {
  const f = findThread(id); if (!f) return;
  mutate(() => {
    const from = { pid: f.p.id, parentTid: f.parent ? f.parent.id : null, path: [f.p.name, ...f.path.slice(0, -1)], color: colorOf(f.t),
      ...(f.parent ? neighbours(layout(f.parent), f.t) : neighbours(f.p.threads, f.t)) };
    if (f.parent) writeLayout(f.parent, layout(f.parent).filter(x => x.obj !== f.t));
    else f.p.threads.splice(f.p.threads.indexOf(f.t), 1);
    archiveEntry('thread', f.t, from);
  }, true);
  archivedToast(f.t.name);
}
function archiveProject(id) {
  const p = state.projects.find(x => x.id === id); if (!p) return;
  mutate(() => {
    const from = { index: state.projects.indexOf(p), path: [], ...neighbours(state.projects, p) };
    state.projects.splice(state.projects.indexOf(p), 1);
    archiveEntry('project', p, from);
  }, true);
  archivedToast(p.name);
}
// where an archived entry would go back to, or why it can't (its project / thread is gone or archived itself)
function restoreTarget(e) {
  if (e.kind === 'project') return { ok: true };
  const p = state.projects.find(x => x.id === e.from.pid);
  if (e.kind === 'task') {
    const t = findThread(e.from.tid);
    return t ? { ok: true, t: t.t } : { ok: false, why: `Parent thread “${e.from.path[e.from.path.length - 1]}” was archived or deleted. Restore that first.` };
  }
  if (e.from.parentTid) {
    const t = findThread(e.from.parentTid);
    if (t) return { ok: true, t: t.t };
    if (p) return { ok: true, p, note: 'as a top-level thread (its parent thread isn’t in the planner)' };   // (note: not shown in the toast)
  } else if (p) return { ok: true, p };
  return { ok: false, why: `Parent project “${e.from.path[0]}” was archived or deleted. Restore that first.` };
}
function restoreEntry(entryId) {
  const e = (state.archive || []).find(x => x.id === entryId); if (!e) return;
  const tg = restoreTarget(e); if (!tg.ok) return;
  mutate(() => {
    state.archive.splice(state.archive.indexOf(e), 1);
    const at = (list, idOf) => {   // insertion index: after the old neighbour above, else before the one below, else the end
      let i = e.from.prevId ? list.findIndex(x => idOf(x) === e.from.prevId) : -1;
      if (i >= 0) return i + 1;
      i = e.from.nextId ? list.findIndex(x => idOf(x) === e.from.nextId) : -1;
      return i >= 0 ? i : (e.kind === 'project' && e.from.index != null ? Math.min(e.from.index, list.length) : list.length);
    };
    if (e.kind === 'project') { state.projects.splice(at(state.projects, x => x.id), 0, e.item); return; }
    if (tg.t) {
      const L = layout(tg.t);
      L.splice(at(L, x => x.obj.id), 0, { kind: e.kind === 'task' ? 'task' : 'sub', obj: e.kind === 'task' ? { ...e.item, linkToPrev: null } : e.item });
      writeLayout(tg.t, L);
    } else {
      if (!e.item.color) e.item.color = e.from.color || nextColor();   // a top-level thread needs its own color
      tg.p.threads.splice(at(tg.p.threads, x => x.id), 0, e.item);
    }
  });
  const name = e.kind === 'task' ? e.item.title : e.item.name;
  toast(`Restored “${name}”.`);
}
function deleteEntry(entryId) {
  const e = (state.archive || []).find(x => x.id === entryId); if (!e) return;
  const name = e.kind === 'task' ? e.item.title : e.item.name;
  if (ui.confirmDelete && !confirm(`Permanently delete “${name}” from the archive?`)) return;
  mutate(() => state.archive.splice(state.archive.indexOf(e), 1));
}

/* ---------- conflicts ---------- */
function delConflict(id) { mutate(() => { state.conflicts = confs().filter(c => c.id !== id); }); }
// set a conflict's dates; moving the start keeps its length, an end before the start pulls the start back with it
function setConflictDates(id, start, end) {
  const c = confs().find(x => x.id === id); if (!c) return;
  mutate(() => {
    if (start === null) { c.start = c.end = null; return; }
    c.start = start; c.end = end && end >= start ? end : start;
  });
}

