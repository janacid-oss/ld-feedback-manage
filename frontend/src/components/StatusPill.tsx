const COLORS: Record<string, string> = {
  RUNNING: "bg-emerald-100 text-emerald-700",
  PAUSED: "bg-amber-100 text-amber-700",
  DRAFT: "bg-slate-100 text-slate-600",
  COMPLETED: "bg-slate-100 text-slate-600",
  PENDING: "bg-amber-100 text-amber-700",
  DELAYED: "bg-orange-100 text-orange-700",
  OPTED_OUT: "bg-red-100 text-red-700",
  EXCLUDED: "bg-slate-100 text-slate-600",
  INVALID_EMAIL: "bg-red-100 text-red-700",
};

export function StatusPill({ status }: { status: string }) {
  const classes = COLORS[status] ?? "bg-slate-100 text-slate-600";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${classes}`}>{status.replace("_", " ")}</span>;
}
