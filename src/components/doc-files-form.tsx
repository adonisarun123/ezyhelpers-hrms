"use client";
import { useState, useTransition } from "react";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;

/** Phone photos are large: shrink to at most 2000px and save as JPEG, so several fit in one upload. */
async function shrink(f: File): Promise<File> {
  const isImg = /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
  if (!isImg) return f;
  const keepPng = /png$/i.test(f.type || f.name) && f.size < 800 * 1024;
  if (keepPng || (f.size < 600 * 1024 && /jpe?g$/i.test(f.type || f.name))) return f;
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * File picker for documents: pick one or several files (they are joined into
 * one PDF on the server). Photos are shrunk in the browser before sending.
 */
export function DocFilesForm({
  action, children, submitLabel, compact = false,
}: {
  action: (fd: FormData) => Promise<void>;
  children?: React.ReactNode;
  submitLabel: string;
  compact?: boolean;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const total = files.reduce((a, f) => a + f.size, 0);
  const tooBig = total > MAX_BYTES;

  async function pick(list: FileList | null) {
    setBusy(true);
    setFiles(await Promise.all([...(list ?? [])].map(shrink)));
    setBusy(false);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!files.length || tooBig) return;
    const fd = new FormData(e.currentTarget);
    fd.delete("file");
    files.forEach((f) => fd.append("file", f, f.name));
    e.currentTarget.reset();
    setFiles([]);
    start(() => action(fd));
  }

  const move = (i: number, d: number) => setFiles((fs) => {
    const j = i + d;
    if (j < 0 || j >= fs.length) return fs;
    const n = [...fs];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  return (
    <form onSubmit={submit} className={compact ? "space-y-2" : "space-y-3"}>
      <div className={`flex flex-wrap items-end gap-3`}>
        {children}
        <div>
          {!compact && <label className="label" htmlFor="file">Files (PDF, photos or Word)</label>}
          <input className="input" id={compact ? undefined : "file"} name="file" type="file" multiple required
            accept={compact ? ".pdf,.jpg,.jpeg,.png,.webp" : ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"}
            aria-label={compact ? "Pages to add" : undefined}
            onChange={(e) => pick(e.currentTarget.files)} />
        </div>
        <button className={compact ? "btn-secondary" : "btn"} type="submit" disabled={busy || pending || !files.length || tooBig}>
          {pending ? "Uploading…" : busy ? "Preparing…" : submitLabel}
        </button>
      </div>
      {files.length > 1 && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <p className="mb-1 text-slate-600">
            These {files.length} files will be joined into one PDF, in this order{compact ? ", after the existing pages" : ""}:
          </p>
          <ol className="list-decimal space-y-0.5 pl-5">
            {files.map((f, i) => (
              <li key={i}>
                {f.name} <span className="text-slate-500">({kb(f.size)})</span>
                <button type="button" className="ml-2 text-xs text-brand-700 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${f.name} up`}>↑</button>
                <button type="button" className="ml-1 text-xs text-brand-700 disabled:opacity-30" disabled={i === files.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${f.name} down`}>↓</button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {files.length > 0 && (
        <p className={`text-xs ${tooBig ? "font-medium text-red-700" : "text-slate-500"}`}>
          {tooBig ? `These add up to ${kb(total)}, over the 4 MB limit. Pick fewer files or scan at a lower quality.` : `Total ${kb(total)} of 4 MB.`}
          {!compact && files.length === 1 && " Pick several files at once to join them into one PDF, e.g. Aadhaar front and back."}
        </p>
      )}
    </form>
  );
}
