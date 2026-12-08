import Link from "next/link";

const TABS = [
  { href: "/settings", label: "Statutory rates" },
  { href: "/settings/holidays", label: "Holidays and weekly off" },
  { href: "/settings/leave-types", label: "Leave types" },
  { href: "/settings/activity", label: "Activity log" },
];

export function SettingsNav({ active }: { active: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <nav className="mt-3 flex flex-wrap gap-2 border-b border-slate-200 text-sm">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href}
            className={`-mb-px border-b-2 px-3 py-2 ${active === t.href ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-brand-700"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
