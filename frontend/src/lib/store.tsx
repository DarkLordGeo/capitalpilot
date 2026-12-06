import * as React from "react";
import { api, type Context, type Notification } from "./api";

export type View = "workspace" | "dashboard" | "operations" | "approvals" | "documents" | "skills" | "settings";

interface Toast { id: number; tone: "ok" | "bad" | "info"; text: string }

interface Store {
  ctx: Context | null;
  userId: string;
  setUserId: (u: string) => void;
  view: View;
  go: (v: View, opts?: { conversationId?: string | null; operationId?: string | null }) => void;
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  operationId: string | null;
  setOperationId: (id: string | null) => void;
  notifications: Notification[];
  refresh: () => void;
  tick: number;
  toast: (text: string, tone?: Toast["tone"]) => void;
  toasts: Toast[];
}

const C = React.createContext<Store>(null as unknown as Store);
export const useStore = () => React.useContext(C);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ctx, setCtx] = React.useState<Context | null>(null);
  const [userId, setUserId] = React.useState("u-alex");
  const [view, setView] = React.useState<View>("workspace");
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const [operationId, setOperationId] = React.useState<string | null>(null);
  const [notifications, setNotifications] = React.useState<Notification[]>([]);
  const [tick, setTick] = React.useState(0);
  const [toasts, setToasts] = React.useState<Toast[]>([]);

  const toast = React.useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const refresh = React.useCallback(() => setTick((t) => t + 1), []);

  React.useEffect(() => {
    api.context().then(setCtx).catch((e) => toast(e.message, "bad"));
    api.notifications().then(setNotifications).catch(() => {});
  }, [tick, toast]);

  const go: Store["go"] = (v, opts) => {
    setView(v);
    if (opts?.conversationId !== undefined) setConversationId(opts.conversationId);
    if (opts?.operationId !== undefined) setOperationId(opts.operationId);
  };

  return (
    <C.Provider value={{ ctx, userId, setUserId, view, go, conversationId, setConversationId, operationId, setOperationId, notifications, refresh, tick, toast, toasts }}>
      {children}
    </C.Provider>
  );
}
