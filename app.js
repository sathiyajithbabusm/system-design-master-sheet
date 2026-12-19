// System Design Master Sheet · Tech Pillls
const KEY = "sds2027-progress-v1";
const STEPS = [["Requirements", 5], ["API", 5], ["Data", 5], ["Diagram", 10], ["Deep dive", 15], ["Follow-up", 5]];
const app = document.getElementById("app");
const store = load();
const ui = { level: "all", q: "" };
let mermaidP = null;

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || { done: {} }; } catch { return { done: {} }; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch {} }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const tagHTML = (l) => `<span class="tag ${l}">${l}</span>`;
const doneCount = () => DESIGNS.filter((d) => store.done[d.id]).length;

function toast(msg) {
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
}
function toggleDone(id) {
  if (store.done[id]) delete store.done[id]; else store.done[id] = 1;
  save(); if (store.done[id]) toast(`Practised · ${doneCount()}/26`);
}

// ───────────────────────── home ─────────────────────────
function home(keepScroll) {
  const y = window.scrollY;
  const n = doneCount();
  app.innerHTML = `
  <section class="hero">
    <div class="chips"><span class="chip warn">System Design Master Sheet</span><span class="chip ok">Free</span></div>
    <h1>Start <span class="y">2027</span><span class="l2">system‑design interview‑ready.</span></h1>
    <p class="sub">26 classic interview designs, each with the concept, requirements, API, data model, diagram, deep dives, the interviewer's follow-up with a model answer, and free reading. Plus the 5-step framework, a numbers cheat sheet and a mock kit.</p>
    <div class="tags"><span class="legend">${tagHTML("E")} Easy</span><span class="legend">${tagHTML("M")} Medium</span><span class="legend">${tagHTML("H")} Hard</span><span class="legend" style="opacity:.75">· our level</span></div>
  </section>

  <section class="glass">
    <div class="lbl">Your progress (saved on this device)</div>
    <div class="bar"><i style="width:${(100 * n / 26).toFixed(1)}%"></i></div>
    <div class="countdown">${n ? `<b>${n}</b> of 26 designs practised${n === 26 ? " · all done 🎉" : ""}` : "Tick a design when you've practised it out loud."}</div>
  </section>

  <section class="glass" style="margin-top:14px">
    <div class="lbl">How to answer any design question · 45 min</div>
    <div class="steps">${STEPS.map(([s, m], i) => `${i ? '<span class="arrow">→</span>' : ""}<span class="step">${s} <span style="color:var(--ink2)">${m}m</span></span>`).join("")}</div>
    <details class="dd"><summary>What to say in each step</summary>
      <ol>
        <li><b>Requirements (5 min)</b>: what must it do (3–4 features), what must it be (fast? consistent? how big?). Ask; don't assume.</li>
        <li><b>API (5 min)</b>: the 3–5 calls the client makes. Inputs and outputs.</li>
        <li><b>Data (5 min)</b>: the main tables or objects and their keys. How you'll look things up.</li>
        <li><b>Diagram (10 min)</b>: client → load balancer → services → storage. Walk one request end to end.</li>
        <li><b>Deep dive (15 min)</b>: the 1–2 hardest parts. Name the trade-off and what you choose.</li>
        <li><b>Follow-up (5 min)</b>: the interviewer pushes ("what if 10×?"). Stay calm, think out loud.</li>
      </ol></details>
  </section>

  <div class="filters">
    <input id="q" type="search" placeholder="Search: cache, Kafka, Uber…" value="${esc(ui.q)}" aria-label="Search designs">
    <div class="seg">${["all", "E", "M", "H"].map((l) => `<button data-l="${l}" class="${ui.level === l ? "on" : ""}">${l === "all" ? "All" : l}</button>`).join("")}</div>
  </div>
  <div id="list"></div>

  <section class="glass" style="margin-top:22px">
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
    <p style="color:var(--ink2);font-size:13px;margin:8px 0 0">Order-of-magnitude figures for interview estimates, not benchmarks.</p>
  </section>

  <section class="glass section" style="margin-top:14px">
    <div class="lbl">Mock interview kit</div>
    <details class="dd"><summary>Interviewer script (45 min), for a friend to read</summary>
      <ol><li><b>0–5 min</b>: "Design &lt;any design from this sheet&gt;." Answer only what's asked.</li>
      <li><b>5–10</b>: expect requirements and rough numbers. If missing, ask "How many users?"</li>
      <li><b>10–25</b>: API, data, diagram. Ask "Walk me through one request end to end."</li>
      <li><b>25–40</b>: push on one weak spot. Use that design's follow-up, then "What breaks at 10×?"</li>
      <li><b>40–45</b>: "What would you change with one more week?"</li></ol></details>
    <details class="dd"><summary>Scorecard (0–2 each, 8+ of 10 = ready)</summary>
      <ul><li>Asked about requirements and scale before drawing</li><li>API and data model match the requirements</li>
      <li>Diagram has a clear read path and write path</li><li>Named at least 2 trade-offs, and what was chosen</li>
      <li>Answered the follow-up calmly, thinking out loud</li></ul></details>
  </section>

  <section class="glass" style="margin-top:14px;text-align:center">
    <p style="margin:0 0 12px">Preparing with a friend? Send it to them, and mock each other with the kit above.</p>
    <div class="actions" style="justify-content:center"><button class="btn amber" id="share">Share the sheet</button>
    <a class="btn ghost" href="https://github.com/sathiyajithbabusm/system-design-master-sheet" target="_blank" rel="noopener">⭐ Star on GitHub</a></div>
  </section>`;
  renderList();
  const q = document.getElementById("q");
  q.oninput = () => { ui.q = q.value; renderList(); };
  app.querySelectorAll(".seg button").forEach((b) => b.onclick = () => {
    ui.level = b.dataset.l; app.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b)); renderList();
  });
  document.getElementById("share").onclick = () => share("Start 2027 system-design interview-ready: a free System Design Master Sheet", location.href.split("#")[0]);
  if (keepScroll) window.scrollTo(0, y);
}

