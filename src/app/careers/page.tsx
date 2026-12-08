import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { db, schema } from "@/db";

export const metadata = { title: "Careers" };

export default async function Careers() {
  await connection();
  const jobs = await db.select().from(schema.jobOpenings)
    .where(and(eq(schema.jobOpenings.status, "open"), eq(schema.jobOpenings.publicApply, true)))
    .orderBy(desc(schema.jobOpenings.createdAt));
  return (
    <div>
      <h1 className="text-2xl font-semibold">Open positions</h1>
      <p className="mt-1 mb-6 text-slate-500">Pick a role to read more and apply.</p>
      {jobs.length === 0 ? <p className="card p-6 text-slate-500">There are no openings right now. Please check back soon.</p> : (
        <div className="space-y-3">
          {jobs.map((j) => (
            <Link key={j.id} href={`/careers/${j.id}`} className="card block p-4 hover:border-brand-200">
              <div className="font-medium text-slate-900">{j.title}</div>
              <div className="text-sm text-slate-500">{[j.location, j.employmentType, j.department].filter(Boolean).join(" · ")}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
