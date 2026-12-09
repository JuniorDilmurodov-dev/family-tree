"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { resetInvite } from "@/app/actions";

export function InviteCard({
  token,
  familyId,
  familyName,
  canReset,
}: {
  token: string;
  familyId: string;
  familyName: string;
  canReset: boolean;
}) {
  const t = useTranslations("family");
  const [currentToken, setCurrentToken] = useState(token);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only values
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
  }, []);

  const link = `${origin}/join/${currentToken}`;
  const text = t("shareText", { name: familyName });

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function share() {
    try {
      await navigator.share({ title: familyName, text, url: link });
    } catch {
      // The user closed the share sheet.
    }
  }

  const telegram = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;

  return (
    <section className="card flex flex-col gap-4 bg-leaf-soft ring-leaf/20">
      <div>
        <h2 className="text-xl font-bold">{t("inviteTitle")}</h2>
        <p className="mt-1 text-muted">{t("inviteText")}</p>
      </div>
      <p className="break-all rounded-2xl bg-white px-4 py-3 font-mono text-sm select-all">{origin ? link : "…"}</p>
      {canShare && (
        <button type="button" onClick={share} className="btn-primary">
          {t("share")}
        </button>
      )}
      <div className="grid grid-cols-2 gap-3">
        <a href={telegram} target="_blank" rel="noreferrer" className="btn-secondary text-base">
          {t("telegram")}
        </a>
        <button type="button" onClick={copy} className="btn-secondary text-base">
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      {canReset && (
        <button
          type="button"
          disabled={pending}
          title={t("resetHint")}
          onClick={() =>
            startTransition(async () => {
              const next = await resetInvite(familyId);
              if (next) setCurrentToken(next);
            })
          }
          className="self-center text-sm text-muted underline"
        >
          {t("resetLink")} · {t("resetHint")}
        </button>
      )}
    </section>
  );
}
