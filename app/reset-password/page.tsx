import type { Metadata } from "next";
import { BrandMark } from "@/components/ui/brand-mark";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="reset-title">
        <BrandMark />
        <p className="eyebrow">Dashboard administration</p>
        <h1 id="reset-title">Set a new password</h1>
        <p className="login-intro">
          Choose a new password for your administrator account.
        </p>
        <ResetPasswordForm />
      </section>
    </main>
  );
}
