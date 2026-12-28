# EzyHelpers HRMS

EzyHelpers' own HR and payroll system: employees, India payroll and payslips.
Built from scratch with Next.js and Postgres, designed to run on Vercel with a
managed Postgres database (Neon). No third-party HRMS code is included.

> **HR enters the statutory rates.** PF, ESI, Professional Tax and income-tax
> slabs are entered on the **Settings** page and stored in the database;
> payroll will not run until they are filled in. The suggestions shown there
> (from [`src/lib/payroll/rules.ts`](src/lib/payroll/rules.ts)) are drafts: a
> chartered accountant must confirm the values before real salaries are paid,
> and HR updates them whenever the government changes a rate.

## What it does

- **Employees** with a staff category (office staff or field helper) and a
  payroll status. Staff marked *not on payroll* never get a salary slip; the
  database itself rejects one (trigger in `drizzle/0001_off_payroll_guard.sql`).
- **Salary structure**: Basic, HRA and Special Allowance per month, with a
  helper that splits a monthly gross 50% Basic / 40% of Basic as HRA.
- **Monthly payroll runs**: loss-of-pay days, recalculation, then finalize.
  Finalized payslips are locked by the database.
- **Statutory deductions** (drafts, see above):
  - PF 12% employee, 12% employer split into EPS 8.33% and EPF, on wages capped at ₹15,000
  - ESI 0.75% employee and 3.25% employer when monthly gross is ₹21,000 or less
  - Karnataka Professional Tax ₹200 a month (₹300 in February) at ₹25,000 gross or more
  - TDS on the new tax regime, projected over the financial year with opening balances
- **Payslip PDFs** and **employee self-service** (staff see their own finalized payslips).
- **Roles**: HR admin and employee.
- **Settings**: statutory rates with a "checked by CA" record, income-tax slabs per
  financial year, holidays, weekly off days and leave types.
- **Attendance**: daily register (present, absent, half day); unmarked working days
  count as present. Monthly summary of loss-of-pay days.
- **Leave**: leave types with yearly allowances, employee applications, HR approval,
  HR recording leave for staff without a login, balances.
- **Payroll uses attendance**: a run loads loss-of-pay days from attendance and leave
  (absent, half days, unpaid leave, days before joining or after exit).
- **Emails**: staff hear when their leave or permission is recorded, approved, rejected or
  cancelled; managers and HR hear when someone asks. Every email is logged under Settings,
  Emails and reports, where failed ones can be sent again.
- **Attendance reports**: daily (working days), weekly and monthly emails to a list HR edits,
  with who was away and what is coming up (leave, holidays, birthdays, joiners).
- **Statutory files**: EPF ECR text file and ESIC monthly contribution spreadsheet per
  payroll run. Check the layouts against the current portal templates before the
  first upload.

## Roadmap

| Phase | Scope |
| --- | --- |
| 1 | Employees, payroll, payslips, self-service login *(done)* |
| 2 | Settings for rates, attendance and leave feeding payroll, EPF ECR and ESIC files *(done)* |
| 3 | Bank transfer file, reports, staff self check-in |
| 4 | Form 16 / 24Q support, investment declarations, audit log |

## Running locally

```bash
cp .env.example .env          # set DATABASE_URL and AUTH_SECRET
npm install
npm run db:migrate
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-password' npm run db:seed -- --demo
npm run dev
```

`--demo` adds five sample employees; leave it out for a real setup.

## Tests

```bash
npm test        # payroll engine unit tests
npm run typecheck
```

## Deploying on Vercel

1. Create a Postgres database (Neon) and copy its pooled connection string.
2. Import this repository in Vercel and set `DATABASE_URL`, `AUTH_SECRET`,
   `COMPANY_NAME` and `COMPANY_ADDRESS`.
3. The `vercel-build` script runs database migrations before `next build`.
4. Create the first HR admin with `npm run db:seed` pointed at the production database.
5. For emails and reports, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and
   `CRON_SECRET` for Production only, then redeploy. `vercel.json` runs the email job
   hourly. Previews share the production database and never send.
6. Add the domain `hrms.ezyhelpers.com` in the Vercel project settings.
