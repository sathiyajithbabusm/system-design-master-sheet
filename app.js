// January System Design Sprint 2027 · Tech Pillls
const KEY = "sds2027-progress-v1";
const STEPS = [["Requirements", 5], ["API", 5], ["Data", 5], ["Diagram", 10], ["Deep dive", 15], ["Follow-up", 5]];
const app = document.getElementById("app");
const store = load();
let mermaidP = null;

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || { done: {} }; } catch { return { done: {} }; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const xpOf = (d) => SPRINT.xp[d.level];
const TOTAL = DAYS.reduce((a, d) => a + xpOf(d), 0);
const dayDate = (d) => new Date(2027, 0, 3 + d.id);            // id 1 → Jan 4 (local time)
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const isToday = (d) => +dayDate(d) === +today0();
const fmt = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });

function stats() {
  const doneIds = DAYS.filter((d) => store.done[d.id]).map((d) => d.id);
  const xp = DAYS.filter((d) => store.done[d.id]).reduce((a, d) => a + xpOf(d), 0);
  let streak = 0, best = 0;
  for (const d of DAYS) { if (store.done[d.id]) { streak++; best = Math.max(best, streak); } else streak = 0; }
  return { n: doneIds.length, xp, best };
}

function tagHTML(level) {
  const t = { E: "E", M: "M", H: "H", revision: "R", mock: "★" }[level];
  return `<span class="tag ${level}">${t}</span>`;
}

function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
}

function toggleDone(id) {
  store.done[id] = !store.done[id]; if (!store.done[id]) delete store.done[id]; save();
  const d = DAYS.find((x) => x.id === id);
  if (store.done[id]) toast(`+${xpOf(d)} XP · Day ${id} done`);
}

// ───────────────────────── home ─────────────────────────
function countdownHTML() {
  const start = new Date(2027, 0, 4), end = new Date(2027, 0, 31), t = today0();
  if (t < start) { const n = Math.round((start - t) / 864e5); return `Day 1 starts <b>Mon, Jan 4</b> · ${n} day${n === 1 ? "" : "s"} to go`; }
  if (t > end) return `The sprint is over. Keep going: redo any day from a blank page.`;
  const n = Math.round((t - start) / 864e5) + 1; return `Today is <b>Day ${n}</b> of 28`;
}

