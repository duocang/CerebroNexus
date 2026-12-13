// How the nine states of a data set are shown (spec 6.11). R decides which
// state a data set is in; this only says how that looks.
import type { DatasetStatus } from "@cnx/bridge";

export const STATUS_LABEL: Readonly<Record<DatasetStatus, string>> = {
  queued: "Waiting",
  probing: "Reading the file header",
  ingesting: "Reading the content",
  configurable: "Ready to configure",
  ready: "Ready",
  blocked: "Needs attention",
  failed: "Failed",
  changed: "Source file changed",
  relink: "Source file not found",
};

/** Which colour family a state is drawn in; the mark and the label tell the states apart without it. */
export type StatusTone = "wait" | "work" | "ok" | "attention" | "error";

export const STATUS_TONE: Readonly<Record<DatasetStatus, StatusTone>> = {
  queued: "wait",
  probing: "work",
  ingesting: "work",
  configurable: "ok",
  ready: "ok",
  blocked: "attention",
  failed: "error",
  changed: "attention",
  relink: "attention",
};

/** A short mark in front of the label, so that the state does not depend on colour. */
export const STATUS_MARK: Readonly<Record<DatasetStatus, string>> = {
  queued: "\u25CB",
  probing: "\u25D4",
  ingesting: "\u25D1",
  configurable: "\u25D5",
  ready: "\u25CF",
  blocked: "!",
  failed: "\u00D7",
  changed: "\u21BB",
  relink: "?",
};

/** The states in which the user has to do something. */
export const NEEDS_USER: ReadonlySet<DatasetStatus> = new Set<DatasetStatus>(["blocked", "failed", "changed", "relink"]);
