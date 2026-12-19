import type { Section } from "./employee-schema";

type ProfileInput = {
  payrollStatus: "on_payroll" | "off_payroll";
  status: "active" | "exited";
  phone: string | null; dateOfJoining: string | null; dateOfBirth: string | null;
  address: string | null; permanentAddress?: string | null; emergencyContactPhone: string | null; fatherOrSpouseName: string | null;
  basic: number; hra: number; special: number; medical?: number; conveyance?: number;
  pfApplicable: boolean; esiMode: "auto" | "yes" | "no";
  pan: string | null; uan: string | null; esiNumber: string | null;
  bankAccount: string | null; bankIfsc: string | null;
};

export type MissingItem = { section: Section; label: string; why: string };

/** Default ESI wage limit; pass the one from Settings when known. */
const ESI_LIMIT = 21000;

/** What HR still needs to fill in for this person, and why it matters. */
export function missingDetails(e: ProfileInput, esiLimit = ESI_LIMIT): MissingItem[] {
  const out: MissingItem[] = [];
  const need = (cond: unknown, section: Section, label: string, why: string) => {
    if (!cond) out.push({ section, label, why });
  };
  need(e.phone, "personal", "Mobile number", "to reach them");
  need(e.dateOfJoining, "job", "Date of joining", "for payroll and leave");
  need(e.address, "personal", "Address", "for records");
  if (e.permanentAddress !== undefined) need(e.permanentAddress, "personal", "Permanent home address", "for records and background checks");
  need(e.emergencyContactPhone, "personal", "Emergency contact", "for emergencies");
  if (e.payrollStatus === "on_payroll") {
    const gross = e.basic + e.hra + (e.medical ?? 0) + (e.conveyance ?? 0) + e.special;
    need(gross > 0, "salary", "Monthly salary", "needed to run payroll");
    need(e.bankAccount, "bank", "Bank account number", "for salary transfer");
    need(e.bankIfsc, "bank", "Bank IFSC", "for salary transfer");
    need(e.pan, "bank", "PAN", "for income tax");
    need(e.dateOfBirth, "personal", "Date of birth", "for PF");
    if (e.pfApplicable) {
      need(e.uan, "bank", "PF number (UAN)", "for the EPF return");
      need(e.fatherOrSpouseName, "personal", "Father's or spouse's name", "for PF registration");
    }
    const esi = e.esiMode === "yes" || (e.esiMode === "auto" && gross > 0 && gross <= esiLimit);
    if (esi) need(e.esiNumber, "bank", "ESI number", "for the ESIC return");
  }
  return out;
}
