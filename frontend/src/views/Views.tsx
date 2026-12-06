import * as React from "react";
import { AlertTriangle, Boxes, CheckCircle2, FileText, Layers, RotateCcw, ShieldCheck, XCircle } from "lucide-react";
import { api, type Approval, type Dashboard, type DocAnalysis, type DocumentRec, type Operation, type SkillInfo } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn, KIND, money, when } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Empty, SevBadge, Spinner, StatusBadge } from "@/components/ui";
import { Chart } from "@/components/Blocks";
import { OperationPanel } from "@/views/Workspace";

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const s = useStore();
  const [data, setData] = React.useState<T | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => { fn().then(setData).catch((e) => setErr(e.message)); /* eslint-disable-next-line */ }, [s.tick, ...deps]);
  return { data, err };
}

const Page = ({ title, sub, right, children }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode }) => (
  <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[1280px] px-6 py-6">
    <div className="mb-5 flex items-end justify-between gap-4"><div><h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-0.5 text-[13px] text-muted">{sub}</p>}</div>{right}</div>
    {children}
  </div></div>
);

const Kpi = ({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) => (
  <Card className="px-4 py-3"><div className="text-[12px] text-muted">{label}</div><div className={cn("num mt-1 text-[22px] font-semibold tracking-tight", tone)}>{value}</div>{sub && <div className="text-[11.5px] text-dim">{sub}</div>}</Card>
);

export function DashboardView() {
  const s = useStore();
  const { data: d, err } = useLoad<Dashboard>(api.dashboard, []);
  if (err) return <Page title="Overview"><Card className="p-4 text-bad">{err}</Card></Page>;
  if (!d) return <div className="grid h-full place-items-center"><Spinner /></div>;
  const k = d.kpis;
  return (
    <Page title="Financial overview" sub={`${s.ctx?.company.name} · group view in EUR · demo date ${s.ctx?.demo_date}`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total assets (cash)" value={money(k.total_assets_eur, "EUR", true)} sub="3 accounts, 3 banks" />
        <Kpi label="Available liquidity" value={money(k.available_liquidity_eur, "EUR", true)} sub={`Buffer policy ${money(s.ctx?.company.liquidity_buffer.amount ?? 0, "EUR", true)}`} />
        <Kpi label="Pending payments" value={money(k.pending_payments_eur, "EUR", true)} sub={`${k.pending_payments_count} in workflow`} />
        <Kpi label="Upcoming obligations" value={money(k.upcoming_obligations_eur, "EUR", true)} sub={`${k.upcoming_obligations_count} scheduled`} />
        <Kpi label="Proposed loan exposure" value={k.loan_exposure_proposed ? money(k.loan_exposure_proposed.amount, k.loan_exposure_proposed.currency, true) : "—"} sub={`${k.loan_exposure_proposed?.offers ?? 0} offers under review`} />
        <Kpi label="Liquidity risk" value={k.risk_level} sub={`score ${k.risk_score}/100`} tone={k.risk_level === "high" ? "text-bad" : k.risk_level === "medium" ? "text-warn" : "text-ok"} />
        <Kpi label="Approvals pending" value={String(d.approvals.filter((a) => a.status === "pending").length)} sub="simulated workflows" />
        <Kpi label="Operations" value={String(d.recent_operations.length)} sub="this demo session" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Projected group liquidity · 45 days" />
          <div className="p-3"><Chart height={230} b={{ type: "chart", title: "", chart: "area", unit: "EUR", series: [{ key: "value", label: "EUR" }], reference: Number(s.ctx?.company.liquidity_buffer.amount ?? 0),
            data: d.projection.map((p) => ({ x: p.date.slice(5), value: Number(p.total_eur) })) }} /></div></Card>
        <Card><CardHeader title="Risk alerts" icon={<AlertTriangle className="h-4 w-4 text-warn" />} />
          <ul className="divide-y divide-line">{d.risk_alerts.map((f, i) => <li key={i} className="flex gap-2 px-4 py-2.5 text-[12.5px]"><SevBadge s={f.severity} /><span className="text-fg/90">{f.text}</span></li>)}</ul></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Accounts" />
          <table className="w-full text-[12.5px]"><tbody>{d.positions.map((p) => (
            <tr key={p.account_id} className="border-b border-line/60 last:border-0"><td className="px-4 py-2"><div className="font-medium">{p.name}</div><div className="text-[11px] text-dim">{p.bank}{p.stale && " · feed delayed"}</div></td>
              <td className="num px-4 py-2 text-right">{money(p.available, p.currency)}<div className="text-[11px] text-dim">{money(p.available_eur, "EUR")}</div></td></tr>))}</tbody></table></Card>
        <Card><CardHeader title="Upcoming obligations" />
          <table className="w-full text-[12.5px]"><tbody>{d.obligations.map((o) => (
            <tr key={o.id} className="border-b border-line/60 last:border-0"><td className="num px-4 py-2 text-muted">{o.due}</td><td className="px-2 py-2">{o.description}</td><td className="num px-4 py-2 text-right">{money(o.amount, o.currency)}</td></tr>))}</tbody></table></Card>
        <Card><CardHeader title="Approval requests" right={<Button size="sm" variant="ghost" onClick={() => s.go("approvals")}>Open</Button>} />
          {d.approvals.length === 0 ? <div className="px-4 py-6 text-[13px] text-muted">No approval requests yet. Submit an operation from the workspace.</div> :
            <ul className="divide-y divide-line">{d.approvals.map((a) => <li key={a.id} className="flex items-center gap-2 px-4 py-2.5 text-[13px]"><span className="truncate">{a.title}</span><span className="ml-auto"><StatusBadge status={a.status} /></span></li>)}</ul>}</Card>
        <Card><CardHeader title="Recent operations & transactions" />
          <ul className="divide-y divide-line">
            {d.recent_operations.map((o) => <li key={o.id}><button className="flex w-full items-center gap-2 px-4 py-2 text-left text-[13px] hover:bg-panel2" onClick={() => s.go("workspace", { conversationId: o.conversation_id, operationId: o.id })}><Badge>{KIND[o.kind]}</Badge><span className="truncate">{o.title}</span><span className="ml-auto"><StatusBadge status={o.status} /></span></button></li>)}
            {d.recent_transactions.slice(0, 6).map((t) => <li key={t.id} className="flex items-center gap-2 px-4 py-2 text-[12.5px]"><span className="num text-dim">{t.date}</span><span className="truncate">{t.beneficiary}</span><span className="num ml-auto">{money(t.amount, t.currency)}</span></li>)}
          </ul></Card>
      </div>
    </Page>
  );
}

export function OperationsView() {
  const s = useStore();
  const { data } = useLoad<Operation[]>(api.operations, []);
  const [sel, setSel] = React.useState<Operation | null>(null);
  return (
    <Page title="Operations" sub="Every analysis and plan the agent produced, with its skills, files and status.">
      {!data ? <Spinner /> : data.length === 0 ? <Card><Empty icon={<Layers className="h-8 w-8" />} title="No operations yet" text="Run a scenario in the agent workspace." action={<Button size="sm" onClick={() => s.go("workspace")}>Open workspace</Button>} /></Card> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card><ul className="divide-y divide-line">{data.map((o) => (
            <li key={o.id}><button onClick={() => setSel(o)} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-panel2", sel?.id === o.id && "bg-panel2")}>
              <Badge>{KIND[o.kind]}</Badge><div className="min-w-0"><div className="truncate text-[13px] font-medium">{o.title}</div><div className="text-[11px] text-dim">{o.id} · {when(o.updated_at)}</div></div>
              <span className="ml-auto"><StatusBadge status={o.status} /></span></button></li>))}</ul></Card>
          <Card className="h-[70vh] overflow-hidden">{sel ? <OperationPanel op={sel} /> : <Empty icon={<Layers className="h-7 w-7" />} title="Select an operation" />}</Card>
        </div>
      )}
    </Page>
  );
}

export function ApprovalsView() {
  const s = useStore();
  const { data } = useLoad<Approval[]>(api.approvals, []);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [comment, setComment] = React.useState<Record<string, string>>({});
  const user = s.ctx?.users.find((u) => u.id === s.userId);
  const act = async (a: Approval, d: "approve" | "reject") => {
    setBusy(a.id + d);
    try { const r = await api.decide(a.id, s.userId, d, comment[a.id]); s.toast(r.status === "approved" ? "Workflow approved (simulated — no transfer executed)" : d === "approve" ? "Approved. Next signer notified." : "Rejected", d === "approve" ? "ok" : "info"); s.refresh(); }
    catch (e) { s.toast((e as Error).message, "bad"); } finally { setBusy(null); }
  };
  return (
    <Page title="Approvals" sub={`Acting as ${user?.name} (${user?.title}). Switch user in the top bar to sign other steps. Approvals are simulated and never authorize real transfers.`}>
      {!data ? <Spinner /> : data.length === 0 ? <Card><Empty icon={<CheckCircle2 className="h-8 w-8" />} title="No approval requests" text="Plan a payment or compare loans, then submit it for approval." /></Card> : (
        <div className="space-y-3">{data.map((a) => {
          const step = a.steps.find((x) => x.status === "pending");
          const canSign = a.status === "pending" && step && user?.roles.includes(step.role) && user.id !== a.initiator;
          return (
            <Card key={a.id}>
              <CardHeader title={<span>{a.title} <span className="ml-1 text-dim">· {a.amount}</span></span>} right={<StatusBadge status={a.status} />} />
              <div className="px-4 py-3">
                <div className="text-[11.5px] text-dim">{a.id} · policies {a.policies.map((p) => `${p.id} (${p.name})`).join(", ")} · requested {when(a.created_at)}</div>
                <ol className="mt-3 flex flex-wrap items-stretch gap-2">{a.steps.map((st, i) => (
                  <li key={i} className={cn("min-w-[180px] rounded-md border px-3 py-2", st.status === "approved" ? "border-ok/30 bg-ok/[0.05]" : st.status === "rejected" ? "border-bad/30 bg-bad/[0.05]" : st === step ? "border-accent/40 bg-accent/[0.05]" : "border-line")}>
                    <div className="flex items-center gap-1.5 text-[13px] font-medium">{st.status === "approved" ? <CheckCircle2 className="h-3.5 w-3.5 text-ok" /> : st.status === "rejected" ? <XCircle className="h-3.5 w-3.5 text-bad" /> : <span className="num text-[11px] text-dim">{i + 1}</span>}{st.user_name}</div>
                    <div className="text-[11.5px] text-muted">{st.title}</div>
                    {st.decided_at && <div className="text-[11px] text-dim">{st.status} {when(st.decided_at)}</div>}{st.comment && <div className="text-[11.5px] text-fg/80">“{st.comment}”</div>}
                  </li>))}</ol>
                {a.status === "pending" && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input value={comment[a.id] ?? ""} onChange={(e) => setComment((c) => ({ ...c, [a.id]: e.target.value }))} placeholder="Comment (required to reject)"
                      className="h-8 min-w-[220px] flex-1 rounded-md border border-line bg-bg px-2.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/50" />
                    <Button size="sm" variant="success" onClick={() => act(a, "approve")} loading={busy === a.id + "approve"} data-action="approve">Approve</Button>
                    <Button size="sm" variant="danger" onClick={() => act(a, "reject")} loading={busy === a.id + "reject"}>Reject</Button>
                    {!canSign && <span className="text-[12px] text-warn">Waiting for {step?.user_name} — switch user to sign.</span>}
                  </div>
                )}
                {a.status === "approved" && <div className="mt-3 flex items-center gap-2 text-[12.5px] text-ok"><ShieldCheck className="h-4 w-4" />All signatures collected. Simulated bank acknowledgement recorded — no real transfer executed.</div>}
              </div>
            </Card>
          );
        })}</div>
      )}
    </Page>
  );
}

