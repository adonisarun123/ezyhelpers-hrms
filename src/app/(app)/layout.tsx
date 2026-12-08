import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { logoutAction } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  const admin = session.role === "hr_admin";
  const links = admin
    ? [
        { href: "/", label: "Dashboard" },
        { href: "/employees", label: "Employees" },
        { href: "/attendance", label: "Attendance" },
        { href: "/leave", label: "Leave" },
        { href: "/payroll", label: "Payroll" },
        { href: "/settings", label: "Settings" },
      ]
    : [
        { href: "/me", label: "My payslips" },
        { href: "/me/leave", label: "My leave" },
      ];
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <Link href="/" className="font-semibold text-brand-700">EzyHelpers HRMS</Link>
          <nav className="flex flex-wrap gap-4 text-sm">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="text-slate-600 hover:text-brand-700">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-slate-500">
            <Link href="/account" className="hidden hover:text-brand-700 sm:inline">{session.email}</Link>
            <form action={logoutAction}>
              <button className="text-slate-600 hover:text-red-700" type="submit">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
