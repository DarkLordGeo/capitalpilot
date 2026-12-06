import { AlertTriangle, CheckCircle2, Circle, CircleDot, Info, ShieldAlert, ShieldCheck, Star, XCircle } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Block } from "@/lib/api";
import { Badge, Card, CardHeader, SevBadge } from "@/components/ui";
import { cn } from "@/lib/utils";

const COLORS = ["#4c8dff", "#3ecf8e", "#f0b429", "#c084fc"];
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : `${v}`);

export function Chart({ b, height = 200 }: { b: Extract<Block, { type: "chart" }>; height?: number }) {
  const axis = { stroke: "#5d6674", fontSize: 11, tickLine: false, axisLine: false } as const;
  const tip = { contentStyle: { background: "#191d23", border: "1px solid #2f3540", borderRadius: 6, fontSize: 12 }, labelStyle: { color: "#8a93a2" },
    formatter: (v: unknown) => `${b.unit} ${Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}` };
  const grid = <CartesianGrid stroke="#252a32" strokeDasharray="3 3" vertical={false} />;
  const ref = b.reference != null ? <ReferenceLine y={b.reference} stroke="#f0b429" strokeDasharray="4 4" label={{ value: "Buffer", fill: "#f0b429", fontSize: 10, position: "insideTopRight" }} /> : null;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer>
        {b.chart === "bar" ? (
          <BarChart data={b.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {grid}<XAxis dataKey="x" {...axis} /><YAxis {...axis} tickFormatter={short} width={44} /><Tooltip {...tip} cursor={{ fill: "#1e232a" }} />
            {b.series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[i]} radius={[3, 3, 0, 0]} maxBarSize={48} />)}
          </BarChart>
        ) : b.chart === "area" ? (
          <AreaChart data={b.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4c8dff" stopOpacity={0.35} /><stop offset="1" stopColor="#4c8dff" stopOpacity={0} /></linearGradient></defs>
            {grid}<XAxis dataKey="x" {...axis} interval="preserveStartEnd" minTickGap={24} /><YAxis {...axis} tickFormatter={short} width={44} /><Tooltip {...tip} />{ref}
            <ReferenceLine y={0} stroke="#f2555a" strokeOpacity={0.5} />
            {b.series.map((s) => <Area key={s.key} type="stepAfter" dataKey={s.key} name={s.label} stroke="#4c8dff" fill="url(#g)" strokeWidth={1.75} />)}
          </AreaChart>
        ) : (
          <LineChart data={b.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {grid}<XAxis dataKey="x" {...axis} interval="preserveStartEnd" minTickGap={24} /><YAxis {...axis} tickFormatter={short} width={44} /><Tooltip {...tip} />
            <ReferenceLine y={0} stroke="#f2555a" strokeOpacity={0.5} />
            {b.series.map((s, i) => <Line key={s.key} type="stepAfter" dataKey={s.key} name={s.label} stroke={COLORS[i]} dot={false} strokeWidth={1.75} />)}
          </LineChart>
        )}
      </ResponsiveContainer>
      {b.series.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-3 px-1 text-[11px] text-muted">
          {b.series.map((s, i) => <span key={s.key} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: COLORS[i] }} />{s.label}</span>)}
        </div>
      )}
    </div>
  );
}

