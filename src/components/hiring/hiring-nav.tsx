"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/hiring", label: "Jobs", match: (p: string) => p === "/hiring" || p.startsWith("/hiring/jobs") },
  { href: "/hiring/candidates", label: "Candidates", match: (p: string) => p.startsWith("/hiring/candidates") || p.startsWith("/hiring/upload") || p.startsWith("/hiring/import") },
  { href: "/hiring/interviews", label: "Interviews", match: (p: string) => p.startsWith("/hiring/interviews") },
  { href: "/hiring/tasks", label: "Tasks", match: (p: string) => p.startsWith("/hiring/tasks") },
  { href: "/hiring/reports", label: "Reports", match: (p: string) => p.startsWith("/hiring/reports") },
  { href: "/hiring/setup", label: "Setup", match: (p: string) => p.startsWith("/hiring/setup") },
];

export function HiringNav() {
  const p = usePathname();
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Hiring">
      {TABS.map((t) => {
        const active = t.match(p);
        return (
          <Link key={t.href} href={t.href}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${active ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
