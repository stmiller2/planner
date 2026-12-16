'use strict';
/* The sidebar: projects › threads › tasks (renderTree / renderThread / renderTaskRow), the link menu, typing new
   tasks (end-of-thread box, click-between-items insert line, multi-line paste), and drag & drop inside the sidebar
   (reorder tasks / threads, move between threads, drop a calendar chip here to unschedule it), and selecting several
   tasks (a click, Shift-click for a range) with the bar of actions for them at the bottom. The Conflicts section at the bottom
   of the sidebar is in conflicts.js. */
// "Collapse completed tasks" (Settings): ids of tasks in a "+ N completed" run that was clicked open (until reload)
const drOpen = new Set();
// a task's row in the sidebar, or the "+ N completed" line it's folded into
const taskEl = id => $(`.task[data-id="${id}"]`) || $(`#tree .drun[data-has~="${id}"]`);
function reveal(id) {
  const f = findTask(id); if (!f) return;
  drOpen.add(id);
  if (!ui.sbw) setSbw(ui.sbwLast || 330);
  ui.collapsed[f.p.id] = false;
  for (let x = f; x; x = x.parent ? findThread(x.parent.id) : null) ui.collapsed[x.t.id] = false;
  saveUI(); render();
  const row = $(`.task[data-id="${id}"]`); if (!row) return;
  row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}

