"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { DEFAULT_ESI, DEFAULT_PF, DEFAULT_PT } from "@/lib/payroll/rules";
import { getStatutorySettings } from "@/lib/settings";

const back = (path: string, q: string): never => redirect(`${path}?${q}`);

function numOrNull(fd: FormData, k: string, opts: { min?: number; max?: number; int?: boolean } = {}) {
  const raw = String(fd.get(k) ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${k} must be a number`);
  if (opts.int && !Number.isInteger(n)) throw new Error(`${k} must be a whole number`);
  if (opts.min !== undefined && n < opts.min) throw new Error(`${k} is too small`);
  if (opts.max !== undefined && n > opts.max) throw new Error(`${k} is too large`);
  return n;
}

export async function saveRates(fd: FormData) {
  await requireAdmin();
  let values;
  try {
    const pct = (k: string) => numOrNull(fd, k, { min: 0, max: 100 });
    const amt = (k: string) => numOrNull(fd, k, { min: 0, max: 100_000_000, int: true });
    values = {
      pfEmployeePct: pct("pfEmployeePct"),
      pfEmployerPct: pct("pfEmployerPct"),
      pfEpsPct: pct("pfEpsPct"),
      pfWageCeiling: amt("pfWageCeiling"),
      pfEdliPct: pct("pfEdliPct"),
      pfAdminPct: pct("pfAdminPct"),
      pfEpsAgeLimit: numOrNull(fd, "pfEpsAgeLimit", { min: 1, max: 120, int: true }),
      esiWageLimit: amt("esiWageLimit"),
      esiEmployeePct: pct("esiEmployeePct"),
      esiEmployerPct: pct("esiEmployerPct"),
      ptThreshold: amt("ptThreshold"),
      ptMonthly: amt("ptMonthly"),
      ptFebruary: amt("ptFebruary"),
      verifiedBy: String(fd.get("verifiedBy") ?? "").trim() || null,
      verifiedOn: isIsoDate(fd.get("verifiedOn")) ? String(fd.get("verifiedOn")) : null,
      updatedAt: new Date(),
    };
  } catch (e) {
    return back("/settings", `error=${encodeURIComponent((e as Error).message)}`);
  }
  if (values.pfEpsPct !== null && values.pfEmployerPct !== null && values.pfEpsPct > values.pfEmployerPct) {
    return back("/settings", "error=EPS+%25+cannot+be+more+than+the+employer+PF+%25");
  }
  await getStatutorySettings();
  await db.update(schema.statutorySettings).set(values).where(eq(schema.statutorySettings.id, 1));
  revalidatePath("/settings");
  back("/settings", "ok=Rates+saved");
}

/** Fills only the empty rate fields with the draft suggestions. */
export async function fillDraftRates() {
  await requireAdmin();
  const s = await getStatutorySettings();
  const pick = <T,>(cur: T | null, v: T) => (cur === null ? v : cur);
  await db.update(schema.statutorySettings).set({
    pfEmployeePct: pick(s.pfEmployeePct, DEFAULT_PF.employeeRate * 100),
    pfEmployerPct: pick(s.pfEmployerPct, DEFAULT_PF.employerRate * 100),
    pfEpsPct: pick(s.pfEpsPct, DEFAULT_PF.epsRate * 100),
    pfWageCeiling: pick(s.pfWageCeiling, DEFAULT_PF.wageCeiling),
    pfEdliPct: pick(s.pfEdliPct, DEFAULT_PF.edliRate * 100),
    pfAdminPct: pick(s.pfAdminPct, DEFAULT_PF.adminRate * 100),
    pfEpsAgeLimit: pick(s.pfEpsAgeLimit, DEFAULT_PF.epsAgeLimit),
    esiWageLimit: pick(s.esiWageLimit, DEFAULT_ESI.wageLimit),
    esiEmployeePct: pick(s.esiEmployeePct, DEFAULT_ESI.employeeRate * 100),
    esiEmployerPct: pick(s.esiEmployerPct, DEFAULT_ESI.employerRate * 100),
    ptThreshold: pick(s.ptThreshold, DEFAULT_PT.threshold),
    ptMonthly: pick(s.ptMonthly, DEFAULT_PT.monthly),
    ptFebruary: pick(s.ptFebruary, DEFAULT_PT.february),
    updatedAt: new Date(),
  }).where(eq(schema.statutorySettings.id, 1));
  revalidatePath("/settings");
  back("/settings", "ok=Empty+fields+filled+with+draft+suggestions.+Have+your+CA+check+them.");
}

export async function saveTaxYear(fyStart: number, fd: FormData) {
  await requireAdmin();
  const path = `/settings/tax/${fyStart}`;
  let row;
  try {
    const req = (k: string, int = true) => {
      const n = numOrNull(fd, k, { min: 0, int });
      if (n === null) throw new Error("Fill in every amount above the slab table");
      return n;
    };
    const slabs: { upTo: number | null; ratePct: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const rate = numOrNull(fd, `rate_${i}`, { min: 0, max: 100 });
      const upTo = numOrNull(fd, `upTo_${i}`, { min: 1, int: true });
      if (rate === null && upTo === null) continue;
      if (rate === null) throw new Error(`Slab ${i + 1} needs a rate`);
      slabs.push({ upTo, ratePct: rate });
    }
    if (!slabs.length) throw new Error("Add at least one slab");
    for (let i = 0; i < slabs.length; i++) {
      const last = i === slabs.length - 1;
      if (last && slabs[i].upTo !== null) throw new Error("Leave 'up to' empty on the last slab (no upper limit)");
      if (!last && slabs[i].upTo === null) throw new Error("Only the last slab can have an empty 'up to'");
      if (i > 0 && !last && slabs[i].upTo! <= slabs[i - 1].upTo!) throw new Error("Slab limits must go up");
    }
    row = {
      fyStart,
      standardDeduction: req("standardDeduction"),
      rebateIncomeLimit: req("rebateIncomeLimit"),
      rebateMax: req("rebateMax"),
      cessPct: req("cessPct", false),
      surchargeThreshold: req("surchargeThreshold"),
      slabs,
      updatedAt: new Date(),
    };
  } catch (e) {
    return back(path, `error=${encodeURIComponent((e as Error).message)}`);
  }
  await db.insert(schema.taxYears).values(row).onConflictDoUpdate({ target: schema.taxYears.fyStart, set: row });
  revalidatePath("/settings");
  back(path, "ok=Saved");
}

export async function openTaxYear(fd: FormData) {
  await requireAdmin();
  const fy = Number(fd.get("fy"));
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) back("/settings", "error=Choose+a+financial+year");
  redirect(`/settings/tax/${fy}`);
}

export async function deleteTaxYear(fyStart: number) {
  await requireAdmin();
  await db.delete(schema.taxYears).where(eq(schema.taxYears.fyStart, fyStart));
  revalidatePath("/settings");
  back("/settings", "ok=Tax+year+removed");
}

export async function saveWeeklyOff(fd: FormData) {
  await requireAdmin();
  const days = fd.getAll("weeklyOff").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  await getStatutorySettings();
  await db.update(schema.statutorySettings).set({ weeklyOff: days, updatedAt: new Date() }).where(eq(schema.statutorySettings.id, 1));
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Weekly+off+saved");
}

export async function addHoliday(fd: FormData) {
  await requireAdmin();
  const date = fd.get("date");
  const name = String(fd.get("name") ?? "").trim();
  if (!isIsoDate(date) || !name) back("/settings/holidays", "error=Enter+a+date+and+a+name");
  await db.insert(schema.holidays).values({ date: String(date), name })
    .onConflictDoUpdate({ target: schema.holidays.date, set: { name } });
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Holiday+saved");
}

export async function deleteHoliday(id: number) {
  await requireAdmin();
  await db.delete(schema.holidays).where(eq(schema.holidays.id, id));
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Holiday+removed");
}

export async function saveLeaveType(id: number | null, fd: FormData) {
  await requireAdmin();
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  const name = String(fd.get("name") ?? "").trim();
  const quota = Number(fd.get("annualQuota") ?? 0);
  if (!code || !name || !Number.isFinite(quota) || quota < 0) {
    back("/settings/leave-types", "error=Enter+a+code,+a+name+and+a+quota+of+0+or+more");
  }
  const values = { code, name, paid: fd.get("paid") === "on", annualQuota: quota, active: fd.get("hasActive") ? fd.get("active") === "on" : true };
  try {
    if (id) await db.update(schema.leaveTypes).set(values).where(eq(schema.leaveTypes.id, id));
    else await db.insert(schema.leaveTypes).values(values);
  } catch {
    back("/settings/leave-types", "error=That+code+is+already+used");
  }
  revalidatePath("/settings/leave-types");
  back("/settings/leave-types", "ok=Leave+type+saved");
}
