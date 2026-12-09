"use client";

import { useState, useTransition } from "react";
import { Spinner } from "./submit-button";

/** Delete takes two taps, so nothing is lost by accident. */
export function ConfirmDelete({
  action,
  label,
  question,
  yes,
  no,
}: {
  action: () => Promise<unknown>;
  label: string;
  question: string;
  yes: string;
  no: string;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="btn-ghost text-clay">
        {label}
      </button>
    );
  }
  return (
    <div className="card flex flex-col gap-3 ring-clay/40">
      <p className="text-lg">{question}</p>
      <button type="button" disabled={pending} onClick={() => start(async () => void (await action()))} className="btn bg-clay text-white">
        {pending && <Spinner />} {yes}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="btn-secondary">
        {no}
      </button>
    </div>
  );
}
