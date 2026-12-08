import { describe, expect, it } from "vitest";
import { parseApplicants, parseCsvText, parseMoney, parseYears } from "./applicant-import";

describe("applicant import", () => {
  it("matches loose headings and normalises values", () => {
    const t = parseCsvText(`Candidate Name,Mobile Number,Email ID,City,Total Experience,Key Skills,Expected CTC,Notice Period\r\n"Asha K",09845012345,ASHA@x.com,Mysuru,2 years 6 months,"Cooking, Kannada",3 LPA,1 month\r\nNo Contact,,,,,,,\r\n`);
    const { rows, matched } = parseApplicants(t);
    expect(matched).toEqual(expect.arrayContaining(["name", "phone", "email", "location", "experience", "skills"]));
    expect(rows[0]).toMatchObject({
      name: "Asha K", phone: "+91 98450 12345", email: "asha@x.com", location: "Mysuru", experienceYears: 2.5,
      skills: ["Cooking", "Kannada"], expectedCtc: 25000, noticeDays: 30,
    });
    expect(rows[1].error).toBe("No email or mobile number");
  });
  it("first + last name columns", () => {
    const { rows } = parseApplicants([["First Name", "Last Name", "Phone"], ["Ravi", "Kumar", "9876543210"]]);
    expect(rows[0].name).toBe("Ravi Kumar");
  });
  it("years and money", () => {
    expect(parseYears("4 Yrs")).toBe(4);
    expect(parseYears("6 months")).toBe(0.5);
    expect(parseYears("")).toBeNull();
    expect(parseMoney("18,000")).toBe(18000);
    expect(parseMoney("")).toBeNull();
  });
});
