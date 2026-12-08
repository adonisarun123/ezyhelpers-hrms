/**
 * Creates the first HR admin login, and optionally demo employees.
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/seed.ts [--demo]
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

const split = (g: number) => {
  const basic = Math.round(g * 0.5);
  const hra = Math.round(basic * 0.4);
  return { basic, hra, special: g - basic - hra };
};

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 8) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters).");
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  await db
    .insert(schema.users)
    .values({ email, passwordHash: await bcrypt.hash(password, 12), role: "hr_admin", roles: ["admin"] })
    .onConflictDoNothing();
  console.log(`Admin login ready: ${email}`);

  if (process.argv.includes("--demo")) {
    const demo: schema.NewEmployee[] = [
      { empCode: "DEMO01", name: "Demo Office Manager", category: "office_staff", payrollStatus: "on_payroll", designation: "Operations Manager", dateOfJoining: "2024-04-01", ...split(60000) },
      { empCode: "DEMO02", name: "Demo Accounts Executive", category: "office_staff", payrollStatus: "on_payroll", designation: "Accounts Executive", dateOfJoining: "2025-01-15", ...split(28000) },
      { empCode: "DEMO03", name: "Demo Senior Engineer", category: "office_staff", payrollStatus: "on_payroll", designation: "Senior Engineer", dateOfJoining: "2023-07-01", ...split(150000) },
      { empCode: "DEMO04", name: "Demo Field Helper (payroll)", category: "field_helper", payrollStatus: "on_payroll", designation: "Field Helper", dateOfJoining: "2025-06-01", basic: 10000, hra: 4000, special: 4000 },
      { empCode: "DEMO05", name: "Demo Field Helper (not on payroll)", category: "field_helper", payrollStatus: "off_payroll", designation: "Field Helper", dateOfJoining: "2025-09-01" },
    ];
    await db.insert(schema.employees).values(demo).onConflictDoNothing();
    console.log(`Demo employees added (${demo.length}).`);
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