function home(week) {
  const s = stats();
  if (!week) { const t = today0(); const cur = DAYS.find((d) => +dayDate(d) === +t); week = cur ? cur.week : 1; }
  const W = SPRINT.weeks[week - 1];
  const days = DAYS.filter((d) => d.week === week);
  const open = days.some((d) => d.notes);
  app.innerHTML = `
  <section class="hero">
    <div class="chips"><span class="chip warn">Jan System Design Sprint</span><span class="chip ok">Free</span></div>
    <h1>Start <span class="y">2027</span><span class="l2">system‑design interview‑ready.</span></h1>
    <p class="sub">28 days · 26 classic designs · 1 mock day · earn ${TOTAL} XP. One concept and one design question a day, about 45–60 minutes. Boxes and arrows, no code.</p>
    <div class="tags"><span class="legend">${tagHTML("E")} Easy</span><span class="legend">${tagHTML("M")} Medium</span><span class="legend">${tagHTML("H")} Hard</span><span class="legend" style="opacity:.75">· our level</span></div>
  </section>

  <section class="glass">
    <div class="lbl">Your progress (saved on this device)</div>
    <div class="bar"><i style="width:${(100 * s.xp / TOTAL).toFixed(1)}%"></i></div>
    <div class="progress">
      <div><div class="big">${s.xp}</div><div class="lbl">XP of ${TOTAL}</div></div>
      <div><div class="big">${s.n}<span style="font-size:16px;color:var(--ink2)">/28</span></div><div class="lbl">days done</div></div>
      <div><div class="big">${s.best}🔥</div><div class="lbl">best streak</div></div>
    </div>
    <div class="countdown">${countdownHTML()}</div>
  </section>

  <nav class="tabs">${SPRINT.weeks.map((w) => `<button data-w="${w.n}" class="${w.n === week ? "on" : ""}">WEEK ${w.n}<small>${w.dates}</small></button>`).join("")}</nav>
  <div class="weekhead"><div class="num">${W.n}</div><div><b>Week ${W.n} · ${W.dates}</b><span>${W.title}${open ? "" : ` · full notes unlock ${fmt(W.unlock)}`}</span></div></div>
  <div id="rows">${days.map(rowHTML).join("")}</div>

  <section class="glass" style="margin-top:22px">
    <div class="lbl">Every day, out loud · 45 min</div>
    <div class="steps">${STEPS.map(([n, m], i) => `${i ? '<span class="arrow">→</span>' : ""}<span class="step">${n} <span style="color:var(--ink2)">${m}m</span></span>`).join("")}</div>
    <p style="color:var(--ink2);margin:12px 0 0">Open a day, press <b>Start the 45-minute drill</b>, and talk through each step before you read the notes. Then answer the follow-up before you reveal the model answer.</p>
  </section>

  <section class="glass" style="margin-top:14px">
    <div class="lbl">Rough numbers to keep in your head</div>
    <table class="nums" style="margin-top:8px">
      <tr><td>1 day</td><td>≈ 86,400 s ≈ 10⁵ s</td></tr>
      <tr><td>1M requests a day</td><td>≈ 12 per second</td></tr>
      <tr><td>100M requests a day</td><td>≈ 1,200 per second</td></tr>
      <tr><td>Read from memory</td><td>≈ 100 ns</td></tr>
      <tr><td>Random read from SSD</td><td>≈ 0.1 ms</td></tr>
      <tr><td>Round trip inside a data centre</td><td>≈ 0.5 ms</td></tr>
      <tr><td>Round trip across the world</td><td>≈ 150 ms</td></tr>
      <tr><td>1M users × 1 KB each</td><td>= 1 GB</td></tr>
    </table>
    <p style="color:var(--ink2);font-size:13px;margin:8px 0 0">Order-of-magnitude figures for estimates in interviews, not benchmarks.</p>
  </section>

  <section class="glass" style="margin-top:14px;text-align:center">
    <p style="margin:0 0 12px">Doing this with a friend? Send it to them, and do the Jan 31 mocks together.</p>
    <div class="actions" style="justify-content:center"><button class="btn amber" id="share">Share the sprint</button>
    <a class="btn ghost" href="https://github.com/sathiyajithbabusm/system-design-sprint-2027" target="_blank" rel="noopener">⭐ Star on GitHub</a></div>
  </section>`;
  app.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => { home(+b.dataset.w); });
  bindRows(week);
  document.getElementById("share").onclick = () => share("Start 2027 system-design interview-ready: a free 28-day System Design Sprint", location.href.split("#")[0]);
}

function rowHTML(d) {
  const special = !["E", "M", "H"].includes(d.level);
  const cls = ["row", special ? "special" : "", isToday(d) ? "today" : "", store.done[d.id] ? "done" : ""].join(" ");
  const W = SPRINT.weeks[d.week - 1];
  return `<a class="${cls}" href="#day-${d.id}">
    <div class="dpill">${d.date.replace(" ", "<br>")}</div>
    <div><div class="con">${esc(d.concept)}</div>
      <div class="des">${special ? "" : tagHTML(d.level)}${special ? esc(d.design) : "Design " + esc(d.design)}</div>
      ${d.followup ? `<div class="fu"><i>follow-up:</i> ${esc(d.followup)}</div>` : ""}</div>
    <div class="right"><span class="xp">+${xpOf(d)} XP</span>
      ${d.notes || d.special ? `<button class="check ${store.done[d.id] ? "on" : ""}" data-id="${d.id}" aria-label="Mark day ${d.id} done">${store.done[d.id] ? "✓" : ""}</button>` : `<span class="lock">🔒 ${fmt(W.unlock).replace(/^\w+, /, "")}</span>`}
    </div></a>`;
}

