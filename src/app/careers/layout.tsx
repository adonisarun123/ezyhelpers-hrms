import Link from "next/link";
import { BrandMark } from "@/components/brand";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

export default function CareersLayout({ children }: LayoutProps<"/careers">) {
  return (
    <div className="min-h-screen">
      <header className="bg-brand-800">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          <BrandMark size={40} />
          <Link href="/careers" className="font-semibold text-white">{COMPANY} careers</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}
