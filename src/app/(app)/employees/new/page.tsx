import { Flash } from "@/components/flash";
import { EmployeeForm } from "@/components/employee-form";
import { requireAdmin } from "@/lib/auth";
import { createEmployee } from "../actions";

export default async function NewEmployee({ searchParams }: PageProps<"/employees/new">) {
  await requireAdmin();
  const { error } = await searchParams;
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Add employee</h1>
      <Flash error={error} />
      <EmployeeForm action={createEmployee} submitLabel="Add employee" />
    </div>
  );
}
