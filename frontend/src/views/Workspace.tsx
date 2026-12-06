import * as React from "react";
import { ArrowUp, Bot, CheckCircle2, CircleDashed, Download, Eye, FileCode2, Loader2, MinusCircle, Sparkles, XCircle } from "lucide-react";
import { api, type Conversation, type Operation } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn, KIND, when } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Dialog, DialogContent, Empty, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";
import { BlockView } from "@/components/Blocks";

const SKILL_ORDER: Record<string, string[]> = {
  payment: ["payment_planning", "document_intelligence", "treasury_analysis", "risk_assessment", "compliance_simulation", "approval_workflow", "payment_generation"],
  loan_comparison: ["document_intelligence", "loan_analysis", "approval_workflow"],
  treasury_analysis: ["treasury_analysis", "risk_assessment"],
  fx_analysis: ["fx_analysis"],
};

function ActivityList({ op, animate }: { op: Operation; animate: boolean }) {
  const [shown, setShown] = React.useState(animate ? 0 : op.activity.length);
  React.useEffect(() => {
    if (!animate) { setShown(op.activity.length); return; }
    setShown(0);
    const t = setInterval(() => setShown((n) => { if (n >= op.activity.length) { clearInterval(t); return n; } return n + 1; }), 260);
    return () => clearInterval(t);
  }, [op.id, op.updated_at, animate, op.activity.length]);
  return (
    <div className="mt-2 space-y-1">
      {op.activity.map((a, i) => (
        <div key={a.skill_id + i} className={cn("flex items-start gap-2 text-[12.5px] transition-opacity", i < shown ? "opacity-100" : "opacity-0")}>
          {a.status === "completed" ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /> : a.status === "failed" ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" />
            : a.status === "skipped" ? <MinusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dim" /> : <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />}
          <span className="font-medium text-fg/90">{a.name}</span><span className="truncate text-muted">{a.error ?? a.summary}</span>
        </div>
      ))}
    </div>
  );
}

function Pending({ kind }: { kind: string | null }) {
  const names = (kind && SKILL_ORDER[kind]) || ["payment_planning", "treasury_analysis", "risk_assessment"];
  const [n, setN] = React.useState(0);
  React.useEffect(() => { const t = setInterval(() => setN((x) => Math.min(x + 1, names.length - 1)), 350); return () => clearInterval(t); }, [names.length]);
  return (
    <div className="flex gap-3 animate-in">
      <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent/15 text-accent"><Bot className="h-4 w-4" /></div>
      <div className="space-y-1 pt-1 text-[12.5px] text-muted">
        <div className="flex items-center gap-2 text-fg/90"><Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />Interpreting request and running skills…</div>
        {names.slice(0, n + 1).map((s) => <div key={s} className="pl-5">· {s.replace(/_/g, " ")}</div>)}
      </div>
    </div>
  );
}

function guessKind(t: string) {
  const l = t.toLowerCase();
  if (/loan|financ/.test(l)) return "loan_comparison";
  if (/liquid|obligation|cash/.test(l)) return "treasury_analysis";
  if (/convert|fx|exchang/.test(l)) return "fx_analysis";
  if (/pay|transfer/.test(l)) return "payment";
  return null;
}

export default function Workspace() {
  const s = useStore();
  const [conv, setConv] = React.useState<Conversation | null>(null);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [fresh, setFresh] = React.useState<string | null>(null);
  const [answers, setAnswers] = React.useState<Record<string, string>>({});
  const endRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async (id: string) => {
    try { setConv(await api.conversation(id)); } catch (e) { s.toast((e as Error).message, "bad"); }
  }, [s]);

  React.useEffect(() => { if (s.conversationId) load(s.conversationId); else setConv(null); }, [s.conversationId, s.tick, load]);
  React.useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [conv?.messages.length, busy]);

  const ops = React.useMemo(() => Object.fromEntries((conv?.operations ?? []).filter(Boolean).map((o) => [o.id, o])), [conv]);
  const activeOp = (s.operationId && ops[s.operationId]) || conv?.operations.filter(Boolean).at(-1) || null;

  const send = async (t: string, extra?: { operation_id: string; answers: Record<string, string> }) => {
    if (!extra && !t.trim()) return;
    setBusy(extra ? ops[extra.operation_id]?.kind ?? "payment" : guessKind(t) ?? "unknown");
    try {
      let cid = s.conversationId;
      if (!cid) { const c = await api.newConversation(s.userId); cid = c.id; s.setConversationId(cid); }
      const r = await api.send(cid, { text: t, user_id: s.userId, ...extra });
      setText(""); setAnswers({});
      if (r.operation) { s.setOperationId(r.operation.id); setFresh(r.operation.id + r.operation.updated_at); }
      await load(cid); s.refresh();
    } catch (e) { s.toast((e as Error).message, "bad"); }
    finally { setBusy(null); }
  };

  const submit = async (op: Operation, offer?: string) => {
    try { await api.submit(op.id, s.userId, offer); s.toast("Submitted for approval (simulated workflow)", "ok"); await load(op.conversation_id); s.refresh(); }
    catch (e) { s.toast((e as Error).message, "bad"); }
  };

  return (
    <div className="flex h-full min-h-0">
      {/* chat */}
      <section className="flex min-w-0 flex-1 flex-col border-r border-line">
        <div className="flex-1 overflow-y-auto">
          {!conv || conv.messages.length === 0 ? (
            <div className="mx-auto flex max-w-2xl flex-col px-6 pt-[10vh]">
              <div className="flex items-center gap-2 text-[12px] text-accent-fg"><Sparkles className="h-3.5 w-3.5" />Describe the financial operation. CapitalPilot plans, calculates, checks and prepares it.</div>
              <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-tight">What do you need to get done?</h1>
              <p className="mt-2 text-[14px] text-muted">Payments, financing, liquidity, FX and documents for {s.ctx?.company.short ?? "your company"} — one conversation, with every number traceable and every sensitive step human-approved.</p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {s.ctx?.examples.map((e) => (
                  <button key={e.id} onClick={() => send(e.prompt)} disabled={!!busy}
                    className="group rounded-lg border border-line bg-panel p-3 text-left transition-colors hover:border-accent/40 hover:bg-panel2 disabled:opacity-60" data-scenario={e.id}>
                    <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-dim">Scenario {e.id}<span className="text-muted normal-case tracking-normal">· {e.title}</span></div>
                    <div className="mt-1 text-[13px] text-fg/90">{e.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5 px-6 py-6">
              {conv.messages.map((m, i) => m.role === "user" ? (
                <div key={i} className="flex justify-end animate-in"><div className="max-w-[85%] rounded-lg bg-panel2 px-3.5 py-2.5 text-[14px]">{m.text}</div></div>
              ) : (
                <div key={i} className="flex gap-3 animate-in">
                  <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent/15 text-accent"><Bot className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] leading-relaxed">{m.text}</div>
                    {m.suggestions && <div className="mt-2 flex flex-wrap gap-2">{m.suggestions.map((x) => <button key={x} onClick={() => send(x)} className="rounded-md border border-line px-2 py-1 text-left text-[12px] text-muted hover:border-accent/40 hover:text-fg">{x}</button>)}</div>}
                    {m.operation_id && ops[m.operation_id] && (() => {
                      const op = ops[m.operation_id!];
                      const isLast = conv.messages.slice(i + 1).every((x) => x.operation_id !== op.id);
                      return (
                        <div className={cn("mt-3 rounded-lg border bg-panel p-3", s.operationId === op.id || (!s.operationId && isLast) ? "border-accent/40" : "border-line")}>
                          <div className="flex items-center gap-2">
                            <Badge tone="muted">{KIND[op.kind] ?? op.kind}</Badge><span className="truncate text-[13px] font-medium">{op.title}</span>
                            <span className="ml-auto"><StatusBadge status={isLast ? op.status : "completed"} /></span>
                          </div>
                          <ActivityList op={op} animate={isLast && fresh === op.id + op.updated_at} />
                          {isLast && op.questions.length > 0 && op.status === "needs_input" && (
                            <div className="mt-3 space-y-3 border-t border-line pt-3">
                              {op.questions.map((q) => (
                                <div key={q.id}>
                                  <div className="text-[13px]">{q.question}{q.blocking && <span className="ml-1 text-warn">*</span>}</div>
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {q.options.map((o) => (
                                      <button key={o.value} onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.value }))} data-answer={`${q.id}:${o.value}`}
                                        className={cn("rounded-md border px-2.5 py-1 text-[12.5px]", answers[q.id] === o.value ? "border-accent bg-accent/15 text-fg" : "border-line text-muted hover:border-line2 hover:text-fg")}>{o.label}</button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                              <Button size="sm" onClick={() => send("", { operation_id: op.id, answers })} loading={!!busy}
                                disabled={op.questions.some((q) => q.blocking && !answers[q.id])} data-action="answer">Continue with answers</Button>
                            </div>
                          )}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <Button size="sm" variant="secondary" onClick={() => s.setOperationId(op.id)}><Eye className="h-3.5 w-3.5" />View details</Button>
                            {isLast && op.actions.map((a, k) => <Button key={k} size="sm" onClick={() => submit(op, a.offer_id)} data-action="submit">{a.label}</Button>)}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ))}
              {busy && <Pending kind={busy} />}
              <div ref={endRef} />
            </div>
          )}
          {(!conv || conv.messages.length === 0) && busy && <div className="mx-auto max-w-2xl px-6 pt-6"><Pending kind={busy} /></div>}
        </div>
        <form className="border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-lg border border-line bg-panel p-2 focus-within:border-accent/50">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Describe a payment, financing decision, liquidity question or FX conversion…"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
              className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] placeholder:text-dim focus:outline-none" />
            <Button type="submit" size="icon" disabled={!text.trim() || !!busy} aria-label="Send"><ArrowUp className="h-4 w-4" /></Button>
          </div>
          <div className="mx-auto mt-1.5 max-w-3xl text-center text-[11px] text-dim">Simulated environment — outputs are fictional and no transaction is executed.</div>
        </form>
      </section>

      {/* artifact panel */}
      <aside className="hidden w-[46%] min-w-[420px] max-w-[760px] flex-col bg-[#0f1114] xl:flex">
        {activeOp ? <OperationPanel op={activeOp} /> : <Empty icon={<FileCode2 className="h-8 w-8" />} title="Financial artifacts appear here" text="Run a scenario to see calculations, risk checks, approvals and generated files." />}
      </aside>
    </div>
  );
}

export function OperationPanel({ op }: { op: Operation }) {
  const [preview, setPreview] = React.useState<{ filename: string; content: string } | null>(null);
  const s = useStore();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-center gap-2 text-[11px] text-dim">{op.id} · {KIND[op.kind]} · updated {when(op.updated_at)}</div>
        <div className="mt-0.5 flex items-center gap-2"><h2 className="truncate text-[15px] font-semibold">{op.title}</h2><StatusBadge status={op.status} /></div>
      </div>
      <Tabs defaultValue="analysis" className="flex min-h-0 flex-1 flex-col" key={op.id}>
        <TabsList>
          <TabsTrigger value="analysis">Analysis</TabsTrigger>
          <TabsTrigger value="skills">Skills ({op.activity.length})</TabsTrigger>
          <TabsTrigger value="files">Files ({op.artifacts.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="analysis" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {op.extracted.length > 0 && (
            <Card><CardHeader title="Understood from your request" />
              <div className="grid grid-cols-2 gap-px bg-line">
                {op.extracted.map((x) => (
                  <div key={x.label} className="bg-panel px-3 py-2"><div className="text-[11px] text-dim">{x.label}</div>
                    <div className="num text-[13px]">{x.value}</div>
                    <div className={cn("text-[10.5px]", x.source === "missing" ? "text-warn" : "text-dim")}>{x.source}</div></div>
                ))}
              </div>
            </Card>
          )}
          {op.blocks.map((b, i) => <BlockView key={i} b={b} />)}
          <div className="text-[11.5px] text-dim">{op.disclaimer}</div>
        </TabsContent>
        <TabsContent value="skills" className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {op.activity.map((a, i) => (
            <details key={i} className="rounded-lg border border-line bg-panel" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[13px]">
                <StatusBadge status={a.status === "skipped" ? "draft" : a.status === "completed" ? "completed" : a.status === "failed" ? "failed" : "needs_input"} />
                <span className="font-medium">{a.name}</span><span className="ml-auto num text-[11px] text-dim">{a.duration_ms} ms</span>
              </summary>
              <div className="border-t border-line px-3 py-2 text-[12.5px] text-muted">{a.error ?? a.summary}</div>
              <div className="grid gap-2 px-3 pb-3 md:grid-cols-2">
                <pre className="max-h-56 overflow-auto rounded bg-bg p-2 font-mono text-[11px] text-fg/80">{JSON.stringify(a.input, null, 2)}</pre>
                <pre className="max-h-56 overflow-auto rounded bg-bg p-2 font-mono text-[11px] text-fg/80">{JSON.stringify(a.output, null, 2)}</pre>
              </div>
            </details>
          ))}
        </TabsContent>
        <TabsContent value="files" className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {op.artifacts.length === 0 && <Empty icon={<FileCode2 className="h-7 w-7" />} title="No files yet" text="Files are generated once required information is confirmed." />}
          {op.artifacts.map((a) => (
            <div key={a.id} className="flex items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2.5">
              <FileCode2 className="h-5 w-5 text-accent" />
              <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{a.filename}</div><div className="text-[11px] text-dim">{a.mime} · {(a.size / 1024).toFixed(1)} KB · simulated</div></div>
              <Button size="sm" variant="secondary" onClick={() => api.preview(a.id).then(setPreview).catch((e) => s.toast(e.message, "bad"))}><Eye className="h-3.5 w-3.5" />Preview</Button>
              <a href={api.downloadUrl(a.id)} download className="inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-2.5 text-[13px] font-medium text-white hover:bg-accent/90"><Download className="h-3.5 w-3.5" />Download</a>
            </div>
          ))}
        </TabsContent>
      </Tabs>
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        {preview && <DialogContent title={preview.filename} wide><pre className="whitespace-pre-wrap break-all font-mono text-[11.5px] text-fg/85">{preview.content}</pre></DialogContent>}
      </Dialog>
    </div>
  );
}
