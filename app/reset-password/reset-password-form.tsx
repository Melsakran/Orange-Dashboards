"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { hasSupabasePublicEnv } from "@/lib/supabase/env";

const MIN_PASSWORD_LENGTH = 8;

type Phase = "checking" | "ready" | "invalid" | "saved";

export function ResetPasswordForm() {
  const [phase, setPhase] = useState<Phase>(() => (
    hasSupabasePublicEnv() ? "checking" : "invalid"
  ));
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!hasSupabasePublicEnv()) return;

    const supabase = createClient();
    let settled = false;
    const search = new URLSearchParams(window.location.search);
    const tokenHash = search.get("token_hash");
    const type = search.get("type");

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && event !== "SIGNED_OUT")) {
        settled = true;
        setPhase("ready");
      }
    });

    async function prepare() {
      if (tokenHash && type === "recovery") {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: "recovery",
        });
        settled = true;
        setPhase(verifyError ? "invalid" : "ready");
        if (!verifyError) window.history.replaceState(null, "", "/reset-password");
        return;
      }

      const hashType = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type");
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        settled = true;
        setPhase("ready");
        return;
      }
      if (hashType !== "recovery") {
        settled = true;
        setPhase((current) => (current === "ready" ? current : "invalid"));
      }
    }

    prepare()
      .catch(() => {
        settled = true;
        setPhase("invalid");
      })
      .finally(() => {
        window.setTimeout(() => {
          if (!settled) setPhase("invalid");
        }, 1500);
      });

    return () => subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setPhase("saved");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update the password.");
    } finally {
      setIsLoading(false);
    }
  }

  if (phase === "checking") {
    return <p className="login-intro">Checking your reset link…</p>;
  }

  if (phase === "invalid") {
    return (
      <p className="form-error" role="alert">
        This reset link is invalid or has expired. Ask an administrator to send a new one from Supabase.
      </p>
    );
  }

  if (phase === "saved") {
    return (
      <div className="login-form">
        <p role="status">Your password has been updated. You are signed in.</p>
        <Link className="primary-button" href="/hot-topics">Continue to the dashboard</Link>
      </div>
    );
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} aria-busy={isLoading}>
      <div className="form-field">
        <label htmlFor="password">New password</label>
        <input
          autoComplete="new-password"
          id="password"
          name="password"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          disabled={isLoading}
        />
      </div>
      <div className="form-field">
        <label htmlFor="confirm">Confirm password</label>
        <input
          autoComplete="new-password"
          id="confirm"
          name="confirm"
          type="password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          disabled={isLoading}
        />
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="primary-button" type="submit" disabled={isLoading}>
        {isLoading ? "Saving..." : "Update password"}
      </button>
    </form>
  );
}
