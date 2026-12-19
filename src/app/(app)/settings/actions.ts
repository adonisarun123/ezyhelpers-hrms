"use server";
import { audit, changes } from "@/lib/audit";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";
import { DEFAULT_ESI, DEFAULT_PF, DEFAULT_PF_NEW_CEILING, DEFAULT_PT } from "@/lib/payroll/rules";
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
  await requirePermission("settings");
  let values;
  try {
    const pct = (k: string) => numOrNull(fd, k, { min: 0, max: 100 });
    const amt = (k: string) => numOrNull(fd, k, { min: 0, max: 100_000_000, int: true });
    values = {
      pfEmployeePct: pct("pfEmployeePct"),
      pfEmployerPct: pct("pfEmployerPct"),
      pfEpsPct: pct("pfEpsPct"),
      pfWageCeiling: amt("pfWageCeiling"),
      pfNewWageCeiling: amt("pfNewWageCeiling"),
      pfNewCeilingFrom: isIsoDate(fd.get("pfNewCeilingFrom")) ? String(fd.get("pfNewCeilingFrom")) : null,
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
  if ((values.pfNewWageCeiling === null) !== (values.pfNewCeilingFrom === null)) {
    return back("/settings", "error=" + encodeURIComponent("Enter both the new PF wage ceiling and the date it starts, or leave both empty."));
  }
  if (values.pfEpsPct !== null && values.pfEmployerPct !== null && values.pfEpsPct > values.pfEmployerPct) {
    return back("/settings", "error=EPS+%25+cannot+be+more+than+the+employer+PF+%25");
  }
  const before = await getStatutorySettings();
  await db.update(schema.statutorySettings).set(values).where(eq(schema.statutorySettings.id, 1));
  await audit("update", "statutory_rates", 1, "Changed PF, ESI or PT rates", changes(before, values));
  revalidatePath("/settings");
  back("/settings", "ok=Rates+saved");
}

/** Fills only the empty rate fields with the draft suggestions. */
export async function fillDraftRates() {
  await requirePermission("settings");
  const s = await getStatutorySettings();
  const pick = <T,>(cur: T | null, v: T) => (cur === null ? v : cur);
  await db.update(schema.statutorySettings).set({
    pfEmployeePct: pick(s.pfEmployeePct, DEFAULT_PF.employeeRate * 100),
    pfEmployerPct: pick(s.pfEmployerPct, DEFAULT_PF.employerRate * 100),
    pfEpsPct: pick(s.pfEpsPct, DEFAULT_PF.epsRate * 100),
    pfWageCeiling: pick(s.pfWageCeiling, DEFAULT_PF.wageCeiling),
    pfNewWageCeiling: pick(s.pfNewWageCeiling, DEFAULT_PF_NEW_CEILING.wageCeiling),
    pfNewCeilingFrom: pick(s.pfNewCeilingFrom, DEFAULT_PF_NEW_CEILING.from),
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
  await audit("update", "statutory_rates", 1, "Filled empty rates with draft suggestions");
  revalidatePath("/settings");
  back("/settings", "ok=Empty+fields+filled+with+draft+suggestions.+Have+your+CA+check+them.");
}

function parseSlabs(fd: FormData, prefix = "", max = 10) {
  const slabs: { upTo: number | null; ratePct: number }[] = [];
  for (let i = 0; i < max; i++) {
    const rate = numOrNull(fd, `${prefix}rate_${i}`, { min: 0, max: 100 });
    const upTo = numOrNull(fd, `${prefix}upTo_${i}`, { min: 1, int: true });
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
  return slabs;
}

export async function saveOldRegime(fyStart: number, fd: FormData) {
  await requirePermission("settings");
  const path = `/settings/tax/${fyStart}`;
  const prev = await db.query.taxYears.findFirst({ where: eq(schema.taxYears.fyStart, fyStart) });
  if (!prev) return back(path, "error=Save+the+new-regime+figures+first");
  let oldRegime;
  try {
    const req = (k: string, max?: number) => {
      const n = numOrNull(fd, `o_${k}`, { min: 0, max });
      if (n === null) throw new Error("Fill in every old-regime amount");
      return n;
    };
    oldRegime = {
      standardDeduction: req("standardDeduction"), rebateIncomeLimit: req("rebateIncomeLimit"), rebateMax: req("rebateMax"),
      cap80c: req("cap80c"), cap80d: req("cap80d"), capHomeLoanInterest: req("capHomeLoanInterest"), cap80ccd1b: req("cap80ccd1b"),
      hraMetroPct: req("hraMetroPct", 100), hraOtherPct: req("hraOtherPct", 100),
      slabs: parseSlabs(fd, "o_", 6),
    };
  } catch (e) {
    return back(path, `error=${encodeURIComponent((e as Error).message)}#old`);
  }
  await db.update(schema.taxYears).set({ oldRegime, updatedAt: new Date() }).where(eq(schema.taxYears.fyStart, fyStart));
  await audit("update", "tax_year", fyStart, `Saved old-regime rules for FY ${fyStart}-${String(fyStart + 1).slice(2)}`, changes(prev.oldRegime ?? {}, oldRegime));
  revalidatePath(path);
  back(path, "ok=Old-regime+rules+saved");
}

export async function saveTaxYear(fyStart: number, fd: FormData) {
  await requirePermission("settings");
  const path = `/settings/tax/${fyStart}`;
  let row;
  try {
    const req = (k: string, int = true) => {
      const n = numOrNull(fd, k, { min: 0, int });
      if (n === null) throw new Error("Fill in every amount above the slab table");
      return n;
    };
    const slabs = parseSlabs(fd);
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
  const prevTax = await db.query.taxYears.findFirst({ where: eq(schema.taxYears.fyStart, fyStart) });
  await db.insert(schema.taxYears).values(row).onConflictDoUpdate({ target: schema.taxYears.fyStart, set: row });
  await audit(prevTax ? "update" : "create", "tax_year", fyStart, `Saved income-tax slabs for FY ${fyStart}-${String(fyStart + 1).slice(2)}`, changes(prevTax ?? {}, row));
  revalidatePath("/settings");
  back(path, "ok=Saved");
}

export async function openTaxYear(fd: FormData) {
  await requirePermission("settings");
  const fy = Number(fd.get("fy"));
  if (!Number.isInteger(fy) || fy < 2020 || fy > 2100) back("/settings", "error=Choose+a+financial+year");
  redirect(`/settings/tax/${fy}`);
}

export async function deleteTaxYear(fyStart: number) {
  await requirePermission("settings");
  await db.delete(schema.taxYears).where(eq(schema.taxYears.fyStart, fyStart));
  await audit("delete", "tax_year", fyStart, `Removed income-tax slabs for FY ${fyStart}-${String(fyStart + 1).slice(2)}`);
  revalidatePath("/settings");
  back("/settings", "ok=Tax+year+removed");
}

export async function saveWeeklyOff(fd: FormData) {
  await requirePermission("settings");
  const days = fd.getAll("weeklyOff").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  await getStatutorySettings();
  await db.update(schema.statutorySettings).set({ weeklyOff: days, updatedAt: new Date() }).where(eq(schema.statutorySettings.id, 1));
  await audit("update", "weekly_off", 1, "Changed weekly off days", { days });
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Weekly+off+saved");
}

/** Which days of attendance a month's salary follows: the calendar month, or e.g. 26th to 25th. */
export async function saveAttendancePeriod(fd: FormData) {
  await requirePermission("settings");
  const n = Number(fd.get("attendanceCutoffDay"));
  const day = Number.isInteger(n) && n >= 1 && n <= 27 ? n : 0;
  await getStatutorySettings();
  await db.update(schema.statutorySettings).set({ attendanceCutoffDay: day, updatedAt: new Date() }).where(eq(schema.statutorySettings.id, 1));
  await audit("update", "attendance_period", 1, day ? `Pay now follows attendance from day ${day + 1} of last month to day ${day} of the month` : "Pay now follows attendance for the calendar month", { day });
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Attendance+period+saved");
}

export async function addHoliday(fd: FormData) {
  await requirePermission("settings");
  const date = fd.get("date");
  const name = String(fd.get("name") ?? "").trim();
  if (!isIsoDate(date) || !name) back("/settings/holidays", "error=Enter+a+date+and+a+name");
  const officeId = Number(fd.get("officeId") || 0);
  if (officeId) {
    const office = await db.query.offices.findFirst({ where: eq(schema.offices.id, officeId) });
    if (!office) back("/settings/holidays", "error=Office+not+found");
    await db.insert(schema.officeHolidays).values({ officeId, date: String(date), name })
      .onConflictDoUpdate({ target: [schema.officeHolidays.officeId, schema.officeHolidays.date], set: { name } });
    await audit("create", "holiday", String(date), `Added holiday ${name} on ${date} for ${office!.name}`);
  } else {
    await db.insert(schema.holidays).values({ date: String(date), name })
      .onConflictDoUpdate({ target: schema.holidays.date, set: { name } });
    await audit("create", "holiday", String(date), `Added holiday ${name} on ${date}`);
  }
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Holiday+saved");
}

export async function deleteHoliday(id: number) {
  await requirePermission("settings");
  const h = await db.query.holidays.findFirst({ where: eq(schema.holidays.id, id) });
  await db.delete(schema.holidays).where(eq(schema.holidays.id, id));
  if (h) await audit("delete", "holiday", h.date, `Removed holiday ${h.name} on ${h.date}`);
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Holiday+removed");
}

export async function deleteOfficeHoliday(id: number) {
  await requirePermission("settings");
  const h = await db.query.officeHolidays.findFirst({ where: eq(schema.officeHolidays.id, id) });
  await db.delete(schema.officeHolidays).where(eq(schema.officeHolidays.id, id));
  if (h) await audit("delete", "holiday", h.date, `Removed office holiday ${h.name} on ${h.date}`);
  revalidatePath("/settings/holidays");
  back("/settings/holidays", "ok=Holiday+removed");
}

/** Adds or edits an office. */
export async function saveOffice(id: number | null, fd: FormData) {
  await requirePermission("settings");
  const get = (k: string) => String(fd.get(k) ?? "").trim() || null;
  const name = get("name");
  if (!name) back("/settings/offices", "error=Give+the+office+a+name");
  const values = { name: name!, city: get("city"), state: get("state"), address: get("address"), active: id ? fd.get("active") === "on" : true };
  try {
    if (id) await db.update(schema.offices).set(values).where(eq(schema.offices.id, id));
    else await db.insert(schema.offices).values(values);
  } catch {
    back("/settings/offices", "error=There+is+already+an+office+with+that+name");
  }
  await audit(id ? "update" : "create", "office", id ?? name, `${id ? "Edited" : "Added"} office ${name}`, values);
  revalidatePath("/settings/offices");
  back("/settings/offices", `ok=${encodeURIComponent(`${name} saved`)}`);
}

export async function saveLeaveType(id: number | null, fd: FormData) {
  await requirePermission("settings");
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
  await audit(id ? "update" : "create", "leave_type", id ?? code, `Saved leave type ${code} (${name})`, values);
  revalidatePath("/settings/leave-types");
  back("/settings/leave-types", "ok=Leave+type+saved");
}

export async function saveEmployer(fd: FormData) {
  await requirePermission("settings");
  const get = (k: string) => String(fd.get(k) ?? "").trim() || null;
  const values = {
    employerName: get("employerName"), employerAddress: get("employerAddress"),
    employerTan: get("employerTan")?.toUpperCase() ?? null, employerPan: get("employerPan")?.toUpperCase() ?? null,
    responsiblePerson: get("responsiblePerson"), responsibleDesignation: get("responsibleDesignation"),
  };
  if (values.employerTan && !/^[A-Z]{4}[0-9]{5}[A-Z]$/.test(values.employerTan)) back("/settings", "error=TAN+should+look+like+BLRE12345A");
  if (values.employerPan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(values.employerPan)) back("/settings", "error=PAN+should+look+like+ABCDE1234F");
  const before = await getStatutorySettings();
  await db.update(schema.statutorySettings).set({ ...values, updatedAt: new Date() }).where(eq(schema.statutorySettings.id, 1));
  await audit("update", "employer", 1, "Changed employer details", changes(before, values));
  revalidatePath("/settings");
  back("/settings", "ok=Employer+details+saved");
}

const wholeRupees = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n) : null;
};

/** Adds or replaces one Professional Tax slab for a state. */
export async function savePtSlab(fd: FormData) {
  await requirePermission("settings");
  const state = String(fd.get("state") ?? "").trim().replace(/\s+/g, " ");
  const fromGross = wholeRupees(fd.get("fromGross"));
  const monthly = wholeRupees(fd.get("monthly"));
  const febRaw = String(fd.get("february") ?? "").trim();
  const february = febRaw === "" ? monthly : wholeRupees(febRaw);
  if (!state || fromGross === null || monthly === null || february === null || monthly > 2500 || february > 2500) {
    back("/settings/offices", "error=Enter+the+state,+the+gross+the+slab+starts+at,+and+a+monthly+PT+of+₹0+to+₹2,500");
  }
  await db.insert(schema.ptSlabs).values({ state, fromGross: fromGross!, monthly: monthly!, february: february! })
    .onConflictDoUpdate({ target: [schema.ptSlabs.state, schema.ptSlabs.fromGross], set: { monthly: monthly!, february: february! } });
  await audit("update", "pt_slab", state, `Set ${state} PT: ₹${monthly} a month (₹${february} in February) from ₹${fromGross} gross`);
  revalidatePath("/settings/offices");
  back("/settings/offices", "ok=PT+slab+saved#pt");
}

export async function deletePtSlab(id: number) {
  await requirePermission("settings");
  const [row] = await db.delete(schema.ptSlabs).where(eq(schema.ptSlabs.id, id)).returning();
  if (row) await audit("delete", "pt_slab", row.state, `Removed ${row.state} PT slab from ₹${row.fromGross}`);
  revalidatePath("/settings/offices");
  back("/settings/offices", "ok=PT+slab+removed#pt");
}
