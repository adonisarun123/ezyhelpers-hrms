import { and, arrayContains, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { Sidebar, type NavItem } from "@/components/sidebar";
import { allowed, requireSession } from "@/lib/auth";
import { roleLabels } from "@/lib/permissions";
import { teamIds } from "@/lib/team";
import { before } from "./hiring/fmt";
import { logoutAction } from "../login/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  const has = (p: Parameters<typeof allowed>[1]) => allowed(session, p);
  const items: NavItem[] = [];

  if (has("dashboard")) items.push({ href: "/", label: "Dashboard", icon: "home" });
  if (has("employees")) items.push({ href: "/employees", label: "Employees", icon: "users" });
  if (has("attendance")) items.push({ href: "/attendance", label: "Attendance", icon: "calendar" });
  if (has("leave")) {
    const pending = (await db.select({ id: schema.leaveRequests.id }).from(schema.leaveRequests)
      .where(eq(schema.leaveRequests.status, "pending"))).length
      + (await db.select({ id: schema.permissionRequests.id }).from(schema.permissionRequests)
        .where(eq(schema.permissionRequests.status, "pending"))).length;
    items.push({ href: "/leave", label: "Leave", icon: "plane", badge: pending });
  }
  if (has("payroll")) items.push({ href: "/payroll", label: "Payroll", icon: "wallet" });
  if (has("tax")) {
    const pendingTax = (await db.select({ id: schema.taxDeclarations.id }).from(schema.taxDeclarations)
      .where(eq(schema.taxDeclarations.status, "submitted"))).length;
    items.push({ href: "/tax", label: "Income tax", icon: "doc", badge: pendingTax });
  }
  if (has("hiring")) items.push({ href: "/hiring", label: "Hiring", icon: "briefcase" });
  if (has("events")) items.push({ href: "/events", label: "Events", icon: "megaphone" });
  if (has("santa")) items.push({ href: "/secret-santa", label: "Secret Santa", icon: "gift" });
  if (has("team")) {
    const ids = new Set(await teamIds(session.userId));
    const pending = ids.size
      ? (await db.select({ e: schema.leaveRequests.employeeId }).from(schema.leaveRequests)
        .where(eq(schema.leaveRequests.status, "pending"))).filter((r) => ids.has(r.e) && r.e !== session.employeeId).length
        + (await db.select({ e: schema.permissionRequests.employeeId }).from(schema.permissionRequests)
          .where(eq(schema.permissionRequests.status, "pending"))).filter((r) => ids.has(r.e) && r.e !== session.employeeId).length
      : 0;
    items.push({ href: "/team", label: "My team", icon: "users", badge: pending });
  }
  if (has("interviews")) {
    const due = (await db.select({ id: schema.interviews.id }).from(schema.interviews)
      .where(and(arrayContains(schema.interviews.panelUserIds, [session.userId]), eq(schema.interviews.status, "scheduled"),
        lt(schema.interviews.scheduledAt, before(2 * 3600_000))))).length;
    items.push({ href: "/interviews", label: "My interviews", icon: "briefcase", badge: due });
  }
  if (has("settings")) items.push({ href: "/settings", label: "Settings", icon: "cog" });
  else if (has("users")) items.push({ href: "/settings/users", label: "Users and roles", icon: "cog" });

  if (has("self")) {
    // Staff-only users see these as their main menu; others see them as a "Me" group.
    const solo = items.length === 0;
    if (!solo) items.push({ href: "", label: "Me", icon: "home", heading: true });
    items.push(
      { href: "/me", label: solo ? "Home" : "My home", icon: "home" },
      { href: "/me/profile", label: "My profile", icon: "users" },
      { href: "/me/leave", label: "My leave", icon: "plane" },
      { href: "/me/tax", label: "My tax", icon: "doc" },
    );
  }

  return (
    <div className="min-h-screen">
      <Sidebar items={items} email={session.name || session.email} role={roleLabels(session.roles)} logout={logoutAction} />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
