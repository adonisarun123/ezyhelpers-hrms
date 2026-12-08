import { describe, expect, it } from "vitest";
import { emailKey, phoneKey } from "./keys";
import { findSkills, parseCvText, parseFileName } from "./parse-cv";
import { fillTemplate } from "./template";

describe("keys", () => {
  it("normalises phones from different formats to the same key", () => {
    expect(phoneKey("+91 98450 12345")).toBe("9845012345");
    expect(phoneKey("09845012345")).toBe("9845012345");
    expect(phoneKey("98450-12345")).toBe("9845012345");
    expect(phoneKey("12345")).toBeNull();
  });
  it("lower-cases emails and rejects junk", () => {
    expect(emailKey(" Rahul.S@Gmail.com ")).toBe("rahul.s@gmail.com");
    expect(emailKey("not an email")).toBeNull();
  });
});

describe("parseCvText", () => {
  const cv = `RAHUL SHARMA
Bangalore | rahul.sharma@example.com | +91-98450 12345
linkedin.com/in/rahul-sharma-123
PROFILE SUMMARY
Accounts executive with 4.5 years of experience in Tally, GST and Excel.
Languages: English, Hindi, Kannada`;
  it("finds name, email, phone, experience and skills", () => {
    const p = parseCvText(cv, "resume.pdf");
    expect(p.name).toBe("Rahul Sharma");
    expect(p.email).toBe("rahul.sharma@example.com");
    expect(p.phone).toBe("+91 98450 12345");
    expect(p.experienceYears).toBe(4.5);
    expect(p.skills).toEqual(expect.arrayContaining(["Tally", "GST", "Excel", "English", "Hindi", "Kannada"]));
    expect(p.linkedinUrl).toBe("https://linkedin.com/in/rahul-sharma-123");
  });
  it("uses a Name: label when present", () => {
    expect(parseCvText("Curriculum Vitae\nName: priya devi\nMobile 9876543210").name).toBe("Priya Devi");
  });
  it("falls back to the file name", () => {
    const p = parseCvText("", "Naukri_PriyaNair[3y_6m].pdf");
    expect(p.name).toBe("Priya Nair");
    expect(p.experienceYears).toBe(3.5);
  });
  it("reads 'X years Y months' experience", () => {
    expect(parseCvText("Total 6 years 6 months of experience").experienceYears).toBe(6.5);
  });
});

describe("helpers", () => {
  it("parses common file names", () => {
    expect(parseFileName("Suresh_Kumar_Resume.docx").name).toBe("Suresh Kumar");
    expect(parseFileName("CV_final_2024.pdf").name).toBeNull();
  });
  it("matches skills on whole words only", () => {
    expect(findSkills("I know Javascript and SQLite", ["Java", "JavaScript", "SQL"])).toEqual(["JavaScript"]);
  });
  it("fills templates", () => {
    expect(fillTemplate("Hi {{candidate_name}}, {{ job_title }} {{x}}", { candidate_name: "Asha", job_title: "Cook" })).toBe("Hi Asha, Cook ");
  });
});