export function DocumentsView() {
  const s = useStore();
  const { data } = useLoad<DocumentRec[]>(api.documents, []);
  const [sel, setSel] = React.useState<DocumentRec | null>(null);
  const [text, setText] = React.useState("");
  const [res, setRes] = React.useState<DocAnalysis | null>(null);
  const [busy, setBusy] = React.useState(false);
  const analyze = async (t: string, title: string) => {
    setBusy(true);
    try { setRes(await api.analyzeDoc(t, title)); } catch (e) { s.toast((e as Error).message, "bad"); } finally { setBusy(false); }
  };
  return (
    <Page title="Documents" sub="Fictional invoices, contracts and term sheets. Document intelligence extracts amounts, rates, dates and key clauses.">
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card><ul className="divide-y divide-line">{data?.map((d) => (
          <li key={d.id}><button onClick={() => { setSel(d); setText(d.text); setRes(null); }} className={cn("flex w-full items-start gap-2 px-4 py-2.5 text-left hover:bg-panel2", sel?.id === d.id && "bg-panel2")}>
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><div><div className="text-[13px] font-medium">{d.title}</div><div className="text-[11px] text-dim">{d.type.replace("_", " ")} · {d.date}</div></div></button></li>))}</ul></Card>
        <div className="space-y-3">
          <Card><CardHeader title={sel?.title ?? "Paste any financial document"} right={<Button size="sm" onClick={() => analyze(text, sel?.title ?? "Pasted document")} loading={busy} disabled={text.trim().length < 10}>Analyze</Button>} />
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} placeholder="Select a document or paste a term sheet, invoice or contract…" className="w-full resize-y bg-transparent p-4 font-mono text-[12px] text-fg/85 focus:outline-none" /></Card>
          {res && (<>
            <Card><CardHeader title="Extracted values" right={<span className="text-[12px] text-muted">{res.summary}</span>} />
              <dl className="divide-y divide-line text-[13px]">{Object.entries(res.extracted).map(([k, v]) => <div key={k} className="grid grid-cols-[140px_1fr] px-4 py-2"><dt className="capitalize text-muted">{k}</dt><dd className="num">{v.length ? v.join(", ") : "—"}</dd></div>)}</dl></Card>
            <Card><CardHeader title="Key clauses" /><ul className="divide-y divide-line">{res.clauses.map((c, i) => <li key={i} className="flex gap-3 px-4 py-2 text-[13px]"><Badge className="shrink-0 capitalize">{c.category.replace("_", " ")}</Badge>{c.text}</li>)}</ul></Card>
          </>)}
        </div>
      </div>
    </Page>
  );
}