function renderTree() {
  const tree = $('#tree'), na = (state.archive || []).length + pastConfs().length;
  $('#archBtn').textContent = na ? `Archive · ${na}` : 'Archive';
  for (const id of sel) if (!findTask(id)) sel.delete(id);   // (deleted, archived, or gone with an undo)
  renderSelBar();
  if (MOBILE) return mTree();   // (mobile: its own tree, folded and unfolded by tapping rows: mobile.js)
  if (!state.projects.length) { tree.innerHTML = `<div class="empty">No projects yet</div>` + renderConflicts(); return; }
  // keep any half-typed text in an open new-task box across re-renders
  const keep = {}; $$('.add', tree).forEach(i => { if (i.value) keep[(i.classList.contains('ins') ? 'ins:' : 'end:') + i.dataset.tid] = i.value; });
  tree.innerHTML = state.projects.map((p, pi) => {
    const pc = ui.collapsed[p.id], pk = p.threads.flatMap(subtreeTasks), pDone = pk.length > 0 && pk.every(k => k.done);   // fully completed: muted name
    return `<section class="proj" data-pid="${p.id}">
      <div class="prow ${pDone ? 'alldone' : ''}" data-pdrop="${p.id}">
        <button class="tw" data-act="toggle" data-id="${p.id}">${pc ? '▶' : '▼'}</button>
        <span class="pname" data-act="rename-p" data-id="${p.id}">${esc(p.name)}</span>
        <span class="acts">
          <button class="mini" data-act="add-thread" data-id="${p.id}">+ thread</button>
          ${pi > 0 ? `<button class="ic" data-act="p-up" data-id="${p.id}" title="Move up">${ICON.up}</button>` : ''}
          ${pi < state.projects.length - 1 ? `<button class="ic" data-act="p-down" data-id="${p.id}" title="Move down">${ICON.down}</button>` : ''}
          <button class="ic" data-act="pmenu" data-id="${p.id}" title="Project settings">${ICON.gear}</button>
        </span>
      </div>
      ${pc ? '' : `<div class="threads">${p.threads.map(t => renderThread(p, t, false)).join('') || `<div class="empty small">No threads yet</div>`}</div>`}
    </section>`;
  }).join('') + renderConflicts();
  $$('.add', tree).forEach(i => { const v = keep[(i.classList.contains('ins') ? 'ins:' : 'end:') + i.dataset.tid]; if (v) i.value = v; });
  if (inserting) { const inp = $('.add.ins'); if (inp) inp.focus(); else inserting = null; }
  else if (focusAdd) { const inp = $(`.add[data-tid="${focusAdd}"]:not(.ins)`); if (inp) inp.focus(); }
  focusAdd = null;
  if (cfAdding) syncConflictForm();
}
function renderThread(p, t, isSub) {
  const tc = ui.collapsed[t.id], c = colorOf(t);
  const all = subtreeTasks(t);
  const uns = all.filter(x => !x.date && !x.done).length, done = all.filter(x => x.done).length;
  const allDone = all.length > 0 && done === all.length;   // fully completed (sub-threads included): muted dot
  let body = '';
  if (!tc) {
    const L = layout(t); let i = 0;
    const insAt = inserting && inserting.tid === t.id ? layoutIndex(L, inserting.refId, inserting.side) : -1;
    const insBox = () => `<input class="add ins" data-tid="${t.id}" placeholder="New task">`;
    // collapse completed tasks: runs of 2+ done tasks in a row (no sub-thread between) fold into one line, unless the
    // whole thread is done. layout index where a run starts -> index just past it
    const runs = new Map();
    if (ui.collapseDone && !allDone) for (let a = 0; a < L.length;) {
      if (L[a].kind !== 'task' || !L[a].obj.done) { a++; continue; }
      let b = a; while (b < L.length && L[b].kind === 'task' && L[b].obj.done) b++;
      if (b - a >= 2) runs.set(a, b);
      a = b;
    }
    while (i < L.length) {
      if (i === insAt) body += insBox();
      const end = runs.get(i);
      if (end) {   // the run's line; clicked open, its tasks follow as usual
        const ks = L.slice(i, end).map(x => x.obj), open = ks.some(k => drOpen.has(k.id));
        body += doneRunLine(t, ks, open, isLoose(p, t));
        if (!open) { if (insAt > i && insAt < end) body += insBox(); i = end; continue; }
      }
      if (L[i].kind === 'task') { const k = L[i].obj; body += renderTaskRow(t, k, t.tasks.indexOf(k), isLoose(p, t)); i++; }
      else {                       // consecutive sub-threads = one parallel block
        let blk = ''; do { blk += renderThread(p, L[i].obj, true); i++; } while (i < L.length && L[i].kind === 'sub' && i !== insAt);
        body += `<div class="subs">${blk}</div>`;
      }
    }
    if (insAt === L.length) body += insBox();
    const empty = !L.length;
    if (empty || addOpen === t.id) body += `<input class="add${empty && addOpen !== t.id ? ' idle' : ''}" data-tid="${t.id}" placeholder="${empty && addOpen !== t.id ? '+ Add task' : 'New task'}">`;
  }
  return `<div class="thread" data-tid="${t.id}" style="--c:${esc(c)}">
    <div class="trow ${allDone ? 'alldone' : ''}" draggable="true" data-tdrag="${t.id}">
      <button class="tw" data-act="toggle" data-id="${t.id}">${tc ? '▶' : '▼'}</button>
      <label class="dot"><input type="color" value="${esc(c)}" data-act="color" data-id="${t.id}"></label>
      <span class="tname" data-act="rename-t" data-id="${t.id}">${esc(t.name)}</span>
      ${uns ? `<span class="meta">${uns} unsched.</span>` : ''}
      <span class="acts">
        <button class="mini" data-act="add-task" data-id="${t.id}">+ task</button>
        ${isSub && t.color ? `<button class="mini" data-act="color-reset" data-id="${t.id}">auto color</button>` : ''}
        <button class="ic" data-act="tmenu" data-id="${t.id}" title="Thread settings">${ICON.gear}</button>
      </span>
    </div>
    ${tc ? '' : `<div class="tasks">${body}</div>`}
  </div>`;
}
// "+ N completed" (or, opened, "− N completed" above those tasks). A linked chain crossing into the run carries its
// bar and number box into the line, fading out (top half: link from the task above; bottom half: link to the task
// below); above an opened run the line sits inside that link, so it carries straight through. (Classes u-s / u-n /
// d-s / d-n: plain "dn" would pick up the calendar's day-number style, .dn in calendar.css.)
function doneRunLine(t, ks, open, loose) {
  const a = t.tasks.indexOf(ks[0]), b = t.tasks.indexOf(ks[ks.length - 1]), nx = t.tasks[b + 1];
  const up = a > 0 ? ks[0].linkToPrev : null, dn = open ? up : nx && nx.linkToPrev;
  const k = { sameDay: 's', nextDay: 'n' };
  const cls = ['drun', open && 'open', up && 'lu', dn && 'ld', up && 'u-' + k[up], dn && 'd-' + k[dn]].filter(Boolean).join(' ');
  return `<div class="${cls}" data-act="dr-toggle" data-has="${ks.map(x => x.id).join(' ')}" title="${open ? 'Hide' : 'Show'} completed tasks">
    <input type="checkbox" class="drk" tabindex="-1" aria-hidden="true" disabled><span class="drn${loose ? ' nn' : ''}"></span><span class="drt">${open ? '−' : '+'} ${ks.length} completed</span></div>`;
}
// loose: an unordered thread (isLoose): no number (a linked chain keeps its box)
function renderTaskRow(t, k, i, loose) {
  const nx = t.tasks[i + 1];
  const starts = !k.linkToPrev && nx && nx.linkToPrev;
  const ends = k.linkToPrev && !(nx && nx.linkToPrev);
  const cls = ['task', k.done && 'done', sel.has(k.id) && 'sel', (k.linkToPrev || starts) && 'g', starts && 'gs', ends && 'ge'].filter(Boolean).join(' ');
  // number boxes for linked chains: a box opens at a chain start or a next-day step, and runs through same-day links
  const inChain = k.linkToPrev || (nx && nx.linkToPrev);
  const numCls = ['num', loose && 'nn', inChain && 'nb', inChain && k.linkToPrev !== 'sameDay' && 'nbs', inChain && !(nx && nx.linkToPrev === 'sameDay') && 'nbe',
    k.linkToPrev === 'nextDay' && 'cin', nx && nx.linkToPrev === 'nextDay' && 'cout'].filter(Boolean).join(' ');
  // (a multi-day task: its first day, "+N" more; ticked once every day is done)
  const nd = k.multi ? (k.occ || []).length : 0;
  const dt = !k.date ? 'no date' : fmtRelative(k.date) + (nd > 1 ? ` +${nd - 1}` : '');
  const dtip = !k.date ? '' : k.multi ? (k.occ || []).map(o => (o.done ? '✓ ' : '') + fmtLong(o.date)).join('\n') : fmtLong(k.date);
  return `<div class="${cls}" draggable="true" data-id="${k.id}">
    <input type="checkbox" data-act="done" data-id="${k.id}" ${k.done ? 'checked' : ''}>
    <span class="${numCls}">${loose ? '' : i + 1}</span>
    <span class="title" data-act="rename-k" data-id="${k.id}">${esc(k.title)}${noteMark(k)}</span>${tryBadge(k)}${multiBadge(k)}
    <span class="rt">
      <span class="acts">
        ${i > 0 && !k.multi ? `<button class="ic" data-act="linkmenu" title="Link to previous task">${ICON.link}</button>` : ''}
        <button class="ic" data-act="kmenu" title="Task settings">${ICON.gear}</button>
        <button class="ic qk qk-arch" data-act="arch-k" title="Archive">${ICON.archive}</button>
        <button class="ic qk qk-del" data-act="del-k" title="Delete">${ICON.trash}</button>
      </span>
      ${k.done ? '' : `<button class="date ${k.date ? '' : 'none'}" data-act="date" ${dtip ? `title="${esc(dtip)}"` : ''}>${dt}</button>`}
    </span>
  </div>`;
}
// a multi-day task's mark in the sidebar: how many of its days are done ("2/3 days"), once it has any
const multiBadge = k => k.multi && k.occ && k.occ.length ? `<span class="mday" title="Multi-day">${k.occ.filter(o => o.done).length}/${plural(k.occ.length, 'day')}</span>` : '';

