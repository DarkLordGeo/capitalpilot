import "./styles.css";
import { Orchestrator, type AgentResponse, type Section, type Operation } from "../core/orchestrator";
import { INSTITUTIONS, ORGANIZATION, type Role } from "../core/fixtures";
import { fmt } from "../core/money";

const PEOPLE: Record<Role, string> = { Initiator: "Ana Kapanadze", "Finance Manager": "Giorgi Lomidze", Treasurer: "Mariam Tsereteli", CFO: "David Abashidze", Viewer: "Auditor" };
const EXAMPLES = [
  ["Supplier payment", "Pay €4.2M to Hanseatic Components in Germany for invoice INV-2291 on Friday"],
  ["Loan comparison", "Compare the loan offers for €10M over 5 years"],
  ["Your own offers", "Compare €5M over 3 years: Alpha Bank 5.1% fee 0.5%; Beta Bank 4.8% fee 1.5%"],
  ["Risk screening", "Send $300k to Northwind Maritime in UAE for invoice INV-88"],
  ["Missing details", "Pay $250k to Acme Robotics Inc"],
  ["FX", "Convert $1.2M to EUR"],
];

let agent = new Orchestrator();
let role: Role = "Initiator";
const feed: ({ kind: "user"; text: string } | { kind: "bot"; res: AgentResponse })[] = [];
const actor = () => ({ name: PEOPLE[role], role });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const $ = (s: string) => document.querySelector(s) as HTMLElement;

