// PL-16 (PD-0001 §4.6/§8.4) — extension point for future study tools.
//
// The MVP ships NO user-facing tool: only this typed contract, a registry and a
// no-op example. The reader has one mount point; registering a tool later must
// not require touching the reader itself.
import type { ReactNode } from "react";
import type { ReadingPosition } from "./reading-position";

export interface ReaderToolContext {
  pamphletId: string;
  versionId: string;
  versionNumber: number;
  content: string;
  /** Last known reading position (null before the first save/restore). */
  position: ReadingPosition | null;
}

export interface ReaderTool {
  id: string;
  title: string;
  /** Rendered inside the reader when the tool is registered. */
  mount(context: ReaderToolContext): ReactNode;
}

const registry = new Map<string, ReaderTool>();

/** Register a tool. Duplicate ids are a programming error, not a merge. */
export function registerReaderTool(tool: ReaderTool): void {
  if (registry.has(tool.id)) throw new Error(`reader tool already registered: ${tool.id}`);
  registry.set(tool.id, tool);
}

export function getReaderTools(): ReaderTool[] {
  return [...registry.values()];
}

/** Example contract user: renders nothing and exists for the tests. */
export const noopReaderTool: ReaderTool = {
  id: "noop",
  title: "ابزار نمونه",
  mount: () => null,
};
