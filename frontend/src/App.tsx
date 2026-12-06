import * as React from "react";
import * as DialogP from "@radix-ui/react-dialog";
import { Bell, BookOpen, Boxes, CheckCircle2, FileText, FlaskConical, Gauge, Layers, MessageSquare, Plus, Settings, Trash2, XCircle } from "lucide-react";
import { api, type ConversationSummary } from "@/lib/api";
import { StoreProvider, useStore, type View } from "@/lib/store";
import { cn, when } from "@/lib/utils";
import { Badge, Button, Dialog, DialogContent } from "@/components/ui";
import Workspace from "@/views/Workspace";
import { ApprovalsView, DashboardView, DocumentsView, OperationsView, SettingsView, SkillsView } from "@/views/Views";

const NAV: { id: View; label: string; icon: React.ElementType }[] = [
  { id: "workspace", label: "Agent workspace", icon: MessageSquare },
  { id: "dashboard", label: "Overview", icon: Gauge },
  { id: "operations", label: "Operations", icon: Layers },
  { id: "approvals", label: "Approvals", icon: CheckCircle2 },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "skills", label: "Skills", icon: Boxes },
  { id: "settings", label: "Settings & audit", icon: Settings },
];

function Sidebar() {
  const s = useStore();
  const [convs, setConvs] = React.useState<ConversationSummary[]>([]);
  React.useEffect(() => { api.conversations().then(setConvs).catch(() => {}); }, [s.tick, s.conversationId]);
  const pending = s.notifications.filter((n) => !n.read && n.title.startsWith("Approval")).length;

  const newChat = async () => {
    try {
      const c = await api.newConversation(s.userId);
      s.go("workspace", { conversationId: c.id, operationId: null });
      s.refresh();
    } catch (e) { s.toast((e as Error).message, "bad"); }
  };
  const del = async (id: string) => {
    await api.deleteConversation(id).catch((e) => s.toast(e.message, "bad"));
    if (s.conversationId === id) s.go("workspace", { conversationId: null, operationId: null });
    s.refresh();
  };

  return (
    <aside className="flex w-[248px] shrink-0 flex-col border-r border-line bg-[#0b0d10]">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4">
        <div className="grid h-7 w-7 place-items-center rounded-md bg-accent/15 text-accent"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M4 18 L10 8 L14 13 L20 5" /><circle cx="20" cy="5" r="1.6" fill="currentColor" /></svg></div>
        <div><div className="text-[14px] font-semibold leading-tight">CapitalPilot</div><div className="text-[11px] text-dim">Financial operations agent</div></div>
      </div>
      <div className="px-3"><Button className="w-full justify-start" variant="secondary" onClick={newChat}><Plus className="h-4 w-4" />New conversation</Button></div>
      <nav className="mt-3 space-y-0.5 px-2">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => s.go(n.id)} className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-panel hover:text-fg", s.view === n.id && "bg-panel text-fg")}>
            <n.icon className="h-4 w-4" />{n.label}
            {n.id === "approvals" && pending > 0 && <span className="ml-auto rounded bg-warn/15 px-1.5 text-[11px] text-warn">{pending}</span>}
          </button>
        ))}
      </nav>
      <div className="mt-4 px-4 text-[11px] font-medium uppercase tracking-wide text-dim">Conversations</div>
      <div className="mt-1 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {convs.length === 0 && <div className="px-2.5 py-2 text-[12px] text-dim">No conversations yet.</div>}
        {convs.map((c) => (
          <div key={c.id} className={cn("group flex items-center rounded-md hover:bg-panel", s.conversationId === c.id && s.view === "workspace" && "bg-panel")}>
            <button className="min-w-0 flex-1 truncate px-2.5 py-1.5 text-left text-[13px] text-fg/85" onClick={() => s.go("workspace", { conversationId: c.id, operationId: null })} title={c.title}>{c.title}</button>
            <button onClick={() => del(c.id)} className="mr-1 hidden rounded p-1 text-dim hover:text-bad group-hover:block" aria-label="Delete conversation"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
      {s.ctx && (
        <div className="border-t border-line px-4 py-3 text-[12px]">
          <div className="font-medium">{s.ctx.company.name}</div>
          <div className="text-dim">{s.ctx.accounts.length} accounts · {s.ctx.banks.length} banks (simulated)</div>
        </div>
      )}
    </aside>
  );
}

function TopBar() {
  const s = useStore();
  const [open, setOpen] = React.useState(false);
  const unread = s.notifications.filter((n) => !n.read).length;
  const user = s.ctx?.users.find((u) => u.id === s.userId);
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-bg px-4">
      <div className="flex items-center gap-2 rounded border border-warn/40 bg-warn/10 px-2 py-1 text-[11px] font-semibold tracking-wide text-warn">
        <FlaskConical className="h-3.5 w-3.5" />DEMO ENVIRONMENT
      </div>
      <div className="hidden truncate text-[12px] text-muted lg:block">Fictional data · simulated banks & compliance · no real transactions · approvals do not authorize transfers</div>
      <div className="ml-auto flex items-center gap-2">
        {s.ctx && <span className="hidden text-[12px] text-dim md:inline">Demo date {s.ctx.demo_date}</span>}
        <label className="flex items-center gap-2 text-[12px] text-muted">
          <span className="hidden sm:inline">Acting as</span>
          <select value={s.userId} onChange={(e) => { s.setUserId(e.target.value); s.toast(`Now acting as ${s.ctx?.users.find((u) => u.id === e.target.value)?.name}`); }}
            className="h-8 rounded-md border border-line bg-panel px-2 text-[13px] text-fg focus:outline-none focus:ring-2 focus:ring-accent/50">
            {s.ctx?.users.map((u) => <option key={u.id} value={u.id}>{u.name} — {u.title}</option>)}
          </select>
        </label>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o && unread) api.readNotifications().then(s.refresh); }}>
          <DialogP.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Notifications" className="relative"><Bell className="h-4 w-4" />{unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent" />}</Button>
          </DialogP.Trigger>
          <DialogContent title="Notifications">
            <ul className="space-y-2">
              {s.notifications.length === 0 && <li className="text-[13px] text-muted">Nothing yet.</li>}
              {s.notifications.map((n) => (
                <li key={n.id} className="rounded-md border border-line px-3 py-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium">{!n.read && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}{n.title}
                    <span className="ml-auto text-[11px] font-normal text-dim">{when(n.at)}</span></div>
                  <div className="text-[12.5px] text-muted">{n.body}</div>
                  {n.link?.startsWith("approval:") && <button className="mt-1 text-[12px] text-accent-fg hover:underline" onClick={() => { setOpen(false); s.go("approvals"); }}>Open approvals →</button>}
                </li>
              ))}
            </ul>
          </DialogContent>
        </Dialog>
        {user && <div className="grid h-8 w-8 place-items-center rounded-full bg-panel2 text-[11px] font-semibold text-muted" title={user.name}>{user.name.split(" ").map((p) => p[0]).join("")}</div>}
      </div>
    </header>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={cn("pointer-events-auto flex max-w-sm items-start gap-2 rounded-md border bg-panel px-3 py-2 text-[13px] shadow-xl animate-in",
          t.tone === "bad" ? "border-bad/40" : t.tone === "ok" ? "border-ok/40" : "border-line2")}>
          {t.tone === "bad" ? <XCircle className="mt-0.5 h-4 w-4 text-bad" /> : t.tone === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-ok" /> : <BookOpen className="mt-0.5 h-4 w-4 text-accent" />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

function Shell() {
  const s = useStore();
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-h-0 flex-1">
          {s.view === "workspace" && <Workspace />}
          {s.view === "dashboard" && <DashboardView />}
          {s.view === "operations" && <OperationsView />}
          {s.view === "approvals" && <ApprovalsView />}
          {s.view === "documents" && <DocumentsView />}
          {s.view === "skills" && <SkillsView />}
          {s.view === "settings" && <SettingsView />}
        </main>
      </div>
      <Toasts />
      {!s.ctx && <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80 text-[13px] text-muted">Connecting to demo backend… <Badge tone="warn" className="ml-2">DEMO</Badge></div>}
    </div>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
