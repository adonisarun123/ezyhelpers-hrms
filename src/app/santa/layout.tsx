import type { Metadata, Viewport } from "next";
import { BrandMark } from "@/components/brand";

const COMPANY = process.env.COMPANY_NAME ?? "EzyHelpers";

export const metadata: Metadata = {
  title: "Secret Santa",
  // Personal links: never indexed, never sent on as a referrer, no rich previews with personal data.
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  openGraph: null,
};
export const viewport: Viewport = { themeColor: "#103D32" };

export default function SantaLayout({ children }: LayoutProps<"/santa">) {
  return (
    <div className="min-h-screen bg-[#FFFAF1] text-[#103D32]">
      <header className="bg-[#103D32]">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <span className="rounded-lg bg-white p-1"><BrandMark size={28} /></span>
          <span className="font-semibold text-white">{COMPANY} Secret Santa</span>
        </div>
        <div className="h-1 bg-[#A3213B]" aria-hidden="true" />
      </header>
      <main className="mx-auto max-w-xl px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">{children}</main>
    </div>
  );
}