/* ---------- link menu ---------- */
function openLinkMenu(id, btn) {
  const f = findTask(id); if (!f) return;
  const cur = f.task.linkToPrev, n = isLoose(f.p, f.t) ? 'prior task' : '#' + f.i;
  const opt = (v, k, label) => `<button data-act="setlink" data-v="${v}" data-id="${id}" class="${(cur || '') === v ? 'cur' : ''}"><span class="k">${k}</span>${label}</button>`;
  menu.innerHTML = ['nextDay', 'sameDay'].map(v => opt(v, LINKS[v].badge, `${LINKS[v].label} ${n}`)).join('') + opt('', '—', 'Not linked');
  placeMenu(btn);
}
// a task's settings menu: notes, archive, delete. From its gear button in the sidebar (btn), or right-clicking the
// task anywhere (sidebar row, calendar chip, day-view item or block: at = the pointer, el = the task; see app.js).
// menuTask: the task's element it was opened on (its notes open beside it: editNotes)
let menuTask = null;
// Also, for a scheduled task: unschedule it and mark it failed. And: unmark its latest failed attempt, remove any of
// its failed attempts.
// A multi-day task's menu opened on one of its days (el / btn carries data-oc) is about that day: done, its day, time,
// Reschedule… and Unschedule (that day off) act on it (its buttons carry data-oc too; menu.dataset.oc). Opened from
// the sidebar, they act on the whole task. Its "Multi-day" switch (setMulti) is in every task's menu.
function openTaskMenu(id, btn, at, el, ocArg) {
  const f = findTask(id); if (!f) return;
  menuTask = el || (btn && btn.closest(TASK_EL)) || null;
  const ocEl = el || btn, oc0 = ocArg || (ocEl && (ocEl.dataset.oc || (ocEl.closest('[data-oc]') || {}).dataset?.oc)) || null;
  const oc = occOf(f.task, oc0) ? oc0 : null;   // (ocArg: mMenuBack, drawing it again for that day)
  const k = taskView(id, oc) || f.task, multi = !!f.task.multi;
  const fails = (f.task.fails || []).slice().reverse();   // newest first
  // (mobile: a title bar naming the task (also the handle to swipe the menu away); Mark done, as chips have no
  // checkbox; the task's day, which a tap on a chip no longer opens; and what's typed or set on desktop in place)
  menu.innerHTML = (MOBILE ? mMenuHead(f, k) + menuBtn('k-done', id, k.done ? ICON.undone : ICON.check, k.done ? 'Mark not done' : 'Mark done')
      + (k.date && ui.dayView !== k.date ? menuBtn('k-day', id, ICON.day, `Open ${fmtShort(k.date)}`) : '')
      + menuBtn('k-resched', id, ICON.calendar, multi && oc ? 'Move this day…' : 'Reschedule…')
      + (multi ? menuBtn('k-addday', id, ICON.plus, 'Add a day…') : '')
      + (ui.dayView && k.date === ui.dayView ? menuBtn('k-time', id, ICON.day, planOf(k) ? 'Change time…' : 'Set a time…') : '')
      + menuBtn('k-rename', id, M_PENCIL, 'Rename…') + (multi ? '' : mLinkRow(f)) + '<hr>' : '')
    + menuBtn('k-notes', id, ICON.notes, f.task.notes ? (MOBILE ? 'View/edit notes' : 'Edit notes') : 'Add notes')
    + (k.date ? menuBtn('k-unsched', id, ICON.nodate, multi && oc ? 'Remove this day' : 'Unschedule') + (multi ? '' : menuBtn('k-fail', id, ICON.failed, 'Mark failed')) : '')
    + (fails.length ? '<hr>' + unfailBtn(f.task, fails[0], true) + fails.map(x => failRmBtn(x, fails.length > 1)).join('') : '')
    + '<hr>' + menuBtn('dup-k', id, ICON.copy, 'Duplicate') + multiSwitch(id, multi)
    + '<hr>' + menuBtn('arch-k', id, ICON.archive, 'Archive') + menuBtn('del-k', id, ICON.trash, 'Delete');
  if (oc) $$(`[data-id="${id}"]`, menu).forEach(b => { b.dataset.oc = oc; });
  placeMenu(btn, at);
  if (oc) menu.dataset.oc = oc;
  if (MOBILE) menu.dataset.kid = id;   // (which task: mMenuBack draws it again after a box opened from it)
}
const multiSwitch = (id, on) => `<label class="switch mtog"><input type="checkbox" data-act="k-multi" data-id="${id}" ${on ? 'checked' : ''}><span class="track"></span><span>Multi-day</span></label>`;
const failRmBtn = (x, dated) => `<button data-act="fail-rm" data-fid="${x.id}"><span class="k">${ICON.x}</span>Remove failed attempt${dated ? ` · ${fmtShort(x.date)}` : ''}</button>`;
// unmark the latest failed attempt (unfailTask): the task goes back to that day; dated = say which day when it isn't there
const unfailBtn = (k, x, dated) => menuBtn('k-unfail', k.id, ICON.undone, `Unmark failed${dated && k.date !== x.date ? ` · back to ${fmtShort(x.date)}` : ''}`);
// a failed attempt's menu (right-clicking its chip, day-view item or block)
function openFailMenu(fid, at) {
  const e = findFail(fid); if (!e) return;
  const latest = e.a === e.k.fails.length - 1;
  menu.innerHTML = `<div class="mhd">Failed attempt ${e.a + 1} · ${fmtShort(e.fl.date)}</div>` + (latest ? unfailBtn(e.k, e.fl, false) : '') + failRmBtn(e.fl, false)
    + menuBtn('reveal-k', e.k.id, ICON.dright, e.k.date ? `Show task (now ${fmtShort(e.k.date)})` : 'Show task (unscheduled)');
  placeMenu(null, at);
}
/* Marking tasks failed (task menu, selection bar): failTasks does it. When their threads have scheduled tasks after
   them, a prompt (#ask, top centre) lists them and offers to mark the completed ones failed too (failLater) and to
   unschedule the rest (unscheduleLater). It stays until closed (or the next tasks are marked failed). */