export function SkillsView() {
  const { data } = useLoad<SkillInfo[]>(api.skills, []);
  return (
    <Page title="Skills" sub="Independent, schema-validated modules the agent composes per request. Add a skill without touching the orchestrator.">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data?.map((k) => (
        <Card key={k.id} className="flex flex-col"><CardHeader title={k.name} icon={<Boxes className="h-4 w-4 text-accent" />} right={<code className="text-[11px] text-dim">{k.id}</code>} />
          <div className="flex-1 px-4 py-3 text-[13px] text-muted">{k.description}</div>
          <details className="border-t border-line px-4 py-2 text-[12px]"><summary className="cursor-pointer text-muted">Input / output schema</summary>
            <pre className="mt-2 max-h-60 overflow-auto rounded bg-bg p-2 font-mono text-[11px]">{JSON.stringify({ input: k.input_schema.properties, output: k.output_schema.properties }, null, 2)}</pre></details>
        </Card>))}</div>
    </Page>
  );
}

export function SettingsView() {
  const s = useStore();
  const { data } = useLoad(api.audit, []);
  const [busy, setBusy] = React.useState(false);
  const reset = async () => {
    setBusy(true);
    try { await api.reset(); s.go("workspace", { conversationId: null, operationId: null }); s.refresh(); s.toast("Demo data reset to the original seed", "ok"); }
    catch (e) { s.toast((e as Error).message, "bad"); } finally { setBusy(false); }
  };
  return (
    <Page title="Settings & audit" sub="Demo controls and the tamper-evident audit trail.">
      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-3">
          <Card className="p-4"><div className="text-[14px] font-medium">Reset demo data</div><p className="mt-1 text-[13px] text-muted">Restores Meridian Global's seeded accounts, beneficiaries, loans and policies, and clears conversations, operations and approvals.</p>
            <Button className="mt-3" variant="danger" onClick={reset} loading={busy}><RotateCcw className="h-4 w-4" />Reset demo data</Button></Card>
          <Card className="p-4 text-[13px] text-muted"><div className="mb-1 font-medium text-fg">Demonstration environment</div>{s.ctx?.disclaimer}</Card>
          <Card><CardHeader title="Simulated bank connections" /><ul className="divide-y divide-line">{s.ctx?.banks.map((b) => (
            <li key={b.id} className="px-4 py-2.5 text-[13px]"><div className="flex items-center gap-2"><span className="font-medium">{b.name}</span><span className="ml-auto"><Badge tone={b.status === "connected" ? "ok" : "warn"}>{b.status}</Badge></span></div>
              <div className="text-[11.5px] text-dim">{b.connection} · {b.formats.join(", ")} · cut-off {b.cutoff}</div>{b.status_note && <div className="text-[11.5px] text-warn">{b.status_note}</div>}</li>))}</ul></Card>
        </div>
        <Card><CardHeader title="Audit trail" right={data && <Badge tone={data.valid ? "ok" : "bad"}>{data.valid ? "Hash chain verified" : "Chain broken"}</Badge>} />
          <div className="max-h-[70vh] overflow-auto"><table className="w-full text-[12px]"><tbody>{data?.events.map((e) => (
            <tr key={e.id} className="border-b border-line/60"><td className="num whitespace-nowrap px-4 py-1.5 text-dim">{when(e.at)}</td><td className="px-2 py-1.5">{e.actor}</td><td className="px-2 py-1.5 font-medium">{e.action}</td>
              <td className="truncate px-2 py-1.5 font-mono text-[11px] text-dim" title={JSON.stringify(e.detail)}>{JSON.stringify(e.detail).slice(0, 80)}</td><td className="px-4 py-1.5 font-mono text-[10.5px] text-dim">{e.hash.slice(0, 10)}…</td></tr>))}</tbody></table>
            {data?.events.length === 0 && <div className="px-4 py-6 text-[13px] text-muted">No events yet.</div>}</div></Card>
      </div>
    </Page>
  );
}
