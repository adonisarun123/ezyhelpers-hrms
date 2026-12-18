import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "Secret Santa",
  // Personal links: never indexed, never sent on as a referrer, no rich previews with personal data.
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  openGraph: null,
};
export const viewport: Viewport = { themeColor: "#103D32" };

/** Each Santa page picks its own look: PaperShell (personal page) or FestiveShell (group link, simple mode). */
export default function SantaLayout({ children }: LayoutProps<"/santa">) {
  return <>{children}</>;
}
