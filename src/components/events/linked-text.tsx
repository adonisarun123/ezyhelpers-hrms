import { linkParts } from "@/lib/events/rules";

/** Plain text with web addresses turned into links. */
export function LinkedText({ text }: { text: string }) {
  return <>{linkParts(text).map((p, i) => p.href
    ? <a key={i} href={p.href} target="_blank" rel="noreferrer noopener" className="break-all text-brand-700 underline underline-offset-2">{p.text}</a>
    : <span key={i}>{p.text}</span>)}</>;
}
