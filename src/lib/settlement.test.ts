import { describe, expect, it } from "vitest";
import { finalMonthPay, gratuityFor, serviceLength, settlementTotals } from "./settlement";
import { ptAmount } from "./payroll/rules";

describe("serviceLength", () => {
  it("counts both the first and last day", () => {
    expect(serviceLength("2021-01-01", "2025-12-31")).toEqual({ years: 5, months: 0, days: 0 });
    expect(serviceLength("2024-03-15", "2024-09-14")).toEqual({ years: 0, months: 6, days: 0 });
  });
});

describe("gratuityFor", () => {
  it("is nothing under 5 years", () => {
    expect(gratuityFor("2022-01-01", "2026-06-30", 20000).amount).toBe(0);
  });
  it("is 15/26 of Basic per completed year", () => {
    expect(gratuityFor("2020-01-01", "2025-12-31", 26000)).toMatchObject({ years: 6, amount: 90000 });
  });
  it("rounds a part year over 6 months up", () => {
    expect(gratuityFor("2019-01-01", "2025-07-15", 26000).years).toBe(7);
    expect(gratuityFor("2019-01-01", "2025-06-30", 26000).years).toBe(6);
  });
});

describe("settlementTotals", () => {
  it("adds earnings and takes off recoveries", () => {
    const t = settlementTotals({ salaryAmount: 10000, leaveDays: 2.5, leaveRate: 1000, gratuity: 0, otherEarnings: 500,
      noticeDays: 3, noticeRate: 1000, advanceRecovery: 2000, otherDeductions: 0 });
    expect(t).toEqual({ leaveAmount: 2500, noticeAmount: 3000, earnings: 13000, deductions: 5000, net: 8000 });
  });
  it("pays a part month pro rata", () => {
    expect(finalMonthPay(31000, 31, 10)).toBe(10000);
  });
});

describe("ptAmount", () => {
  const ka = { threshold: 25000, monthly: 200, february: 300 };
  it("uses the single threshold without slabs", () => {
    expect(ptAmount(ka, 24999, 5)).toBe(0);
    expect(ptAmount(ka, 25000, 2)).toBe(300);
  });
  it("picks the highest slab at or below the gross", () => {
    const pt = { ...ka, slabs: [{ fromGross: 0, monthly: 0, february: 0 }, { fromGross: 10000, monthly: 150, february: 150 }, { fromGross: 15000, monthly: 200, february: 300 }] };
    expect(ptAmount(pt, 9999, 1)).toBe(0);
    expect(ptAmount(pt, 12000, 1)).toBe(150);
    expect(ptAmount(pt, 40000, 2)).toBe(300);
  });
  it("charges nothing for a state with only a ₹0 slab or no slabs", () => {
    expect(ptAmount({ ...ka, slabs: [{ fromGross: 0, monthly: 0, february: 0 }] }, 90000, 3)).toBe(0);
    expect(ptAmount({ ...ka, slabs: [] }, 90000, 3)).toBe(0);
  });
});