function markFailed(ids) {
  const r = failTasks(ids); if (!r) return false;
  const one = r.failed.length === 1 ? `“${esc(findTask(r.failed[0]).task.title)}”` : plural(r.failed.length, 'task');
  if (!r.laterDone.length && !r.later.length) { toast(`Marked ${r.failed.length === 1 ? `“${findTask(r.failed[0]).task.title}”` : plural(r.failed.length, 'task')} failed.`, 2500); return true; }
  const fs = [...r.laterDone, ...r.later].map(findTask), many = new Set(fs.map(f => f.t)).size > 1;
  const list = ids => `<ul>${ids.map(findTask).map(f => `<li style="--c:${esc(colorOf(f.t))}"><span class="sw"></span><span class="nm">${esc(f.task.title)}</span>${many ? `<span class="th">${esc(f.t.name)}</span>` : ''}<span class="d">${fmtShort(f.task.date)}</span></li>`).join('')}</ul>`;
  const sec = (key, title, ids, btn) => ids.length ? `<div class="ak-s" data-s="${key}"><div class="ak-t">${title}</div>${list(ids)}<button class="ak-b">${btn}</button></div>` : '';
  const el = $('#ask');
  el.innerHTML = `<div class="ak-h"><b>Marked ${one} failed</b><button class="ic ak-x" title="Close">${ICON.x}</button></div>`
    + sec('done', `Later completed ${r.laterDone.length === 1 ? 'task' : 'tasks'}`, r.laterDone, 'Mark failed too')
    + sec('later', `Later scheduled ${r.later.length === 1 ? 'task' : 'tasks'}`, r.later, 'Unschedule');
  el.onclick = e => {
    if (e.target.closest('.ak-x')) return hideAsk();
    const b = e.target.closest('.ak-b'); if (!b) return;
    const k = b.closest('.ak-s').dataset.s;
    if (k === 'done' ? failLater(r.laterDone, r.relink) : unscheduleLater(r.later, r.relink))
      b.outerHTML = `<span class="ak-ok">${ICON.check}${k === 'done' ? 'Marked failed' : 'Unscheduled'}</span>`;
  };
  el.classList.add('on');
  return true;
}
function hideAsk() { const el = $('#ask'); if (!el.classList.contains('on')) return false; el.classList.remove('on'); return true; }
// After a task is deleted or archived (from its gear menu, or with this button), that one button joins every task's
// hover buttons for 2 s, restarting with each use, so a run of tasks can go without opening the menu for each one.
// (#tree[data-quick] / #dayview[data-quick] show it, in the sidebar and the day list: see css/sidebar.css; nothing is
// redrawn when it goes.)
let quickTimer = null;
function quickAct(kind) {
  const els = [$('#tree'), $('#dayview')]; els.forEach(t => t.dataset.quick = kind); clearTimeout(quickTimer);
  quickTimer = setTimeout(() => els.forEach(t => delete t.dataset.quick), 2000);
}
// a thread's / project's settings menu (its gear button): (+ subthread,) "Ordered tasks" switch, archive, delete.
// In an unordered project, a thread's switch shows off and can't be changed.
const orderSwitch = (act, id, on, off) => `<label class="switch mtog ${off ? 'dis' : ''}" ${off ? `title="Project “${esc(off)}” is unordered"` : ''}><input type="checkbox" data-act="${act}" data-id="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span class="track"></span><span>Ordered tasks</span></label>`;
const menuBtn = (act, id, icon, label) => `<button data-act="${act}" data-id="${id}"><span class="k">${icon}</span>${label}</button>`;
function openThreadMenu(id, btn) {
  const f = findThread(id); if (!f) return;
  // (mobile, from a long press on the thread in the drawer: a title bar, and adding a task and renaming, as there's
  // no row to type in)
  menu.innerHTML = (MOBILE ? mMenuHeadOf(f.t.name, [f.p.name, ...f.path.slice(0, -1)].join(' › '), colorOf(f.t)) + menuBtn('m-add-k', id, ICON.plus, 'Add task') + menuBtn('m-ren-t', id, M_PENCIL, 'Rename…') : '')
    + menuBtn('add-sub', id, ICON.plus, MOBILE ? 'Add subthread' : 'Subthread') + menuBtn('dup-t', id, ICON.copy, 'Duplicate') + orderSwitch('t-order', id, !isLoose(f.p, f.t), f.p.unordered ? f.p.name : '')
    + '<hr>' + menuBtn('arch-t', id, ICON.archive, 'Archive') + menuBtn('del-t', id, ICON.trash, 'Delete');
  placeMenu(btn);
}
function openProjectMenu(id, btn) {
  const p = state.projects.find(x => x.id === id); if (!p) return;
  const pi = state.projects.indexOf(p);   // (mobile, from a long press on the project in the drawer: what its row's buttons do on desktop)
  menu.innerHTML = (MOBILE ? mMenuHeadOf(p.name, 'Project') + menuBtn('add-thread', id, ICON.plus, 'Add thread') + menuBtn('m-ren-p', id, M_PENCIL, 'Rename…')
      + (pi > 0 ? menuBtn('p-up', id, ICON.up, 'Move up') : '') + (pi < state.projects.length - 1 ? menuBtn('p-down', id, ICON.down, 'Move down') : '') + '<hr>' : '')
    + menuBtn('dup-p', id, ICON.copy, 'Duplicate') + orderSwitch('p-order', id, !p.unordered, false)
    + '<hr>' + menuBtn('arch-p', id, ICON.archive, 'Archive') + menuBtn('del-p', id, ICON.trash, 'Delete');
  placeMenu(btn);
}
// show the menu below btn (above it if there's no room), kept inside the window; at = { x, y }: at that point instead
function placeMenu(btn, at) {
  const r = at ? { left: at.x, top: at.y, bottom: at.y } : btn.getBoundingClientRect();
  delete menu.dataset.for; delete menu.dataset.kid; delete menu.dataset.cid; delete menu.dataset.oc;   // (which menu it is, where that matters: openAccount, mMenuBack)
  menu.style.display = 'block';
  menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = (r.bottom + menu.offsetHeight + 6 > innerHeight ? r.top - menu.offsetHeight - 4 : r.bottom + 4) + 'px';
}
function cancelInsert() { if (!inserting && !addOpen) return; inserting = null; addOpen = null; render(); }
$('#tree').addEventListener('keydown', e => {
  if (!e.target.classList.contains('add')) return;
  if (e.key === 'Enter') { const v = e.target.value; e.target.value = ''; addTasks(e.target.dataset.tid, [v], e.target.classList.contains('ins') ? inserting : null); }
  else if (e.key === 'Escape') cancelInsert();
});
$('#tree').addEventListener('focusout', e => {
  // close an add/insert box when leaving it empty (but not when it is just being re-rendered)
  if (e.target.classList.contains('add') && !rendering && !e.target.value.trim()) setTimeout(cancelInsert, 0);
});
$('#tree').addEventListener('paste', e => {
  if (!e.target.classList.contains('add')) return;
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if (/\r?\n/.test(text.trim())) { e.preventDefault(); addTasks(e.target.dataset.tid, text.split(/\r?\n/), e.target.classList.contains('ins') ? inserting : null); }
});
$('#tree').addEventListener('scroll', closeMenu);

