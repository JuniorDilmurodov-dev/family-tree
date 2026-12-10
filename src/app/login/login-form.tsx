"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "@/components/submit-button";

// Google refuses to sign in inside app webviews (Instagram, Facebook, Android
// in-app browsers): there we show only the email code.
function googleWorksHere() {
  return !/FBAN|FBAV|Instagram|Line\/|; wv\)/i.test(navigator.userAgent);
}

const noSubscribe = () => () => {};

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-6 shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function GoogleButton({ next }: { next: string }) {
  const t = useTranslations("login");
  const tc = useTranslations("common");
  // false on the server, the real answer once in the browser
  const show = useSyncExternalStore(noSubscribe, googleWorksHere, () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!show) return null;

  async function signIn() {
    setBusy(true);
    setError(false);
    // Google sends them back to /auth/confirm with a one-time code.
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setBusy(false);
      setError(true);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={signIn}
        disabled={busy}
        className="btn-secondary"
      >
        {busy ? <Spinner /> : <GoogleLogo />}
        {t("google")}
      </button>
      {error && (
        <p role="alert" className="text-clay">
          {tc("somethingWrong")}
        </p>
      )}
      <div className="flex items-center gap-3 text-muted">
        <span className="h-px flex-1 bg-sand" />
        {t("or")}
        <span className="h-px flex-1 bg-sand" />
      </div>
    </div>
  );
}

export function LoginForm({
  next,
  failed = false,
}: {
  next: string;
  failed?: boolean;
}) {
  const t = useTranslations("login");
  const tc = useTranslations("common");
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    failed ? t("errorLink") : null,
  );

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
      <div className="flex flex-col gap-4">
        <GoogleButton next={next} />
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
          {error && (
            <p role="alert" className="text-clay">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-primary">
            {busy && <Spinner />}
            {t("sendCode")}
          </button>
        </form>
      </div>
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
      {error && (
        <p role="alert" className="text-clay">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary">
        {busy && <Spinner />}
        {t("verify")}
      </button>
      <p className="text-sm text-muted">{t("checkSpam")}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-ghost"
          disabled={busy}
          onClick={() => sendCode()}
        >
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
