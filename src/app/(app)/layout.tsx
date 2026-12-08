import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Sidebar, type NavItem } from "@/components/sidebar";
import { requireSession } from "@/lib/auth";
import { logoutAction } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  const admin = session.role === "hr_admin";
  let items: NavItem[];
  if (admin) {
    const pending = (await db.select({ id: schema.leaveRequests.id }).from(schema.leaveRequests)
      .where(eq(schema.leaveRequests.status, "pending"))).length;
    items = [
      { href: "/", label: "Dashboard", icon: "home" },
      { href: "/employees", label: "Employees", icon: "users" },
      { href: "/attendance", label: "Attendance", icon: "calendar" },
      { href: "/leave", label: "Leave", icon: "plane", badge: pending },
      { href: "/payroll", label: "Payroll", icon: "wallet" },
      { href: "/hiring", label: "Hiring", icon: "briefcase" },
      { href: "/settings", label: "Settings", icon: "cog" },
    ];
  } else {
    items = [
      { href: "/me", label: "My payslips", icon: "doc" },
      { href: "/me/leave", label: "My leave", icon: "plane" },
    ];
  }
  return (
    <div className="min-h-screen">
      <Sidebar items={items} email={session.email} role={session.role} logout={logoutAction} />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
