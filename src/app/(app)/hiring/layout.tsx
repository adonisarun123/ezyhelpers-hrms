import { HiringNav } from "@/components/hiring/hiring-nav";
import { requireAdmin } from "@/lib/auth";

export default async function HiringLayout({ children }: LayoutProps<"/hiring">) {
  await requireAdmin();
  return (
    <div>
      <HiringNav />
      {children}
    </div>
  );
}
