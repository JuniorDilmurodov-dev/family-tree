"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "@/components/submit-button";

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("login");
  const tc = useTranslations("common");
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    // If they tap the link in the email instead of typing the code,
    // /auth/confirm reads this to know where to go.
    document.cookie = `ft_next=${encodeURIComponent(next)}; path=/; max-age=3600; samesite=lax`;
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(false);
    if (error) {
      setError(error.status === 429 ? t("errorTooMany") : tc("somethingWrong"));
      return;
    }
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setBusy(false);
      setError(error.status === 429 ? t("errorTooMany") : t("errorCode"));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  if (step === "email") {
    return (
      <form onSubmit={sendCode} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="font-medium">{t("emailLabel")}</span>
          <input
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("emailPlaceholder")}
            className="field"
          />
        </label>
        {error && <p role="alert" className="text-clay">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary">
          {busy && <Spinner />}
          {t("sendCode")}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <p className="text-lg">{t("codeSentTo", { email })}</p>
      <label className="flex flex-col gap-2">
        <span className="font-medium">{t("codeLabel")}</span>
        <input
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6,10}"
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          className="field text-center font-mono text-2xl tracking-[0.4em]"
        />
      </label>
      {error && <p role="alert" className="text-clay">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary">
        {busy && <Spinner />}
        {t("verify")}
      </button>
      <p className="text-sm text-muted">{t("checkSpam")}</p>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => sendCode()}>
          {t("resend")}
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
        >
          {t("changeEmail")}
        </button>
      </div>
    </form>
  );
}