$('#tree').addEventListener('mouseover', e => { if (drag) return; const r = e.target.closest('.task'); setHL(r ? r.dataset.id : null); });
$('#tree').addEventListener('mouseleave', () => setHL(null));

const tree = $('#tree');
function clearTdrop() { $$('.tdrop').forEach(x => x.classList.remove('tdrop')); dropline.style.display = 'none'; }
const showLine = (y, x) => showGuide(dropline, y, x, tree.getBoundingClientRect().right);
// left edge of the column a thread block sits in (its parent's task column, or the project's thread list)
const colLeft = thEl => (thEl.parentElement.closest('.tasks, .threads') || thEl).getBoundingClientRect().left;
// true only in the padding strip at the bottom of a thread block (not its indented left margin)
function inBottomGap(el, y) {
  if (!el.classList.contains('thread')) return false;
  const r = el.getBoundingClientRect(), pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
  return pad > 0 && y >= r.bottom - pad - 1;
}
// what a drop on the sidebar would do: unschedule (from calendar), insert task(s) at a position, or move a thread
function treeTarget(e) {
  if (!drag) return null;
  if (drag.from === 'cal') return { type: 'unsched' };
  if (drag.from === 'fail') return null;
  const isTask = drag.kind === 'task';
  const f = isTask ? findTask(drag.id) : findThread(drag.id); if (!f) return null;
  let tg = null;
  const row = e.target.closest('.task'), tr = e.target.closest('.trow'), pr = e.target.closest('.prow');
  // a thread placed relative to its own block: before it, or after its whole block
  const aroundThread = (thEl, side) => {
    const x = findThread(thEl.dataset.tid); if (!x) return null;
    if (!isTask && inSubtree(f.t, x.t.id)) return null;
    if (!x.parent && isTask) return null;                // tasks can't sit between top-level threads
    const r = thEl.getBoundingClientRect(), pad = parseFloat(getComputedStyle(thEl).paddingBottom) || 0;
    return { spot: x.parent ? { tid: x.parent.id, refId: x.t.id, side } : { pid: x.p.id, refId: x.t.id, side },
             line: [side === 'before' ? r.top : r.bottom - pad, colLeft(thEl)] };
  };
  if (row) {                                             // before/after a task
    const g = findTask(row.dataset.id); if (!g) return null;
    if (!isTask && inSubtree(f.t, g.t.id)) return null;
    const r = row.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2;
    // one task on its own (see dropSingle) can go between any two tasks, inside a linked chain too; a whole chain
    // snaps to the edges of a chain
    const one = isTask && !drag.ids && dropSingle(drag.id, splitHeld(e), { tid: g.t.id, refId: g.task.id, side: before ? 'before' : 'after' });
    const [s, en] = runOf(g.t, g.i);
    const anchor = one ? g.task : g.t.tasks[before ? s : en];
    if (isTask && (one ? anchor.id === drag.id : dragMoving(e).includes(anchor.id))) return null;
    const ar = taskEl(anchor.id).getBoundingClientRect();
    tg = { spot: { tid: g.t.id, refId: anchor.id, side: before ? 'before' : 'after' }, line: [before ? ar.top : ar.bottom, ar.left] };
  } else if (tr) {                                       // thread header: top edge = before it; otherwise into it
    const thEl = tr.closest('.thread'), x = findThread(tr.dataset.tdrag); if (!x) return null;
    const r = tr.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
    const shut = ui.collapsed[x.t.id] || (!x.t.tasks.length && !x.t.threads.length);
    if (y < .3 && !(isTask && !x.parent)) tg = aroundThread(thEl, 'before');
    else if (y > .7 && shut && !(isTask && !x.parent)) tg = aroundThread(thEl, 'after');   // collapsed/empty: bottom edge = after it
    else {
      if (!isTask && inSubtree(f.t, x.t.id)) return null;
      tg = { spot: { tid: x.t.id }, el: tr };
    }
  } else if (inBottomGap(e.target, e.clientY)) {          // the gap under a thread block = after the whole block
    tg = aroundThread(e.target, 'after');
  } else if (pr && !isTask) {
    tg = { spot: { pid: pr.dataset.pdrop }, el: pr };
  }
  if (!tg) return null;
  if (isTask ? !drag.ids && isNoopTasks(drag.id, splitHeld(e), tg.spot, true) : isNoopThread(drag.id, tg.spot)) return null;   // no guide for "where it already is"
  if (tg.line && tg.spot.tid) {                          // same canonical line as click-to-insert for the same position
    const L = layout(findThread(tg.spot.tid).t);
    tg.line = spotLine(tg.spot.tid, layoutIndex(L, tg.spot.refId, tg.spot.side)) || tg.line;
  }
  tg.type = isTask ? 'tasks' : 'thread';
  return tg;
}
/* While dragging, a gap opens where the task / thread would land (treeGap; the plain guide line where there's no
   element to open it next to), and the rows slide to their new places on the drop (flipTo). Over the open gap
   itself, the target it stands for (treeLast) holds. */
