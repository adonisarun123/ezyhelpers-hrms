import Link from "next/link";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

export default function CareersLayout({ children }: LayoutProps<"/careers">) {
  return (
    <div className="min-h-screen">
      <header className="bg-brand-800">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-lg font-bold text-brand-700">{COMPANY[0]}</span>
          <Link href="/careers" className="font-semibold text-white">{COMPANY} careers</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}
