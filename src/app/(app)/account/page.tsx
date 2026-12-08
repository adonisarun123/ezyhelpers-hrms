import { Flash } from "@/components/flash";
import { requireSession } from "@/lib/auth";
import { roleLabels } from "@/lib/permissions";
import { changePassword } from "./actions";

export default async function Account({ searchParams }: PageProps<"/account">) {
  const session = await requireSession();
  const { error, ok } = await searchParams;
  return (
    <div className="max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Account</h1>
        <p className="text-sm text-slate-500">Signed in as {session.email} · {roleLabels(session.roles)}</p>
      </div>
      <Flash error={error} ok={ok} />
      <form action={changePassword} className="card space-y-4 p-5">
        <h2 className="font-semibold">Change password</h2>
        {[["current", "Current password"], ["next", "New password (8+ characters)"], ["confirm", "Repeat new password"]].map(([n, l]) => (
          <div key={n}>
            <label className="label" htmlFor={n}>{l}</label>
            <input className="input" id={n} name={n} type="password" required
              autoComplete={n === "current" ? "current-password" : "new-password"} />
          </div>
        ))}
        <button className="btn" type="submit">Change password</button>
      </form>
    </div>
  );
}
