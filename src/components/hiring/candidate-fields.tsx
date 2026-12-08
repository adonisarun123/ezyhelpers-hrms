import type { Candidate } from "@/db/schema";

/** Candidate detail inputs shared by the add and edit forms. */
export function CandidateFields({ c, sources, narrow }: { c?: Candidate; sources: string[]; narrow?: boolean }) {
  const f = (name: keyof Candidate, label: string, o: { type?: string; placeholder?: string; full?: boolean; step?: string; inputMode?: "numeric" } = {}) => {
    const v = c?.[name];
    return (
      <div className={o.full && !narrow ? "sm:col-span-2" : ""}>
        <label className="label" htmlFor={name}>{label}</label>
        <input id={name} name={name} type={o.type ?? "text"} step={o.step} inputMode={o.inputMode} className="input" placeholder={o.placeholder}
          defaultValue={Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v)} required={name === "name"} />
      </div>
    );
  };
  const allSources = c?.source && !sources.includes(c.source) ? [...sources, c.source] : sources;
  return (
    <div className={`grid gap-4 ${narrow ? "" : "sm:grid-cols-2"}`}>
      {f("name", "Full name *", { full: true })}
      {f("phone", "Mobile", { placeholder: "+91 98xxx xxxxx" })}
      {f("email", "Email", { type: "email" })}
      {f("location", "Current location")}
      {f("experienceYears", "Total experience (years)", { type: "number", step: "0.1" })}
      {f("currentTitle", "Current / last job title")}
      {f("currentCompany", "Current / last employer")}
      {f("currentCtc", "Current salary (₹ a month)", { inputMode: "numeric" })}
      {f("expectedCtc", "Expected salary (₹ a month)", { inputMode: "numeric" })}
      {f("noticeDays", "Notice period (days)", { type: "number" })}
      <div>
        <label className="label" htmlFor="source">Source</label>
        <select id="source" name="source" className="input" defaultValue={c?.source ?? ""}>
          <option value="">Not recorded</option>
          {allSources.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {f("sourceDetail", "Source details", { placeholder: "e.g. referred by Ravi, Indeed job ID…" })}
      {f("linkedinUrl", "LinkedIn / profile link")}
      {f("skills", "Skills (comma separated)", { full: true })}
      {f("tags", "Tags (comma separated)", { full: true, placeholder: "e.g. Night shift OK, Has two-wheeler" })}
    </div>
  );
}