function matches(d) {
  if (ui.level !== "all" && d.level !== ui.level) return false;
  const q = ui.q.trim().toLowerCase(); if (!q) return true;
  return [d.design, d.concept, d.followup].join(" ").toLowerCase().includes(q);
}

function renderList() {
  const list = document.getElementById("list");
  const html = GROUPS.map((g) => {
    const ds = DESIGNS.filter((d) => d.group === g.n && matches(d));
    if (!ds.length) return "";
    return `<div class="weekhead"><div class="num">${g.n}</div><div><b>${g.title}</b><span>${g.blurb}</span></div></div>${ds.map(rowHTML).join("")}`;
  }).join("");
  list.innerHTML = html || `<p style="color:var(--ink2);text-align:center;margin:24px 0">Nothing matches. Try another word.</p>`;
  list.querySelectorAll(".check").forEach((b) => b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleDone(+b.dataset.id); home(true); });
}

function rowHTML(d) {
  const cls = ["row", store.done[d.id] ? "done" : ""].join(" ");
  return `<a class="${cls}" href="#design-${d.id}">
    <div class="dpill">#${pad(d.id)}</div>
    <div><div class="con">${esc(d.concept)}</div>
      <div class="des">${tagHTML(d.level)}Design ${esc(d.design)}</div>
      <div class="fu"><i>follow-up:</i> ${esc(d.followup)}</div></div>
    <div class="right"><button class="check ${store.done[d.id] ? "on" : ""}" data-id="${d.id}" aria-label="Mark design ${d.id} practised">${store.done[d.id] ? "✓" : ""}</button></div></a>`;
}