function bindRows(week) {
  app.querySelectorAll(".check").forEach((b) => b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleDone(+b.dataset.id); home(week); });
}

// ───────────────────────── day page ─────────────────────────
function dayPage(id) {
  const d = DAYS.find((x) => x.id === id); if (!d) return home();
  const W = SPRINT.weeks[d.week - 1];
  const prev = DAYS.find((x) => x.id === id - 1), next = DAYS.find((x) => x.id === id + 1);
  const special = !["E", "M", "H"].includes(d.level);
  const n = d.notes;
  let body = "";
  if (special) {
    body = `<section class="glass section">${d.special}</section>`;
  } else if (!n) {
    body = `<section class="glass lockedbox"><div class="big">🔒</div>
      <h3 style="justify-content:center">Full notes unlock ${fmt(W.unlock)}</h3>
      <p style="color:var(--ink2)">Week ${W.n} goes live the Sunday before it starts. You can already practise the question with the drill below: try it cold first.</p></section>`;
  } else {
    let k = 0; const sec = (t, h) => `<section class="glass section"><h3><span class="n">${String(++k).padStart(2, "0")}</span>${t}</h3>${h}</section>`;
    body = [
      sec("The concept in 5 minutes", n.concept),
      sec("Requirements", `<div class="two"><div><h4>Functional</h4><ul>${n.requirements.functional.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <div><h4>Non-functional</h4><ul>${n.requirements.nonfunctional.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></div>`),
      sec("API", `<pre class="code">${esc(n.api)}</pre>`),
      sec("Data model", `<pre class="code">${esc(n.data)}</pre>`),
      sec("High-level diagram", `<div class="diagram"><pre class="mermaid">${esc(n.diagram)}</pre></div>`),
      sec("Deep dives: say these out loud", n.deepdives.map(([q, a], i) => `<details class="dd" ${i === 0 ? "open" : ""}><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")),
      sec(`The follow-up: “${esc(d.followup)}”`, `<p style="color:var(--ink2)">Answer it out loud first (2 minutes). Then check.</p>
        <button class="reveal" id="reveal">Reveal the model answer</button><div id="ans" hidden class="answer">${n.answer}</div>`),
      sec("Common mistakes", `<ul class="miss">${n.mistakes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`),
      sec("Free further reading", `<ul>${n.reading.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join("")}</ul>`),
    ].join("");
  }
  const drill = special ? "" : `<section class="glass timer" id="timer">
      <div class="lbl">The 45-minute drill</div>
      <div class="steps" id="tsteps">${STEPS.map(([s, m], i) => `${i ? '<span class="arrow">→</span>' : ""}<span class="step" data-i="${i}">${s} <span style="color:var(--ink2)">${m}m</span></span>`).join("")}</div>
      <div class="clock" id="clock">45:00</div>
      <div class="actions"><button class="btn" id="tgo">Start the 45-minute drill</button><button class="btn ghost" id="tskip">Next step</button><button class="btn ghost" id="treset">Reset</button></div>
    </section>`;
  app.innerHTML = `
    <a class="back" href="#">← All 28 days</a>
    <div class="chips"><span class="chip warn">Day ${d.id} · ${d.date}</span><span class="chip hero">Week ${d.week} · ${esc(W.title)}</span></div>
    <div class="dayhead"><div class="con" style="margin-top:16px">${esc(d.concept)}</div>
      <h2>${special ? "" : tagHTML(d.level)}${special ? esc(d.design) : "Design " + esc(d.design)}</h2></div>
    <div class="stack">${drill}${body}
      <section class="glass" style="text-align:center">
        <div class="actions" style="justify-content:center">
          <button class="btn ${store.done[d.id] ? "ghost" : ""}" id="done">${store.done[d.id] ? "✓ Done · tap to undo" : `Mark Day ${d.id} done · +${xpOf(d)} XP`}</button>
          <button class="btn amber" id="share">Share this day</button></div>
      </section>
    </div>
    <div class="nav2">${prev ? `<a class="btn ghost" href="#day-${prev.id}">← Day ${prev.id}</a>` : "<span></span>"}${next ? `<a class="btn ghost" href="#day-${next.id}">Day ${next.id} →</a>` : "<span></span>"}</div>`;
  window.scrollTo(0, 0);
  document.getElementById("done").onclick = () => { toggleDone(d.id); dayPage(d.id); };
  document.getElementById("share").onclick = () => share(`Day ${d.id} of the System Design Sprint: ${special ? d.design : "Design " + d.design}`, location.href);
  const rv = document.getElementById("reveal");
  if (rv) rv.onclick = () => { document.getElementById("ans").hidden = false; rv.remove(); };
  if (!special) bindTimer();
  if (n) renderMermaid();
}

// ───────────────────────── drill timer ─────────────────────────
let tick = null;
function bindTimer() {
  clearInterval(tick);
  let step = 0, left = STEPS[0][1] * 60, running = false;
  const clock = document.getElementById("clock"), go = document.getElementById("tgo");
  const total = () => left + STEPS.slice(step + 1).reduce((a, s) => a + s[1] * 60, 0);
  const paint = () => {
    const t = running || step || left !== STEPS[0][1] * 60 ? left : total();
    clock.textContent = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    clock.classList.toggle("run", running);
    document.querySelectorAll("#tsteps .step").forEach((el) => {
      const i = +el.dataset.i; el.classList.toggle("on", (running || step > 0) && i === step); el.classList.toggle("done", i < step);
    });
    go.textContent = running ? "Pause" : (step || left !== STEPS[0][1] * 60 ? "Resume" : "Start the 45-minute drill");
  };
  const advance = () => { if (step < STEPS.length - 1) { step++; left = STEPS[step][1] * 60; } else { running = false; clearInterval(tick); toast("Drill done. Now check the notes."); } paint(); };
  go.onclick = () => {
    running = !running; clearInterval(tick);
    if (running) tick = setInterval(() => { if (!document.getElementById("clock")) return clearInterval(tick); left--; if (left <= 0) advance(); paint(); }, 1000);
    paint();
  };
  document.getElementById("tskip").onclick = () => advance();
  document.getElementById("treset").onclick = () => { running = false; clearInterval(tick); step = 0; left = STEPS[0][1] * 60; paint(); };
  paint();
}

// ───────────────────────── helpers ─────────────────────────
async function renderMermaid() {
  try {
    if (!mermaidP) mermaidP = import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs").then((m) => {
      m.default.initialize({ startOnLoad: false, theme: "base", themeVariables: {
        darkMode: true, background: "#0E1522", primaryColor: "#151D2B", primaryTextColor: "#EEF2F7", primaryBorderColor: "#3FD0FF",
        lineColor: "#9AA7B8", secondaryColor: "#1A2435", tertiaryColor: "#0E1522", fontFamily: "-apple-system, Inter, sans-serif", fontSize: "15px" } });
      return m.default;
    });
    const mm = await mermaidP; await mm.run({ querySelector: ".mermaid" });
  } catch (e) {
    document.querySelectorAll(".mermaid").forEach((el) => el.classList.add("code"));
  }
}

async function share(text, url) {
  try { if (navigator.share) { await navigator.share({ title: "System Design Sprint 2027", text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Link copied"); } catch { prompt("Copy this link:", url); }
}

function route() {
  const m = location.hash.match(/^#day-(\d+)$/);
  if (m) dayPage(+m[1]); else home();
}
window.addEventListener("hashchange", route);
route();
