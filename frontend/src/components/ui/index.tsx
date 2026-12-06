// shadcn/ui-style primitives (Radix + Tailwind + cva), themed for CapitalPilot.
import * as React from "react";
import * as DialogP from "@radix-ui/react-dialog";
import * as TabsP from "@radix-ui/react-tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { X, Loader2 } from "lucide-react";
import { cn, STATUS } from "@/lib/utils";

const buttonV = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-accent text-white hover:bg-accent/90",
        secondary: "bg-panel2 text-fg border border-line hover:border-line2 hover:bg-[#1e232a]",
        ghost: "text-muted hover:text-fg hover:bg-panel2",
        danger: "bg-bad/10 text-bad border border-bad/30 hover:bg-bad/20",
        success: "bg-ok/10 text-ok border border-ok/30 hover:bg-ok/20",
      },
      size: { sm: "h-8 px-2.5 text-[13px]", md: "h-9 px-3.5", lg: "h-10 px-4", icon: "h-8 w-8" },
    },
    defaultVariants: { variant: "default", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonV> { loading?: boolean }
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, disabled, ...p }, ref) => (
  <button ref={ref} className={cn(buttonV({ variant, size }), className)} disabled={disabled || loading} {...p}>
    {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{children}
  </button>
));
Button.displayName = "Button";

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn("rounded-lg border border-line bg-panel", className)} {...p} />;
export const CardHeader = ({ title, right, icon }: { title: React.ReactNode; right?: React.ReactNode; icon?: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
    <div className="flex items-center gap-2 text-[13px] font-medium text-fg">{icon}{title}</div>{right}
  </div>
);

const toneCls = { ok: "text-ok bg-ok/10 border-ok/25", warn: "text-warn bg-warn/10 border-warn/25", bad: "text-bad bg-bad/10 border-bad/25", accent: "text-accent-fg bg-accent/10 border-accent/30", muted: "text-muted bg-panel2 border-line" };
export type Tone = keyof typeof toneCls;
export const Badge = ({ tone = "muted", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none", toneCls[tone], className)}>{children}</span>
);
export const StatusBadge = ({ status }: { status: string }) => {
  const s = STATUS[status] ?? { label: status, tone: "muted" as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
};
export const SevBadge = ({ s }: { s: string }) => <Badge tone={s === "high" ? "bad" : s === "medium" ? "warn" : s === "low" ? "accent" : "muted"}>{s}</Badge>;

export const Dialog = DialogP.Root;
export function DialogContent({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <DialogP.Portal>
      <DialogP.Overlay className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px]" />
      <DialogP.Content className={cn("fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[92vw] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border border-line bg-panel shadow-2xl animate-in", wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <DialogP.Title className="text-sm font-semibold">{title}</DialogP.Title>
          <DialogP.Close className="rounded p-1 text-muted hover:bg-panel2 hover:text-fg" aria-label="Close"><X className="h-4 w-4" /></DialogP.Close>
        </div>
        <DialogP.Description className="sr-only">{title}</DialogP.Description>
        <div className="max-h-[calc(85vh-49px)] overflow-auto p-4">{children}</div>
      </DialogP.Content>
    </DialogP.Portal>
  );
}

export const Tabs = TabsP.Root;
export const TabsList = ({ className, ...p }: TabsP.TabsListProps) => <TabsP.List className={cn("flex gap-1 border-b border-line px-2", className)} {...p} />;
export const TabsTrigger = ({ className, ...p }: TabsP.TabsTriggerProps) => (
  <TabsP.Trigger className={cn("relative px-2.5 py-2 text-[13px] text-muted hover:text-fg data-[state=active]:text-fg data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:-bottom-px data-[state=active]:after:h-0.5 data-[state=active]:after:bg-accent", className)} {...p} />
);
export const TabsContent = TabsP.Content;

export const Spinner = ({ className }: { className?: string }) => <Loader2 className={cn("h-4 w-4 animate-spin text-muted", className)} />;
export const Empty = ({ icon, title, text, action }: { icon: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) => (
  <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
    <div className="text-dim">{icon}</div><div className="text-sm font-medium">{title}</div>{text && <div className="max-w-sm text-[13px] text-muted">{text}</div>}{action}
  </div>
);
