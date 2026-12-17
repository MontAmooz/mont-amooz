// PL-07 (ADR-0018) — approved-version semantics in one place.
//
// Only versions with approvedAt set are "live" to the public. The author (and
// admins) additionally see unapproved drafts, labelled «پیش‌نویس» in the UI.
// Any query that feeds a public surface must use `approvedVersionWhere` /
// `latestApprovedVersionArgs` instead of the newest version.
import type { Prisma } from "@prisma/client";

/** Prisma filter for versions that are live to the public. */
export const approvedVersionWhere: Prisma.PamphletVersionWhereInput = { approvedAt: { not: null } };

/** Args (include/select) for the latest approved version of a pamphlet. */
export const latestApprovedVersionArgs = {
  where: approvedVersionWhere,
  orderBy: { versionNumber: "desc" },
  take: 1,
} as const;

/** Args for the newest version of any state (numbering, draft surfaces). */
export const latestVersionArgs = { orderBy: { versionNumber: "desc" }, take: 1 } as const;

/**
 * Approval fields for a version created by its content owner (PD-0001 Q1:
 * the author approves; the identity is recorded). A version created by
 * someone else stays unapproved until the author reviews it.
 */
export function approvalFor(approvedById: string): { approvedAt: Date; approvedById: string } {
  return { approvedAt: new Date(), approvedById };
}

/**
 * Content of the latest approved version from a versionNumber-desc list.
 * Falls back to an empty string when nothing is approved.
 */
export function approvedContent(
  versions: Array<{ content: string; approvedAt: Date | null }>
): string {
  return versions.find((version) => version.approvedAt !== null)?.content ?? "";
}
