import { Flash } from "@/components/flash";
import { PageHeader } from "@/components/page-header";
import { ImportForm } from "@/components/import-form";
import { DownloadIcon } from "@/components/icons";
import { requirePermission } from "@/lib/auth";

export default async function ImportEmployees({ searchParams }: PageProps<"/employees/import">) {
  await requirePermission("employees");
  const { error } = await searchParams;
  return (
    <div className="space-y-6">
      <PageHeader back={{ href: "/employees", label: "Employees" }} title="Add many employees at once"
        subtitle="Fill in a spreadsheet, upload it, check the list, and confirm." />
      <Flash error={error} />
      <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="font-semibold">1. Download the template</h2>
          <p className="text-sm text-slate-500">An Excel sheet with the right columns, an example row and a short guide.</p>
        </div>
        <a className="btn-secondary" href="/employees/import/template" download><DownloadIcon className="h-4 w-4" /> Download template</a>
      </section>
      <ImportForm />
    </div>
  );
}