const treeGap = makeGap();
let treeLast = null;
// where a gap for drop spot `spot` goes: { el, side: 'before' | 'after', key } (null: nowhere to put one)
function gapPlace(spot) {
  const thEl = id => $(`#tree .thread[data-tid="${id}"]`);
  const lead = el => el && el.parentElement.classList.contains('subs') && el.parentElement.firstElementChild === el ? el.parentElement : el;
  let el, side, at;
  if (spot.pid) {
    const p = state.projects.find(x => x.id === spot.pid); if (!p || !p.threads.length) return null;
    const a = p.threads; at = spot.refId ? a.findIndex(x => x.id === spot.refId) + (spot.side === 'after' ? 1 : 0) : a.length;
    [el, side] = at < a.length ? [thEl(a[at].id), 'before'] : [thEl(a[a.length - 1].id), 'after'];
  } else {
    const x = findThread(spot.tid); if (!x) return null;
    const L = layout(x.t), elOf = it => it.kind === 'task' ? taskEl(it.obj.id) : thEl(it.obj.id);
    at = layoutIndex(L, spot.refId, spot.side); if (!L.length) return null;
    if (at < L.length) [el, side] = [lead(elOf(L[at])), 'before'];
    else { el = elOf(L[L.length - 1]); if (el && el.parentElement.classList.contains('subs')) el = el.parentElement; side = 'after'; }
  }
  return el ? { el, side, key: (spot.tid || spot.pid) + ':' + at } : null;
}
tree.addEventListener('dragover', e => {
  if (drag && treeLast && treeGap.over(e)) {   // (still fit the gap to what lands: Option may have changed)
    e.preventDefault(); e.dataTransfer.dropEffect = splitHeld(e) ? 'copy' : 'move';   // (an effect the system allows, or no drop)
    if (drag.kind === 'task') treeGap.size(gapH(treeMoving(e, treeLast).map(taskEl)));
    return;
  }
  const tg = treeTarget(e); clearTdrop();
  const g = tg && tg.line && MOTION() && gapPlace(tg.spot);
  if (!g) { treeGap.hide(); treeLast = null; }
  if (!tg) { tree.classList.remove('drop'); return; }
  e.preventDefault(); e.dataTransfer.dropEffect = splitHeld(e) ? 'copy' : 'move';   // (an effect the system allows, or no drop)
  if (tg.type === 'unsched') tree.classList.add('drop');
  else if (g) { treeGap.show(g.key, el => g.el.insertAdjacentElement(g.side === 'before' ? 'beforebegin' : 'afterend', el), drag.kind === 'thread' ? drag.h : gapH(treeMoving(e, tg).map(taskEl))); treeLast = tg; }
  else if (tg.line) showLine(tg.line[0], tg.line[1]);
  else if (tg.el) tg.el.classList.add('tdrop');
});
tree.addEventListener('dragleave', e => { if (!tree.contains(e.relatedTarget)) { tree.classList.remove('drop'); clearTdrop(); treeGap.hide(); treeLast = null; } });
// the task ids a drop at tg moves: a dragged selection, the one task (dropSingle: Option, or within its own chain),
// or its whole chain
const treeMoving = (e, tg) => drag.ids ? movingMany(drag.ids, splitHeld(e)) : dropSingle(drag.id, splitHeld(e), tg.spot) ? [drag.id] : movingIds(drag.id, false);
// sidebar rows, for sliding them to their new places after a drop
const TREE_ROWS = '#tree .task[data-id], #tree .trow[data-tdrag], #tree .prow[data-pdrop], #tree .drun';
const treeKey = el => el.dataset.id ? 'k:' + el.dataset.id : el.dataset.tdrag ? 't:' + el.dataset.tdrag : el.dataset.pdrop ? 'p:' + el.dataset.pdrop : el.dataset.has ? 'r:' + el.dataset.has : null;
// the rows' rects now, with what's being dropped (task ids, or a thread) moved to the open gap: they slide out of it
function treeRectsFor(ids, thread) {
  const m = snapRects(TREE_ROWS, treeKey), gr = treeGap.el && treeGap.el.getBoundingClientRect(); if (!gr) return m;
  const at = (r, top) => ({ left: r.left, top, height: r.height });
  if (thread) {
    const th = $(`#tree .thread[data-tid="${thread}"]`); if (!th) return m;
    const dy = gr.top - th.getBoundingClientRect().top;
    $$('.task[data-id], .trow[data-tdrag], .drun', th).forEach(el => { const k = treeKey(el), r = m.get(k); if (r) m.set(k, at(r, r.top + dy)); });
  } else {
    let y = gr.top;
    ids.forEach(id => { const r = m.get('k:' + id); if (r) { m.set('k:' + id, at(r, y)); y += r.height; } });
  }
  return m;
}
/* click-to-insert: hovering the seam between two items (or just under a thread's name, or in the gap under a
   sub-thread) shows a "+" line; clicking there opens a new-task box at exactly that spot */
