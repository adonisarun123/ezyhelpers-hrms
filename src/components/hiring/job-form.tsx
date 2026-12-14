import type { JobOpening } from "@/db/schema";
import { SubmitButton } from "../submit-button";

export function JobForm({ job, action, submit }: { job?: JobOpening; action: (fd: FormData) => Promise<void>; submit: string }) {
  return (
    <form action={action} className="card space-y-5 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="title">Job title *</label>
          <input id="title" name="title" className="input" required defaultValue={job?.title} placeholder="e.g. Housekeeping Supervisor" />
        </div>
        <div>
          <label className="label" htmlFor="department">Department</label>
          <input id="department" name="department" className="input" defaultValue={job?.department ?? ""} />
        </div>
        <div>
          <label className="label" htmlFor="location">Location</label>
          <input id="location" name="location" className="input" defaultValue={job?.location ?? ""} placeholder="e.g. Bengaluru" />
        </div>
        <div>
          <label className="label" htmlFor="category">Staff type</label>
          <select id="category" name="category" className="input" defaultValue={job?.category ?? "office_staff"}>
            <option value="office_staff">Office staff</option>
            <option value="field_helper">Field helper</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="employmentType">Job type</label>
          <select id="employmentType" name="employmentType" className="input" defaultValue={job?.employmentType ?? "Full time"}>
            {["Full time", "Part time", "Contract", "Internship"].map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="openings">Number of openings</label>
          <input id="openings" name="openings" type="number" min={1} className="input" defaultValue={job?.openings ?? 1} />
        </div>
        <div>
          <label className="label" htmlFor="targetDate">Fill by (optional)</label>
          <input id="targetDate" name="targetDate" type="date" className="input" defaultValue={job?.targetDate ?? ""} />
        </div>
        <div>
          <span className="label">Experience (years)</span>
          <div className="flex items-center gap-2">
            <input name="experienceMin" type="number" step="0.5" min={0} className="input" placeholder="Min" aria-label="Minimum experience" defaultValue={job?.experienceMin ?? ""} />
            <span className="text-slate-400">to</span>
            <input name="experienceMax" type="number" step="0.5" min={0} className="input" placeholder="Max" aria-label="Maximum experience" defaultValue={job?.experienceMax ?? ""} />
          </div>
        </div>
        <div>
          <span className="label">Monthly salary range (₹)</span>
          <div className="flex items-center gap-2">
            <input name="salaryMin" inputMode="numeric" className="input" placeholder="Min" aria-label="Minimum salary" defaultValue={job?.salaryMin ?? ""} />
            <span className="text-slate-400">to</span>
            <input name="salaryMax" inputMode="numeric" className="input" placeholder="Max" aria-label="Maximum salary" defaultValue={job?.salaryMax ?? ""} />
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="skills">Key skills (comma separated)</label>
          <input id="skills" name="skills" className="input" defaultValue={job?.skills.join(", ")} placeholder="e.g. Cooking, Hindi, Kannada" />
          <p className="mt-1 text-xs text-slate-500">Candidates with these skills are highlighted on the board and in search.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="scorecard">Interview scorecard (comma separated)</label>
          <input id="scorecard" name="scorecard" className="input" defaultValue={job?.scorecard?.join(", ") ?? ""} placeholder="e.g. Communication, Cooking skill, Punctuality, Hygiene" />
          <p className="mt-1 text-xs text-slate-500">Every interviewer scores each of these from 1 to 5, so feedback is easy to compare. Leave empty for a plain rating.</p>
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="description">Job description</label>
          <textarea id="description" name="description" className="input min-h-48" defaultValue={job?.description ?? ""}
            placeholder={"What the person will do, who they report to, timings, benefits…"} />
        </div>
        <div>
          <label className="label" htmlFor="hiringManager">Hiring manager</label>
          <input id="hiringManager" name="hiringManager" className="input" defaultValue={job?.hiringManager ?? ""} />
        </div>
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" className="input" defaultValue={job?.status ?? "open"}>
            <option value="open">Open, hiring now</option>
            <option value="draft">Draft</option>
            <option value="on_hold">On hold</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <label className="flex items-start gap-3 sm:col-span-2">
          <input type="checkbox" name="publicApply" defaultChecked={job?.publicApply ?? false} className="mt-1 h-4 w-4 accent-brand-600" />
          <span className="text-sm">
            <span className="font-medium text-slate-800">Show on the careers page</span>
            <span className="block text-slate-500">People can read the description and apply with their CV. Their application lands in this job with source &quot;Careers page&quot;.</span>
          </span>
        </label>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">{submit}</SubmitButton>
      </div>
    </form>
  );
}
