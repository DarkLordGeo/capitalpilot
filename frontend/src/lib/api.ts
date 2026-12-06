// Typed API client. All business logic lives in the FastAPI backend.
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { headers: { "Content-Type": "application/json" }, ...init });
  } catch {
    throw new ApiError(0, "Cannot reach the CapitalPilot demo API. Is the backend running?");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch { /* ignore */ }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export interface Money { amount: string; currency: string }
export interface User { id: string; name: string; title: string; roles: string[] }
export interface Position { account_id: string; name: string; bank: string; currency: string; balance: string; available: string; balance_eur: string; available_eur: string; as_of: string; stale: boolean; note?: string; source: string }
export interface Bank { id: string; name: string; country: string; status: string; connection: string; cutoff: string; formats: string[]; limits: { per_transaction: Money; daily: Money }; status_note?: string; limit_exception?: { available: boolean; lead_time_business_days?: number; requires?: string } }
export interface Example { id: string; title: string; prompt: string }
export interface Context { company: { name: string; short: string; base_currency: string; lei: string; industry: string; country: string; liquidity_buffer: Money }; demo_date: string; disclaimer: string; users: User[]; banks: Bank[]; accounts: Position[]; examples: Example[] }

export interface Activity { skill_id: string; name: string; status: string; summary: string; duration_ms: number; error: string | null; input: unknown; output: unknown }
export interface Question { id: string; question: string; options: { value: string; label: string }[]; blocking: boolean; free_text?: boolean }
export interface ArtifactRef { id: string; filename: string; mime: string; kind: string; size: number; simulated: boolean; created_at: string }
export interface Finding { severity: "high" | "medium" | "low" | "info"; category?: string; text: string }
export type Block =
  | { type: "kv"; title: string; items: [string, string][] }
  | { type: "table"; title: string; columns: string[]; rows: string[][]; highlight?: number; numeric?: number[] }
  | { type: "steps"; title: string; items: { title: string; detail: string; status: string }[] }
  | { type: "options"; title: string; items: { id: string; title: string; detail: string; recommended?: boolean; available?: boolean }[] }
  | { type: "chart"; title: string; chart: "line" | "area" | "bar"; data: Record<string, number | string>[]; series: { key: string; label: string }[]; unit: string; reference?: number | null }
  | { type: "callout"; title: string; text: string; tone: "info" | "warning" | "error" | "success" }
  | { type: "risks"; title: string; score: number; level: string; findings: Finding[] }
  | { type: "compliance"; title: string; result: string; flags: Finding[]; documents_required: string[]; lists: string[]; score?: number | null; checked?: string; disclaimer?: string; beneficiary?: string | null }
  | { type: "clauses"; title: string; items: { category: string; text: string }[] }
  | { type: "approvals"; title: string; policies: { id: string; name: string }[]; steps: ApprovalStep[] };

export interface Operation {
  id: string; conversation_id: string; kind: string; title: string; status: string; created_at: string; updated_at: string; request: string;
  extracted: { label: string; value: string; source: string }[]; questions: Question[]; activity: Activity[]; blocks: Block[];
  risk: { score: number; level: string; findings: Finding[] } | null; artifacts: ArtifactRef[]; actions: { id: string; label: string; offer_id?: string }[];
  approval_id?: string; payment_id?: string; disclaimer: string;
}
export interface Message { role: "user" | "assistant"; text: string; at: string; operation_id?: string | null; suggestions?: string[] }
export interface ConversationSummary { id: string; title: string; updated_at: string; operation_ids: string[] }
export interface Conversation extends ConversationSummary { messages: Message[]; operations: Operation[] }
export interface ApprovalStep { role: string; user_id: string | null; user_name: string; title: string; status: string; decided_at: string | null; comment: string | null }
export interface Approval { id: string; subject_type: string; subject_id: string; operation_id: string; title: string; amount: string; policies: { id: string; name: string }[]; initiator: string; status: string; created_at: string; steps: ApprovalStep[] }
export interface Notification { id: string; at: string; level: string; title: string; body: string; read: boolean; link?: string | null }
export interface SkillInfo { id: string; name: string; description: string; input_schema: Record<string, unknown>; output_schema: Record<string, unknown> }
export interface Dashboard {
  kpis: { total_assets_eur: string; available_liquidity_eur: string; pending_payments_eur: string; pending_payments_count: number; upcoming_obligations_eur: string; upcoming_obligations_count: number; loan_exposure_proposed: { amount: string; currency: string; offers: number } | null; risk_level: string; risk_score: number };
  positions: Position[]; obligations: { id: string; due: string; description: string; amount: string; currency: string; account_id: string; type: string }[];
  projection: { date: string; total_eur: string }[]; risk_alerts: Finding[]; approvals: Approval[];
  recent_operations: { id: string; kind: string; title: string; status: string; updated_at: string; conversation_id: string }[];
  recent_transactions: { id: string; date: string; beneficiary: string; amount: string; currency: string; status: string }[];
  payments: { id: string; beneficiary: { name: string }; amount: string; currency: string; status: string; execution_date: string }[];
}
export interface DocumentRec { id: string; title: string; type: string; date: string; linked: string; text: string }
export interface DocAnalysis { title: string; extracted: { amounts: string[]; rates: string[]; dates: string[]; ibans: string[]; references: string[] }; clauses: { category: string; text: string }[]; summary: string }

export const api = {
  context: () => req<Context>("/context"),
  dashboard: () => req<Dashboard>("/dashboard"),
  skills: () => req<SkillInfo[]>("/skills"),
  conversations: () => req<ConversationSummary[]>("/conversations"),
  conversation: (id: string) => req<Conversation>(`/conversations/${id}`),
  newConversation: (user_id: string) => req<Conversation>("/conversations", { method: "POST", body: JSON.stringify({ user_id }) }),
  deleteConversation: (id: string) => req<{ ok: boolean }>(`/conversations/${id}`, { method: "DELETE" }),
  send: (cid: string, body: { text?: string; user_id: string; operation_id?: string; answers?: Record<string, string> }) =>
    req<{ message: Message; operation: Operation | null }>(`/conversations/${cid}/messages`, { method: "POST", body: JSON.stringify(body) }),
  operations: () => req<Operation[]>("/operations"),
  operation: (id: string) => req<Operation>(`/operations/${id}`),
  submit: (id: string, user_id: string, offer_id?: string) => req<Operation>(`/operations/${id}/submit`, { method: "POST", body: JSON.stringify({ user_id, offer_id }) }),
  approvals: () => req<Approval[]>("/approvals"),
  decide: (id: string, user_id: string, decision: "approve" | "reject", comment?: string) =>
    req<Approval>(`/approvals/${id}/decision`, { method: "POST", body: JSON.stringify({ user_id, decision, comment }) }),
  preview: (id: string) => req<{ id: string; filename: string; mime: string; content: string; size: number }>(`/artifacts/${id}/preview`),
  downloadUrl: (id: string) => `${BASE}/api/artifacts/${id}`,
  documents: () => req<DocumentRec[]>("/documents"),
  analyzeDoc: (text: string, title: string) => req<DocAnalysis>("/documents/analyze", { method: "POST", body: JSON.stringify({ text, title }) }),
  notifications: () => req<Notification[]>("/notifications"),
  readNotifications: () => req<{ ok: boolean }>("/notifications/read", { method: "POST" }),
  audit: () => req<{ valid: boolean; events: { id: string; at: string; actor: string; action: string; detail: Record<string, unknown>; hash: string }[] }>("/audit"),
  reset: () => req<{ ok: boolean }>("/demo/reset", { method: "POST" }),
};
