import type { MatchRecord } from "@cinderpit/sim";
import { toJsonLine } from "./matchRecord.js";

/** The slice of `fs` the writer needs; inject a fake in tests. */
export interface ReplayFs {
  mkdir(dir: string): void;
  appendFile(path: string, data: string): void;
}

export const REPLAY_FILE = "matches.jsonl";

/** Appends the record as one line to `<dir>/matches.jsonl`. Returns false (and does nothing) when `dir` is unset. */
export function writeReplay(dir: string | undefined, record: MatchRecord, fs: ReplayFs): boolean {
  if (!dir) return false;
  fs.mkdir(dir);
  fs.appendFile(`${dir.replace(/\/+$/, "")}/${REPLAY_FILE}`, toJsonLine(record));
  return true;
}