function toast(msg: string, err = false) {
  const t = document.createElement("div");
  t.className = "toast" + (err ? " err" : "");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

const dotFor = (s: Operation["status"]) => ({ awaiting_approval: "d-wait", approved: "d-ok", submitted: "d-ok", file_ready: "d-file", blocked: "d-bad" })[s];
const label = (s: Operation["status"]) => ({ awaiting_approval: "Awaiting approval", approved: "Approved", submitted: "Submitted (sim)", file_ready: "File ready", blocked: "Blocked" })[s];

function sidebar() {
  const ops = [...agent.operations.values()].reverse();
  const v = agent.audit.verify();
  return `
  <div class="logo"><i>↗</i>CapitalPilot</div>
  <button class="newbtn" data-act="new">＋ New conversation</button>
  <div><h4>Acting as</h4>
    <select id="role">${(Object.keys(PEOPLE) as Role[]).map((r) => `<option ${r === role ? "selected" : ""}>${r}</option>`).join("")}</select>
    <div class="muted" style="margin-top:6px">${esc(PEOPLE[role])} · ${esc(ORGANIZATION.name)}</div></div>
  <div><h4>Operations</h4>${ops.length ? ops.map((o) => `<div class="item"><span class="dot ${dotFor(o.status)}"></span>${esc(o.title)}<small>${label(o.status)}</small></div>`).join("") : `<div class="muted">None yet</div>`}</div>
  <div><h4>Integrations</h4>${INSTITUTIONS.map((i) => `<div class="item"><span class="dot d-ok"></span>${esc(i.name)}<small>${i.adapter === "mock-api" ? "API" : "File"}</small></div>`).join("")}
    <div class="item"><span class="dot d-ok"></span>Screening (mock)<small>API</small></div></div>
  <div><h4>Audit trail</h4><div class="muted">${agent.audit.all().length} events · chain ${v.ok ? "verified ✓" : "BROKEN at " + v.brokenAt}</div>
    <button class="linkbtn" data-act="audit">View events</button></div>
  <div class="muted" style="margin-top:auto">Simulation: fictional banks, accounts and rates. Rule-based interpreter; deterministic calculations. No money moves.</div>`;
}

function section(s: Section): string {
  switch (s.type) {
    case "kv":
      return `<div class="card"><h3>${esc(s.title)}</h3><div class="body"><dl class="kv">${s.rows.map((r) => `<dt>${esc(r.k)}</dt><dd>${esc(r.v)}${r.tag ? `<span class="tag t-${r.tag}">${r.tag}</span>` : ""}</dd>`).join("")}</dl></div></div>`;
    case "table":
      return `<div class="card"><h3>${esc(s.title)}</h3><div class="tbl"><table><thead><tr>${s.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${s.rows.map((r, i) => `<tr class="${i === s.highlight ? "hl" : ""}">${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${s.note ? `<div class="note">${esc(s.note)}</div>` : ""}</div>`;
    case "findings":
      return s.items.length ? `<div class="card"><h3>${esc(s.title)}</h3><div class="body">${s.items.map((f) => `<div class="f f-${f.level}"><i>${f.level === "blocker" ? "⛔" : f.level === "warning" ? "!" : "✓"}</i><span>${esc(f.message)}</span></div>`).join("")}</div></div>` : "";
    case "skills":
      return `<div class="card"><h3>${esc(s.title)}</h3><div class="body skills">${s.items.map((k) => `<span class="sk ${k.status === "ran" ? "ran" : ""}" title="${esc(k.id)}">${esc(k.name)}</span>`).join("")}</div></div>`;
    case "list":
      return `<div class="card"><h3>${esc(s.title)}</h3><div class="body"><ul class="clean">${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div></div>`;
    case "approval":
      return `<div class="card" id="op-${s.operationId}">${approvalCard(s.operationId)}</div>`;
  }
}

function approvalCard(id: string): string {
  const op = agent.operations.get(id)!;
  const next = op.requiredRoles.find((r) => !op.approvals.some((a) => a.role === r));
  const canApprove = op.status === "awaiting_approval" && next === role;
  const done = ["approved", "submitted", "file_ready"].includes(op.status);
  return `<h3>Approval & execution <span class="status st-${op.status}">${label(op.status)}</span></h3><div class="body">
    <div class="timeline">
      <div class="tl ok"><b>Initiated</b><small>${esc(op.initiator.name)} · ${op.initiator.role}</small></div>
      ${op.requiredRoles.map((r) => { const a = op.approvals.find((x) => x.role === r); return `<div class="tl ${a ? "ok" : r === next && op.status !== "blocked" ? "next" : ""}"><b>${r}</b><small>${a ? `✓ ${esc(a.name)}` : op.status === "blocked" ? "On hold" : "Pending"}</small></div>`; }).join("")}
      <div class="tl ${op.status === "submitted" || op.status === "file_ready" ? "ok" : ""}"><b>Bank</b><small>${op.submission ? esc(op.submission.status.replace("_", " ").toLowerCase()) : "Not sent"}</small></div>
    </div>
    ${op.status === "blocked" ? `<div class="f f-blocker"><i>⛔</i><span>${esc(op.blockers[0])}</span></div>` : `
    <div class="actions">
      <button class="btn" data-act="approve" data-op="${op.id}" ${canApprove ? "" : "disabled"}>Approve as ${role}</button>
      <button class="btn o" data-act="file" data-op="${op.id}" ${done ? "" : "disabled"}>Download ${op.plan.institution.painVersion}</button>
      <button class="btn g" data-act="submit" data-op="${op.id}" ${done && !op.submission ? "" : "disabled"}>Send to ${esc(op.plan.institution.name)}</button>
    </div>
    ${op.status === "awaiting_approval" ? `<div class="note" style="padding:8px 0 0">${next === role ? "You can approve this step." : `Switch “Acting as” to <b>${next}</b> in the sidebar to approve. Dual control: the initiator can't approve.`}</div>` : ""}
    ${op.submission ? `<div class="note" style="padding:8px 0 0">${esc(op.submission.message)}${op.submission.reference ? ` Ref ${esc(op.submission.reference)}.` : ""}</div>` : ""}
    ${op.file ? `<pre class="xml">${esc(op.file.xml)}</pre>` : ""}`}
  </div>`;
}

function bot(r: AgentResponse): string {
  return `<div class="bot">
    <div class="summary">${esc(r.summary)}</div>
    ${r.questions.length ? `<div class="q"><b>I need a few details</b><ul class="clean">${r.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul></div>` : ""}
    <details class="card"><summary>Agent trace · ${r.trace.filter((t) => t.status !== "skipped").length}/10 steps</summary>
      <div class="trace">${r.trace.map((t) => `<div class="step s-${t.status}"><b><span class="n">${t.n}</span>${t.label}</b><small>${esc(t.detail || t.status)}</small></div>`).join("")}</div></details>
    ${r.sections.map(section).join("")}
    ${r.nextSteps.length ? `<div class="card"><h3>Next steps</h3><div class="body"><ul class="clean">${r.nextSteps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div></div>` : ""}
    ${r.assumptions.length ? `<details class="card"><summary>Assumptions (${r.assumptions.length})</summary><div class="body"><ul class="clean">${r.assumptions.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div></details>` : ""}
  </div>`;
}

function render() {
  $("#side").innerHTML = sidebar();
  $("#feedwrap").innerHTML = feed.length
    ? feed.map((m) => (m.kind === "user" ? `<div class="user">${esc(m.text)}</div>` : bot(m.res))).join("")
    : `<div class="hero"><h1>Describe the financial operation.</h1><p>CapitalPilot extracts the details, runs the right skills, calculates with deterministic code, flags risks, and routes anything sensitive for human approval.</p>
       <div class="chips">${EXAMPLES.map(([t, p]) => `<button class="chip" data-prompt="${esc(p)}"><span>${t}</span>${esc(p)}</button>`).join("")}</div></div>`;
  ($("#role") as HTMLSelectElement).onchange = (e) => { role = (e.target as HTMLSelectElement).value as Role; render(); toast(`Now acting as ${role} (${PEOPLE[role]})`); };
}

function send(text: string) {
  if (!text.trim()) return;
  feed.push({ kind: "user", text });
  try { feed.push({ kind: "bot", res: agent.handle(text, actor()) }); }
  catch (e) { toast((e as Error).message, true); }
  render();
  requestAnimationFrame(() => { const f = $(".feed"); f.scrollTop = f.scrollHeight; });
}

function download(name: string, content: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: "application/xml" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function act(kind: string, id?: string) {
  try {
    if (kind === "new") { agent = new Orchestrator(); feed.length = 0; render(); return; }
    if (kind === "audit") {
      feed.push({ kind: "bot", res: { id: "audit", intent: "help", summary: `Audit trail: ${agent.audit.all().length} hash-chained events. Integrity ${agent.audit.verify().ok ? "verified" : "FAILED"}.`, trace: [], questions: [], nextSteps: [], assumptions: [],
        sections: [{ type: "table", title: "Events (newest first)", head: ["#", "Time", "Event", "Actor", "Hash"], rows: [...agent.audit.all()].reverse().slice(0, 40).map((e) => [String(e.seq), e.at.slice(11, 19), e.type, e.actor, e.hash.slice(0, 12) + "…"]) }] } });
      render(); return;
    }
    if (!id) return;
    if (kind === "approve") { agent.approve(id, actor()); toast(`Approved by ${role}`); }
    if (kind === "file") { const op = agent.generateFile(id, actor()); download(op.file!.filename, op.file!.xml); }
    if (kind === "submit") { const op = agent.submit(id, actor()); toast(op.submission!.message); }
    $("#side").innerHTML = sidebar();
    ($("#role") as HTMLSelectElement).onchange = (e) => { role = (e.target as HTMLSelectElement).value as Role; render(); };
    const el = document.getElementById(`op-${id}`);
    if (el) el.innerHTML = approvalCard(id);
  } catch (e) { toast((e as Error).message, true); }
}

document.getElementById("app")!.innerHTML = `
<div class="app">
  <aside class="side" id="side"></aside><div class="scrim" id="scrim"></div>
  <main class="main">
    <div class="top"><button class="menu" id="menu">☰</button><b>CapitalPilot</b><span class="badge">SIMULATION</span></div>
    <div class="feed"><div class="wrap" id="feedwrap"></div></div>
    <div class="composer"><form id="form"><textarea id="input" rows="1" placeholder="e.g. Pay €4.2M to Hanseatic Components for invoice INV-2291 on Friday"></textarea><button type="submit">↑</button></form></div>
  </main>
</div>`;

document.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest("[data-act],[data-prompt]") as HTMLElement | null;
  if (!t) return;
  if (t.dataset.prompt) send(t.dataset.prompt);
  else act(t.dataset.act!, t.dataset.op);
  if (t.closest(".side")) { $("#side").classList.remove("open"); $("#scrim").classList.remove("open"); }
});
$("#menu").onclick = () => { $("#side").classList.add("open"); $("#scrim").classList.add("open"); };
$("#scrim").onclick = () => { $("#side").classList.remove("open"); $("#scrim").classList.remove("open"); };
const input = $("#input") as HTMLTextAreaElement;
$("#form").onsubmit = (e) => { e.preventDefault(); const v = input.value; input.value = ""; send(v); };
input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#form").dispatchEvent(new Event("submit", { cancelable: true })); } };
render();
void fmt;
