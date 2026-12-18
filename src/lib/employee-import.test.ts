import { describe, expect, it } from "vitest";
import { IMPORT_COLUMNS, IMPORT_EXAMPLE, parseCsv, parseImport, toIsoDate } from "./employee-import";

describe("employee import", () => {
  it("reads the template example", () => {
    const { rows, unknownHeaders } = parseImport([[...IMPORT_COLUMNS], IMPORT_EXAMPLE]);
    expect(unknownHeaders).toEqual([]);
    expect(rows[0].error).toBeUndefined();
    expect(rows[0].data).toMatchObject({
      empCode: "EH001", category: "office_staff", payrollStatus: "on_payroll",
      basic: 15000, hra: 6000, medical: 1250, conveyance: 1600, special: 6150, dateOfJoining: "2025-04-01", pan: "ABCDE1234F",
      gender: "female", bankName: "HDFC Bank", fatherOrSpouseName: "Ramesh Sharma",
    });
  });
  it("explains bad rows and skips blank lines", () => {
    const { rows } = parseImport([
      ["Employee code", "Name", "Category", "On payroll", "Gross"],
      ["H1", "Ravi", "Field helper", "No", ""],
      ["", "", "", "", ""],
      ["H2", "Asha", "Driver", "Yes", "15000"],
      ["H3", "Meena", "Field helper", "Yes", ""],
      ["h1", "Ravi again", "Field helper", "No", ""],
    ]);
    expect(rows.map((r) => [r.line, !!r.data])).toEqual([[2, true], [4, false], [5, false], [6, false]]);
    expect(rows[1].error).toMatch(/Staff category/);
    expect(rows[2].error).toMatch(/gross salary/);
    expect(rows[3].error).toMatch(/line 2/);
  });
  it("reads dates in common formats", () => {
    expect(toIsoDate("5/1/2026")).toBe("2026-01-05");
    expect(toIsoDate("2026-01-05")).toBe("2026-01-05");
    expect(toIsoDate(new Date(Date.UTC(2026, 0, 5)))).toBe("2026-01-05");
    expect(toIsoDate("31-02-2026")).toBeNull();
  });
  it("parses quoted CSV", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });
});
