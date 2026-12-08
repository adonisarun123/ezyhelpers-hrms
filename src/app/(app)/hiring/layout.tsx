import { HiringNav } from "@/components/hiring/hiring-nav";
import { requirePermission } from "@/lib/auth";

export default async function HiringLayout({ children }: LayoutProps<"/hiring">) {
  await requirePermission("hiring");
  return (
    <div>
      <HiringNav />
      {children}
    </div>
  );
}
