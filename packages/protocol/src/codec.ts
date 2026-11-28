import { Message } from "./messages";
import type { Message as Msg } from "./messages";

export const MAX_MESSAGE_BYTES = 4096;

export type CodecErrorCode = "too_large" | "not_json" | "invalid";
export interface CodecError { code: CodecErrorCode; message: string }
export type DecodeResult = { ok: true; msg: Msg } | { ok: false; error: CodecError };
export type EncodeResult = { ok: true; text: string } | { ok: false; error: CodecError };

// UTF-8 byte length without TextEncoder/Buffer (keeps the package environment-free).
function byteLength(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

const fail = (code: CodecErrorCode, message: string): { ok: false; error: CodecError } => ({ ok: false, error: { code, message } });

export function encode(msg: Msg): EncodeResult {
  try {
    const parsed = Message.safeParse(msg);
    if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "invalid message");
    const text = JSON.stringify(parsed.data);
    if (byteLength(text) > MAX_MESSAGE_BYTES) return fail("too_large", "message exceeds 4 KB");
    return { ok: true, text };
  } catch {
    return fail("invalid", "cannot encode message");
  }
}

export function decode(text: string): DecodeResult {
  if (typeof text !== "string") return fail("not_json", "input is not text");
  // Cheap bound first: a UTF-8 byte count is never below the UTF-16 length.
  if (text.length > MAX_MESSAGE_BYTES || byteLength(text) > MAX_MESSAGE_BYTES) return fail("too_large", "message exceeds 4 KB");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return fail("not_json", "input is not valid JSON"); }
  const parsed = Message.safeParse(raw);
  if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "invalid message");
  return { ok: true, msg: parsed.data };
}