const EDGE = 5;
// one canonical guide line per position in a thread's list (position `at` in its layout), so the zones on
// either side of a seam (e.g. "after sub-thread A" and "before sub-thread B") show the very same line
function spotLine(tid, at) {
  const x = findThread(tid), thEl = $(`.thread[data-tid="${tid}"]`); if (!x || !thEl) return null;
  const tasksEl = thEl.querySelector(':scope > .tasks'), tr = thEl.querySelector(':scope > .trow').getBoundingClientRect();
  const left = tasksEl ? tasksEl.getBoundingClientRect().left : tr.left + 20;
  const L = layout(x.t);
  const elOf = it => it.kind === 'task' ? taskEl(it.obj.id) : $(`.thread[data-tid="${it.obj.id}"]`);
  let y;
  if (at < L.length && elOf(L[at])) y = elOf(L[at]).getBoundingClientRect().top;
  else if (L.length && elOf(L[L.length - 1])) y = elOf(L[L.length - 1]).getBoundingClientRect().bottom;
  else y = tr.bottom;
  return [y, left];
}
function insertSpot(e) {
  if (drag || e.metaKey || e.ctrlKey || e.shiftKey || e.target.closest('input, button, label, .add, .inl, #menu')) return null;
  const y = e.clientY, row = e.target.closest('.task'), tr = e.target.closest('.trow');
  let s = null;
  if (row) {
    const g = findTask(row.dataset.id); if (!g) return null;
    const r = row.getBoundingClientRect();
    const isLast = !row.nextElementSibling || !row.nextElementSibling.matches('.task, .subs');   // last item in its list
    if (y - r.top <= EDGE) s = { tid: g.t.id, refId: g.task.id, side: 'before' };
    else if (r.bottom - y <= (isLast ? 9 : EDGE)) s = { tid: g.t.id, refId: g.task.id, side: 'after' };
  } else if (tr) {
    const x = findThread(tr.dataset.tdrag); if (!x) return null;
    const r = tr.getBoundingClientRect();
    if (x.parent && y - r.top <= EDGE) s = { tid: x.parent.id, refId: x.t.id, side: 'before' };       // just above a sub-thread
    else if (r.bottom - y <= EDGE && !ui.collapsed[x.t.id]) {                                         // just under a thread's name: first in its list
      const L = layout(x.t); s = { tid: x.t.id, refId: L.length ? L[0].obj.id : null, side: 'before' };
    }
  } else if (e.target.classList.contains('tasks')) {      // the space under a thread's last item: add at its end
    const last = e.target.lastElementChild, th = e.target.closest('.thread');
    if (th && last && !last.matches('.add') && y >= last.getBoundingClientRect().bottom) s = { tid: th.dataset.tid, refId: null, side: 'before' };
  } else if (inBottomGap(e.target, y)) {                 // the gap under a sub-thread: after it
    const x = findThread(e.target.dataset.tid); if (x && x.parent) s = { tid: x.parent.id, refId: x.t.id, side: 'after' };
  }
  if (!s) return null;
  // canonical form: "before item #at" (or the end), so both sides of a seam are one and the same target
  const L = layout(findThread(s.tid).t), at = layoutIndex(L, s.refId, s.side);
  s = at < L.length ? { tid: s.tid, refId: L[at].obj.id, side: 'before' } : { tid: s.tid, refId: null, side: 'before' };
  s.line = spotLine(s.tid, at);
  return s.line ? s : null;
}
tree.addEventListener('mousemove', e => {
  const s = insertSpot(e);
  if (!s) return hideInsline();
  showGuide(insline, s.line[0], s.line[1], tree.getBoundingClientRect().right);
});
tree.addEventListener('mouseleave', hideInsline);
tree.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  const s = insertSpot(e); if (!s) return;
  e.preventDefault(); hideInsline();
  addOpen = null; inserting = { tid: s.tid, refId: s.refId, side: s.side };
  render();
});
tree.addEventListener('drop', e => {
  const tg = treeTarget(e) || (treeGap.over(e) ? treeLast : null); if (!tg) return;
  e.preventDefault(); tree.classList.remove('drop'); clearTdrop();
  const id = drag.id, many = drag.ids, split = splitHeld(e), oc = drag.oc;
  const moving = tg.type !== 'tasks' ? [] : treeMoving(e, tg);
  const before = treeRectsFor(moving, tg.type === 'thread' && id);
  drag = null; treeGap.hide(); treeLast = null;
  if (tg.type === 'unsched') many ? selDate(many, null) : moveTask(id, null, false, oc);   // (a multi-day task's chip: that day off)
  else if (tg.type === 'tasks') many ? moveManyTo(many, split, tg.spot) : moveTasksTo(id, split, tg.spot, true);
  else moveThreadTo(id, tg.spot);
  flipTo(TREE_ROWS, treeKey, before);
});

/* ---------- selecting several tasks ----------
   A click on a task row (⌘ / Ctrl-click too) adds it to / takes it out of the selection; Shift-click adds every
   task row shown between the last one clicked and this one. (Its checkbox, date box and buttons do their own thing;
   a double-click on its title renames it.) Calendar chips select the same way (Shift: the chips between,
   day by day); selecting in the sidebar scrolls a chip hidden in its day's list into view. A click anywhere off the selection (not on a selected task,
   the bar, the header, a menu or a window), Esc, or the bar's × clears it. While anything is selected, a bar at the bottom of the sidebar acts on all of it (date, links,
   done, failed, archive, delete), and dragging any selected row carries the whole selection: onto a calendar day (dateTasks)
   or to a spot in the sidebar (moveManyTo). The selection is UI state only (until reload); it is never saved. */
