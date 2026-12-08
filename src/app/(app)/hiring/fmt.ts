/** Small display helpers shared by the hiring pages. */
export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export const JOB_STATUS: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  open: { label: "Open", cls: "bg-emerald-50 text-emerald-700" },
  on_hold: { label: "On hold", cls: "bg-amber-50 text-amber-700" },
  closed: { label: "Closed", cls: "bg-slate-100 text-slate-500" },
};

export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const IST = "Asia/Kolkata";
export const dateIst = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: IST, day: "numeric", month: "short", year: "numeric" });
export const timeIst = (d: Date) => d.toLocaleTimeString("en-IN", { timeZone: IST, hour: "numeric", minute: "2-digit" });
export const dateTimeIst = (d: Date) => `${d.toLocaleDateString("en-IN", { timeZone: IST, weekday: "short", day: "numeric", month: "short" })}, ${timeIst(d)}`;

export const daysAgo = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));

export const lakhs = (n: number | null) => (n == null ? "" : n >= 100000 ? `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)}L` : `₹${n.toLocaleString("en-IN")}`);

export const MODE: Record<string, string> = { in_person: "In person", phone: "Phone", video: "Video call" };
export const REC: Record<string, string> = { strong_yes: "Strong yes", yes: "Yes", no: "No", strong_no: "Strong no" };

/** The moment `ms` milliseconds ago. */
export const before = (ms: number) => new Date(Date.now() - ms);
