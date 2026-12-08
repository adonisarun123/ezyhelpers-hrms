import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { UserForm } from "@/components/user-form";
import { requirePermission } from "@/lib/auth";
import { createUser } from "../actions";
import { employeeOptions } from "../data";

export default async function NewUser({ searchParams }: PageProps<"/settings/users/new">) {
  const session = await requirePermission("users");
  const { error } = await searchParams;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add user" subtitle="Give someone a login and pick what they can do." back={{ href: "/settings/users", label: "Users and roles" }} />
      <Flash error={error} />
      <UserForm action={createUser} employees={await employeeOptions(null)} isNew submitLabel="Add user" canGrantAdmin={session.roles.includes("admin")} />
    </div>
  );
}
