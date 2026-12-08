import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/submit-button";
import { PasswordField, UserForm } from "@/components/user-form";
import { requirePermission } from "@/lib/auth";
import { cleanRoles } from "@/lib/permissions";
import { teamIds } from "@/lib/team";
import { resetPassword, setUserActive, updateUser } from "../actions";
import { employeeOptions } from "../data";

export default async function EditUser({ params, searchParams }: PageProps<"/settings/users/[id]">) {
  const session = await requirePermission("users");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { error, ok } = await searchParams;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!user) notFound();
  const [employees, team] = await Promise.all([employeeOptions(id), teamIds(id)]);
  const self = session.userId === id;
  const readOnly = !session.roles.includes("admin") && cleanRoles(user.roles).includes("admin");

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={user.name ?? user.email}
        subtitle={<>{user.email}{!user.active && <span className="badge ml-2 bg-red-50 text-red-700">Deactivated</span>}{self && <span className="badge ml-2 bg-slate-100 text-slate-600">You</span>}</>}
        back={{ href: "/settings/users", label: "Users and roles" }}
      />
      <Flash error={error} ok={ok} />
      {readOnly ? (
        <div className="card p-5 text-sm text-slate-600">This is an Admin login. Only an Admin can change it.</div>
      ) : (<>
      <UserForm
        key={`${user.id}-${String(user.roles)}-${user.employeeId}-${team.join(",")}`}
        action={updateUser.bind(null, id)}
        employees={employees}
        initial={{ name: user.name, email: user.email, roles: cleanRoles(user.roles), employeeId: user.employeeId, team }}
        isNew={false}
        submitLabel="Save changes"
        canGrantAdmin={session.roles.includes("admin")}
      />

      <form action={resetPassword.bind(null, id)} className="card space-y-3 p-5">
        <h2 className="font-semibold">Reset password</h2>
        <div className="sm:max-w-md"><PasswordField label="New password" /></div>
        <SubmitButton className="btn-secondary" pendingText="Saving…">Reset password</SubmitButton>
      </form>

      {!self && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="font-semibold">{user.active ? "Deactivate login" : "Reactivate login"}</h2>
            <p className="text-sm text-slate-500">
              {user.active ? "They are signed out straight away and cannot sign in. Their records stay." : "They can sign in again with their existing password."}
            </p>
          </div>
          <form action={setUserActive.bind(null, id, !user.active)}>
            <SubmitButton className={user.active ? "btn-secondary text-red-700" : "btn"} confirm={user.active ? "Deactivate this login?" : undefined}>
              {user.active ? "Deactivate" : "Reactivate"}
            </SubmitButton>
          </form>
        </section>
      )}
      </>)}
    </div>
  );
}
