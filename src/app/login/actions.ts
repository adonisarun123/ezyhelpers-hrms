"use server";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { login, logout } from "@/lib/auth";

async function logSignIn(email: string, ok: boolean) {
  try {
    await db.insert(schema.auditLog).values({
      actor: email.trim().toLowerCase().slice(0, 200) || "unknown",
      action: ok ? "sign_in" : "sign_in_failed",
      entity: "session",
      summary: ok ? "Signed in" : "Failed sign-in attempt",
    });
  } catch (e) {
    console.error("audit log write failed", e);
  }
}

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const ok = await login(email, password);
  await logSignIn(email, !!ok);
  if (!ok) redirect("/login?error=1");
  redirect(ok.mustChangePassword ? "/account?first=1" : "/");
}

export async function logoutAction() {
  await logout();
  redirect("/login");
}
