import Link from "next/link";
import { allowed, getSession } from "@/lib/auth";

const TABS = [
  { href: "/settings", label: "Statutory rates", perm: "settings" },
  { href: "/settings/offices", label: "Offices", perm: "settings" },
  { href: "/settings/holidays", label: "Holidays and weekly off", perm: "settings" },
  { href: "/settings/leave-types", label: "Leave types", perm: "settings" },
  { href: "/settings/emails", label: "Emails and reports", perm: "settings" },
  { href: "/settings/users", label: "Users and roles", perm: "users" },
  { href: "/settings/activity", label: "Activity log", perm: "settings" },
] as const;

export async function SettingsNav({ active }: { active: string }) {
  const s = await getSession();
  const tabs = TABS.filter((t) => s && allowed(s, t.perm));
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <nav className="mt-3 flex gap-2 overflow-x-auto border-b border-slate-200 text-sm">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href}
            className={`-mb-px border-b-2 px-3 py-2 whitespace-nowrap ${active === t.href ? "border-brand-600 font-medium text-brand-700" : "border-transparent text-slate-600 hover:text-brand-700"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
