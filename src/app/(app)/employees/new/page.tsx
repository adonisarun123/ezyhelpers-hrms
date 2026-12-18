import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Flash } from "@/components/flash";
import { EmployeeForm } from "@/components/employee-form";
import { requirePermission } from "@/lib/auth";
import { managerChoices, officeChoices } from "@/lib/people";
import { createEmployee } from "../actions";

export default async function NewEmployee({ searchParams }: PageProps<"/employees/new">) {
  await requirePermission("employees");
  const { error } = await searchParams;
  const [offices, managers] = await Promise.all([officeChoices(), managerChoices()]);
  return (
    <div>
      <PageHeader back={{ href: "/employees", label: "Employees" }} title="Add employee"
        subtitle={<>Adding several people? <Link className="text-brand-700 underline" href="/employees/import">Import them from Excel</Link> instead.</>} />
      <Flash error={error} />
      <EmployeeForm action={createEmployee} submitLabel="Add employee" offices={offices} managers={managers} />
    </div>
  );
}