const sel = new Set();
let selAnchor = null;
const selIds = () => inOrder([...sel]);
function clearSel() { if (!sel.size) return; sel.clear(); selAnchor = null; paintSel(); }
// show the selection without redrawing everything: sidebar rows and the bar now; the calendar (whose outlines wrap runs
// of selected chips: selRuns) just after, so a click that changed the selection still reaches the element it was on
// (e.g. a checkbox's change event)
// added: ids just selected, whose chips are then scrolled into view in their days' lists (revealChips)
let selCalTimer = 0;
function paintSel(added = []) {
  $$('#tree .task[data-id]').forEach(r => r.classList.toggle('sel', sel.has(r.dataset.id)));
  $$('#grid .chip[data-id]').forEach(c => c.classList.toggle('sel', sel.has(c.dataset.id)));
  renderSelBar();
  clearTimeout(selCalTimer);
  selCalTimer = setTimeout(() => {
    if (ui.dayView || admOpen) { calStale = true; return; }
    if ($('#grid .inl')) return;   // (a chip being renamed: a double-click's clicks toggled it twice; the rename redraws)
    renderCal(); if (hl) setHL(hl, true);
    revealChips(added);
  }, 0);
}
// a click (toggle) or Shift-click (a range from the last one clicked) on task `id`, in the sidebar or on the calendar:
// `order` = the ids shown there, in order (sidebar rows, or calendar chips day by day), for the range
function selClick(id, range, order) {
  if (!findTask(id)) return;
  const a = order.indexOf(selAnchor), b = order.indexOf(id), before = new Set(sel);
  if (range && a >= 0 && b >= 0) order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x));
  else if (sel.has(id)) sel.delete(id);
  else sel.add(id);
  selAnchor = id; paintSel([...sel].filter(x => !before.has(x)));
}
// scroll each day's list on the calendar (smoothly) so the chips of these tasks are in view: all of them in that day
// if they fit, else the first
let revealAnim = null;
function revealChips(ids) {
  const byList = new Map();
  ids.forEach(id => { const c = $(`#grid .chip[data-id="${id}"]`), it = c && c.closest('.items'); if (it) { if (!byList.has(it)) byList.set(it, []); byList.get(it).push(c); } });
  const moves = [...byList].map(([it, cs]) => {
    const ir = it.getBoundingClientRect(), s0 = it.scrollTop, h = it.clientHeight;
    const top = Math.min(...cs.map(c => c.getBoundingClientRect().top)) - ir.top + s0 - 4;
    const bot = Math.max(...cs.map(c => c.getBoundingClientRect().bottom)) - ir.top + s0 + 4;
    let s1 = s0;
    if (top < s0 || bot - top > h) s1 = top; else if (bot > s0 + h) s1 = bot - h;
    return [it, s0, clamp(s1, 0, it.scrollHeight - h)];
  }).filter(([, s0, s1]) => Math.abs(s1 - s0) >= 1);
  if (!moves.length) return;
  if (revealAnim) revealAnim.cancel();
  revealAnim = tween(300, k => moves.forEach(([it, s0, s1]) => { it.scrollTop = s0 + (s1 - s0) * k; }), () => { revealAnim = null; });
}
// the ids a drag would move: a dragged selection, or the dragged task (with its chain unless Option is held)
const dragMoving = e => drag.ids ? movingMany(drag.ids, splitHeld(e)) : movingIds(drag.id, splitHeld(e));
function renderSelBar() {
  const bar = $('#selbar');
  if (!sel.size) { bar.classList.remove('on'); bar.innerHTML = ''; return; }
  if (bar.querySelector('.inl:not([data-done])')) return;   // its date box is open (not just closing): leave it be
  const ids = selIds(), fs = ids.map(findTask);
  const perThread = new Map(); fs.forEach(f => perThread.set(f.t, (perThread.get(f.t) || 0) + 1));
  const canLink = [...perThread.values()].some(n => n > 1), anyLinked = fs.some(f => f.task.linkToPrev);
  const allDone = fs.every(f => f.task.done);
  const noLink = 'Select 2+ tasks in a thread to link them';
  // (a button that can't be used now says why; aria-disabled, not disabled, so its hint still shows on hover)
  const b = (act, hint, html, off, v) => `<button class="sbb${off ? ' off' : ''}" data-act="${act}" ${v ? `data-v="${v}"` : ''} data-hint="${off || hint}" aria-label="${hint}" ${off ? 'aria-disabled="true"' : ''}>${html}</button>`;
  bar.innerHTML = `<div class="sb-top"><span class="sb-n">${plural(ids.length, 'task')} selected</span>
      <span class="sb-tip">${ids.length > 1 ? 'drag to schedule all' : 'click to select more'}</span>
      <button class="ic" data-act="sel-clear" data-hint="Clear selection (Esc)" aria-label="Clear selection">${ICON.x}</button></div>
    <div class="sb-acts">
      ${b('sel-date', 'Set a date for all', `${ICON.calendar}<span>Date</span>`)}
      <span class="sb-grp">
        ${b('sel-link', 'Link: same day', '<span class="k">=</span>', canLink ? '' : noLink, 'sameDay')}
        ${b('sel-link', 'Link: each on subsequent days', '<span class="k">+1d</span>', canLink ? '' : noLink, 'nextDay')}
        ${b('sel-unlink', 'Unlink', ICON.unlink, anyLinked ? '' : 'None of these are linked')}
      </span>
      <span class="sb-sp"></span>
      ${b('sel-done', allDone ? 'Mark not done' : 'Mark done', allDone ? ICON.undone : ICON.check)}
      ${b('sel-fail', 'Mark failed', ICON.failed, fs.some(f => f.task.date && !f.task.multi) ? '' : 'Only scheduled tasks (not multi-day ones) can be marked failed')}
      ${b('sel-arch', 'Archive', ICON.archive)}
      ${b('sel-del', 'Delete', ICON.trash)}
    </div>`;
  bar.classList.add('on');
}
// set (or clear) the date of every selected task, from the bar or a drop on the calendar
function selDate(ids, date, split) {
  if (!dateTasks(ids, date, split)) return;
  toast(date ? `Scheduled ${plural(ids.length, 'task')} on ${dayLabel(date)}.` : `Unscheduled ${plural(ids.length, 'task')}.`, 2500);
}
// the bar's buttons (called from the click dispatcher in app.js)
function selAct(act, a) {
  const ids = selIds(); if (!ids.length || a.classList.contains('off')) return;
  if (act === 'sel-clear') return clearSel();
  if (act === 'sel-date') {
    const ds = new Set(ids.map(id => findTask(id).task.date)), one = ds.size === 1 ? [...ds][0] : null;
    // the × unschedules all of them: shown when any one is scheduled, not only when they share a date
    return editDateIn(a, { value: one, allowEmpty: true, emptyText: 'no date (unschedule all)', placeholder: 'e.g. fri, tm',
      commit: v => selDate(ids, v), clear: [...ds].some(Boolean) ? () => selDate(ids, null) : null });
  }
  if (act === 'sel-link') {
    const n = linkTasks(ids, a.dataset.v), threads = new Set(ids.map(id => findTask(id).t.id)).size;
    if (n && n < threads) toast('Linked within each thread', 4000);
    return;
  }
  if (act === 'sel-unlink') return unlinkTasks(ids);
  if (act === 'sel-done') return setTasksDone(ids, !ids.every(id => findTask(id).task.done));
  if (act === 'sel-fail') { if (markFailed(ids)) clearSel(); return; }
  if (act === 'sel-arch') { archiveTasks(ids); return clearSel(); }
  if (act === 'sel-del') { if (delTasks(ids)) clearSel(); }
}
// a click on a task row selects it (Shift: a range)
tree.addEventListener('mousedown', e => {   // (Shift-click would otherwise select the text in between)
  if (e.shiftKey && e.target.closest('.task[data-id]') && !e.target.closest('input, button, .inl')) e.preventDefault();
});
tree.addEventListener('click', e => {
  const row = e.target.closest('.task[data-id]');
  if (!row || e.target.closest('input, button, label, .inl, .add')) return;
  e.stopPropagation(); closeMenu(); selClick(row.dataset.id, e.shiftKey, $$('#tree .task[data-id]').map(r => r.dataset.id));
});
// a click off the selection clears it. Not: a selected task itself (sidebar row, calendar chip, day view; its
// checkbox or date box act on that one task), the selection bar, the header (‹ Today › to find a day to drop on),
// menus, windows, messages, or the sidebar's resize edge. (Runs before app.js's click dispatcher.)
document.addEventListener('click', e => {
  if (!sel.size || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const t = e.target; if (!t.closest) return;
  if (t.closest('#selbar, header, #menu, #modal, #toast, #warn, #ask, #resizer, #dhint, .inl, .dwrap')) return;
  const el = t.closest(TASK_EL); if (el && sel.has(el.dataset.id)) return;
  clearSel();
});