export function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case "kv":
      return (
        <Card><CardHeader title={b.title} />
          <dl className="divide-y divide-line">
            {b.items.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] gap-3 px-4 py-2 text-[13px]"><dt className="text-muted">{k}</dt><dd className="num break-words">{v}</dd></div>
            ))}
          </dl>
        </Card>
      );
    case "table":
      return (
        <Card><CardHeader title={b.title} />
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-wide text-dim">
                {b.columns.map((c, i) => <th key={c} className={cn("whitespace-nowrap px-3 py-2 font-medium", b.numeric?.includes(i) && "text-right")}>{c}</th>)}
              </tr></thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri} className={cn("border-b border-line/60 last:border-0", b.highlight === ri && "bg-accent/[0.06]")}>
                    {r.map((c, i) => (
                      <td key={i} className={cn("px-3 py-2 align-top", b.numeric?.includes(i) && "num whitespace-nowrap text-right", i === 0 && "font-medium")}>
                        {i === 0 && b.highlight === ri && <Star className="mr-1 inline h-3 w-3 -translate-y-px fill-accent text-accent" />}{c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      );
    case "steps":
      return (
        <Card><CardHeader title={b.title} />
          <ol className="space-y-0 px-4 py-3">
            {b.items.map((s, i) => (
              <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
                {i < b.items.length - 1 && <span className="absolute left-[7px] top-5 h-[calc(100%-12px)] w-px bg-line" />}
                {s.status === "done" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : s.status === "blocked" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-warn" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-dim" />}
                <div><div className="text-[13px] font-medium">{s.title}</div><div className="text-[12.5px] text-muted">{s.detail}</div></div>
              </li>
            ))}
          </ol>
        </Card>
      );
    case "options":
      return (
        <Card><CardHeader title={b.title} />
          <div className="space-y-2 p-3">
            {b.items.map((o) => (
              <div key={o.id} className={cn("rounded-md border px-3 py-2.5", o.recommended ? "border-accent/40 bg-accent/[0.06]" : o.available === false ? "border-line bg-panel2/50 opacity-80" : "border-line")}>
                <div className="flex items-center gap-2 text-[13px] font-medium">{o.title}{o.recommended && <Badge tone="accent">Recommended</Badge>}{o.available === false && <Badge tone="bad">Not permitted</Badge>}</div>
                <div className="mt-0.5 text-[12.5px] text-muted">{o.detail}</div>
              </div>
            ))}
          </div>
        </Card>
      );
    case "chart":
      return <Card><CardHeader title={b.title} /><div className="p-3"><Chart b={b} /></div></Card>;
    case "callout": {
      const Icon = b.tone === "warning" ? AlertTriangle : b.tone === "error" ? XCircle : b.tone === "success" ? CheckCircle2 : Info;
      const c = b.tone === "warning" ? "border-warn/30 bg-warn/[0.06] text-warn" : b.tone === "error" ? "border-bad/30 bg-bad/[0.06] text-bad" : "border-accent/30 bg-accent/[0.06] text-accent-fg";
      return (
        <div className={cn("flex gap-3 rounded-lg border px-4 py-3", c)}>
          <Icon className="mt-0.5 h-4 w-4 shrink-0" /><div><div className="text-[13px] font-semibold">{b.title}</div><div className="text-[13px] text-fg/90">{b.text}</div></div>
        </div>
      );
    }
    case "risks":
      return (
        <Card>
          <CardHeader title={b.title} right={<div className="flex items-center gap-2"><span className="num text-[12px] text-muted">{b.score}/100</span><SevBadge s={b.level} /></div>} />
          <div className="h-1 bg-panel2"><div className={cn("h-1", b.level === "high" ? "bg-bad" : b.level === "medium" ? "bg-warn" : "bg-ok")} style={{ width: `${b.score}%` }} /></div>
          <ul className="divide-y divide-line">
            {b.findings.length === 0 && <li className="px-4 py-3 text-[13px] text-muted">No findings.</li>}
            {b.findings.map((f, i) => (
              <li key={i} className="flex gap-3 px-4 py-2.5 text-[13px]"><SevBadge s={f.severity} /><div><span className="font-medium">{f.category}</span><span className="text-muted"> — {f.text}</span></div></li>
            ))}
          </ul>
        </Card>
      );
    case "compliance": {
      const ok = b.result === "clear";
      return (
        <Card>
          <CardHeader title={b.title} icon={ok ? <ShieldCheck className="h-4 w-4 text-ok" /> : <ShieldAlert className="h-4 w-4 text-warn" />}
            right={<Badge tone={ok ? "ok" : b.result === "review" ? "bad" : "warn"}>{ok ? "No match" : b.result === "review" ? "Review" : "Not screened"} · simulated</Badge>} />
          <div className="space-y-2 px-4 py-3 text-[13px]">
            {b.beneficiary && <div><span className="text-muted">Party: </span>{b.beneficiary} <span className="text-dim">· lists {b.lists.join(", ") || "—"}</span></div>}
            {b.flags.map((f, i) => <div key={i} className="flex gap-2"><SevBadge s={f.severity} /><span>{f.text}</span></div>)}
            {b.documents_required.length > 0 && (
              <div><div className="mb-1 text-[11px] uppercase tracking-wide text-dim">Documents required</div>
                <ul className="space-y-1">{b.documents_required.map((d) => <li key={d} className="flex items-center gap-2"><CircleDot className="h-3 w-3 text-dim" />{d}</li>)}</ul></div>
            )}
            {b.disclaimer && <div className="text-[11.5px] text-dim">{b.disclaimer}</div>}
          </div>
        </Card>
      );
    }
    case "clauses":
      return (
        <Card><CardHeader title={b.title} />
          <ul className="divide-y divide-line">
            {b.items.map((c, i) => <li key={i} className="flex gap-3 px-4 py-2 text-[13px]"><Badge tone="muted" className="shrink-0 capitalize">{c.category.replace("_", " ")}</Badge><span className="text-fg/90">{c.text}</span></li>)}
          </ul>
        </Card>
      );
    case "approvals":
      return (
        <Card><CardHeader title={b.title} right={<span className="text-[11px] text-dim">{b.policies.map((p) => p.id).join(" + ")}</span>} />
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
            {b.steps.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="rounded-md border border-line bg-panel2 px-2.5 py-1.5"><div className="font-medium">{s.user_name}</div><div className="text-[11.5px] text-muted">{s.title}</div></div>
                {i < b.steps.length - 1 && <span className="text-dim">→</span>}
              </div>
            ))}
          </div>
        </Card>
      );
  }
}
