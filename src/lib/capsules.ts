// Time capsules: shared types and wording helpers.

import { daysBetween } from "./events";

export type CapsuleMeta = {
  id: string;
  opens_on: string;
  for_everyone: boolean;
  created_by: string | null;
  author_name: string | null;
  recipient_ids: string[];
  created_at: string;
  is_open: boolean;
  can_open: boolean;
};

type T = (key: "openIn.days" | "openIn.months" | "openIn.years", values: { count: number }) => string;

/** "in 12 days", "in 5 months", "in 13 years" */
export function capsuleWhen(today: string, opensOn: string, t: T) {
  const days = daysBetween(today, opensOn);
  if (days < 60) return t("openIn.days", { count: days });
  if (days < 730) return t("openIn.months", { count: Math.round(days / 30.4) });
  return t("openIn.years", { count: Math.round(days / 365.25) });
}
