"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { uploadOneCv } from "@/app/(app)/hiring/actions";
import type { IngestResult } from "@/lib/hiring/service";
import { UploadIcon } from "../icons";

type Row = { file: File; status: "waiting" | "uploading" | "done"; result?: IngestResult };
const MAX = 4 * 1024 * 1024;

const LABEL: Record<IngestResult["outcome"], { text: string; cls: string }> = {
  added: { text: "New candidate", cls: "text-emerald-700" },
  updated: { text: "Already in system, CV added to their profile", cls: "text-amber-700" },
  same_file: { text: "Same CV already uploaded", cls: "text-slate-500" },
  error: { text: "Not saved", cls: "text-red-700" },
};

export function CvUploader({ jobs, sources, defaultJob, defaultSource }: {
  jobs: { id: number; title: string }[]; sources: string[]; defaultJob?: number; defaultSource?: string;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const jobRef = useRef<HTMLSelectElement>(null);
  const srcRef = useRef<HTMLSelectElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const add = (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => /\.(pdf|docx?|txt|rtf)$/i.test(f.name));
    setRows((r) => [...r, ...list.map((file) => ({ file, status: "waiting" as const }))]);
  };

  const start = async () => {
    setBusy(true);
    const jobId = jobRef.current?.value ?? "";
    const source = srcRef.current?.value ?? "";
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].status !== "waiting") continue;
      const file = rows[i].file;
      setRows((r) => r.map((x, j) => (j === i ? { ...x, status: "uploading" } : x)));
      let result: IngestResult;
      if (file.size > MAX) {
        result = { fileName: file.name, outcome: "error", message: "Bigger than 4 MB" };
      } else {
        const fd = new FormData();
        fd.set("file", file);
        fd.set("jobId", jobId);
        fd.set("source", source);
        try {
          result = await uploadOneCv(fd);
        } catch {
          result = { fileName: file.name, outcome: "error", message: "Upload failed, try again" };
        }
      }
      setRows((r) => r.map((x, j) => (j === i ? { ...x, status: "done", result } : x)));
    }
    setBusy(false);
  };

  const waiting = rows.filter((r) => r.status === "waiting").length;
  const done = rows.filter((r) => r.status === "done");
  const count = (o: IngestResult["outcome"]) => done.filter((r) => r.result?.outcome === o).length;

  return (
    <div className="space-y-4">
      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="src">Where did these CVs come from?</label>
          <select id="src" ref={srcRef} className="input" defaultValue={defaultSource ?? ""} disabled={busy}>
            <option value="">Not sure</option>
            {sources.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="job">Add them to this job (optional)</label>
          <select id="job" ref={jobRef} className="input" defaultValue={defaultJob ?? ""} disabled={busy}>
            <option value="">Just save to the candidate database</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
        </div>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        className={`card flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition-colors ${drag ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-500"}`}>
        <UploadIcon className="mb-2 h-8 w-8 text-brand-600" />
        <p className="font-medium text-slate-800">Drop CV files here, or click to choose</p>
        <p className="mt-1 text-sm text-slate-500">PDF or Word files, up to 4 MB each. You can pick many at once.</p>
        <input ref={inputRef} type="file" multiple accept=".pdf,.doc,.docx,.txt,.rtf" className="hidden"
          onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      </div>

      {rows.length > 0 && (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
            <p className="text-sm text-slate-600">
              {rows.length} file{rows.length === 1 ? "" : "s"}
              {done.length > 0 && <> · <b className="text-emerald-700">{count("added")} new</b> · {count("updated")} already in system · {count("same_file")} repeat · {count("error")} failed</>}
            </p>
            <div className="flex gap-2">
              {!busy && waiting > 0 && <button type="button" className="btn-secondary" onClick={() => setRows((r) => r.filter((x) => x.status !== "waiting"))}>Clear</button>}
              <button type="button" className="btn" disabled={busy || waiting === 0} onClick={start}>
                {busy ? `Reading CVs… ${done.length}/${rows.length}` : waiting === 0 ? "All done, add more files above" : `Upload ${waiting} CV${waiting === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
          <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
            {rows.map((r, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-700">{r.file.name}</span>
                {r.status === "waiting" && <span className="text-slate-400">Waiting</span>}
                {r.status === "uploading" && <span className="text-brand-700">Reading…</span>}
                {r.status === "done" && r.result && (
                  <span className="flex items-center gap-2 text-right">
                    <span className={LABEL[r.result.outcome].cls}>{r.result.message && r.result.outcome === "error" ? r.result.message : LABEL[r.result.outcome].text}</span>
                    {r.result.candidateId && (
                      <Link href={`/hiring/candidates/${r.result.candidateId}`} target="_blank" className="font-medium text-brand-700 hover:underline">
                        {r.result.name}
                      </Link>
                    )}
                    {r.result.message && r.result.outcome !== "error" && <span className="text-xs text-amber-700">({r.result.message})</span>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