// ───────────────────────── design page ─────────────────────────
function designPage(id) {
  const d = DESIGNS.find((x) => x.id === id); if (!d) return home();
  const g = GROUPS[d.group - 1], n = d.notes;
  const prev = DESIGNS.find((x) => x.id === id - 1), next = DESIGNS.find((x) => x.id === id + 1);
  let k = 0; const sec = (t, h) => `<section class="glass section"><h3><span class="n">${pad(++k)}</span>${t}</h3>${h}</section>`;
  const body = [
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
  app.innerHTML = `
    <a class="back" href="#">← All 26 designs</a>
    <div class="chips"><span class="chip warn">#${pad(d.id)} of 26</span><span class="chip hero">${esc(g.title)}</span></div>
    <div class="dayhead"><div class="con" style="margin-top:16px">${esc(d.concept)}</div>
      <h2>${tagHTML(d.level)}Design ${esc(d.design)}</h2></div>
    <div class="stack">
      <section class="glass timer">
        <div class="lbl">Try it cold first · the 45-minute drill</div>
        <div class="steps" id="tsteps">${STEPS.map(([s, m], i) => `${i ? '<span class="arrow">→</span>' : ""}<span class="step" data-i="${i}">${s} <span style="color:var(--ink2)">${m}m</span></span>`).join("")}</div>
        <div class="clock" id="clock">45:00</div>
        <div class="actions"><button class="btn" id="tgo">Start the drill</button><button class="btn ghost" id="tskip">Next step</button><button class="btn ghost" id="treset">Reset</button></div>
      </section>
      ${body}
      <section class="glass" style="text-align:center">
        <div class="actions" style="justify-content:center">
          <button class="btn ${store.done[d.id] ? "ghost" : ""}" id="done">${store.done[d.id] ? "✓ Practised · tap to undo" : "Mark as practised"}</button>
          <button class="btn amber" id="share">Share this design</button></div>
      </section>
    </div>
    <div class="nav2">${prev ? `<a class="btn ghost" href="#design-${prev.id}">← ${esc(prev.design)}</a>` : "<span></span>"}${next ? `<a class="btn ghost" href="#design-${next.id}">${esc(next.design)} →</a>` : "<span></span>"}</div>`;
  window.scrollTo(0, 0);
  document.getElementById("done").onclick = () => { toggleDone(d.id); designPage(d.id); };
  document.getElementById("share").onclick = () => share(`System design: Design ${d.design} (concept, diagram, follow-up + model answer)`, location.href);
  const rv = document.getElementById("reveal");
  rv.onclick = () => { document.getElementById("ans").hidden = false; rv.remove(); };
  bindTimer(); renderMermaid();
}

// ───────────────────────── drill timer ─────────────────────────
let tick = null;
function bindTimer() {
  clearInterval(tick);
  const first = STEPS[0][1] * 60;
  let step = 0, left = first, running = false, started = false;
  const clock = document.getElementById("clock"), go = document.getElementById("tgo");
  const paint = () => {
    const t = started ? left : STEPS.reduce((a, s) => a + s[1] * 60, 0);
    clock.textContent = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    clock.classList.toggle("run", running);
    document.querySelectorAll("#tsteps .step").forEach((el) => {
      const i = +el.dataset.i; el.classList.toggle("on", started && i === step); el.classList.toggle("done", i < step);
    });
    go.textContent = running ? "Pause" : started ? "Resume" : "Start the drill";
  };
  const advance = () => {
    started = true;
    if (step < STEPS.length - 1) { step++; left = STEPS[step][1] * 60; }
    else { running = false; clearInterval(tick); toast("Drill done. Now check the notes."); }
    paint();
  };
  go.onclick = () => {
    started = true; running = !running; clearInterval(tick);
    if (running) tick = setInterval(() => { if (!document.getElementById("clock")) return clearInterval(tick); left--; if (left <= 0) advance(); paint(); }, 1000);
    paint();
  };
  document.getElementById("tskip").onclick = advance;
  document.getElementById("treset").onclick = () => { running = false; started = false; clearInterval(tick); step = 0; left = first; paint(); };
  paint();
}

// ───────────────────────── helpers ─────────────────────────
async function renderMermaid() {
  try {
    if (!mermaidP) mermaidP = import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs").then((m) => {
      m.default.initialize({ startOnLoad: false, theme: "base", themeVariables: {
        darkMode: true, background: "#0E1522", primaryColor: "#151D2B", primaryTextColor: "#EEF2F7", primaryBorderColor: "#3FD0FF",
        lineColor: "#9AA7B8", secondaryColor: "#1A2435", tertiaryColor: "#0E1522", edgeLabelBackground: "#0E1522", fontFamily: "-apple-system, Inter, sans-serif", fontSize: "15px" } });
      return m.default;
    });
    const mm = await mermaidP; await mm.run({ querySelector: ".mermaid" });
    document.querySelectorAll(".diagram").forEach((box) => {
      const svg = box.querySelector("svg"); if (!svg) return;
      const hint = document.createElement("div"); hint.className = "zoomhint"; hint.textContent = "Tap to enlarge"; box.appendChild(hint);
      box.onclick = () => {
        const vb = svg.viewBox.baseVal, ov = document.createElement("div"); ov.className = "zoom";
        const c = svg.cloneNode(true); c.removeAttribute("style"); c.setAttribute("width", Math.round(vb.width * 1.15)); c.setAttribute("height", Math.round(vb.height * 1.15));
        ov.innerHTML = '<button class="btn zclose">Close ✕</button>'; const wrap = document.createElement("div"); wrap.className = "zwrap"; wrap.appendChild(c); ov.appendChild(wrap);
        ov.querySelector(".zclose").onclick = () => ov.remove(); document.body.appendChild(ov); wrap.scrollLeft = (wrap.scrollWidth - wrap.clientWidth) / 2;
      };
    });
  } catch (e) {
    document.querySelectorAll(".mermaid").forEach((el) => el.classList.add("code"));
  }
}

async function share(text, url) {
  try { if (navigator.share) { await navigator.share({ title: "System Design Master Sheet", text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Link copied"); } catch { prompt("Copy this link:", url); }
}

function route() {
  const m = location.hash.match(/^#(?:design|day)-(\d+)$/);
  if (m) designPage(+m[1]); else home();
}
window.addEventListener("hashchange", route);
route();
