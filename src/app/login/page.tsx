import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { getSession } from "@/lib/auth";
import { loginAction } from "./actions";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-brand-800 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-xl font-bold text-brand-700">E</span>
          <span className="text-lg font-semibold">EzyHelpers</span>
        </div>
        <div>
          <h2 className="text-3xl leading-tight font-semibold">People, attendance and payroll<br />in one place.</h2>
          <p className="mt-4 max-w-md text-brand-100">
            Manage office staff and field helpers, track attendance and leave, and run payroll with payslips your team can download.
          </p>
        </div>
        <p className="text-sm text-brand-200">EzyHelpers HRMS</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-brand-600/40 blur-3xl" />
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-700 text-xl font-bold text-white">E</span>
            <span className="text-lg font-semibold text-brand-800">EzyHelpers HRMS</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-1 mb-6 text-sm text-slate-500">Sign in with the email HR gave you.</p>
          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              That email and password don&apos;t match. Try again or ask HR to reset it.
            </p>
          )}
          <form action={loginAction} className="space-y-4">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input className="input" id="email" name="email" type="email" required autoComplete="username" autoFocus />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
            </div>
            <SubmitButton className="btn w-full py-2.5" pendingText="Signing in…">Sign in</SubmitButton>
          </form>
        </div>
      </div>
    </main>
  );
}
