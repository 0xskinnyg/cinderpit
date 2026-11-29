import { describe, expect, it } from "vitest";
import { resolveServerUrl } from "../src/serverUrl";

describe("resolveServerUrl", () => {
  it("prefers the env override", () => {
    expect(resolveServerUrl({ envUrl: " wss://game.example/ws ", location: { protocol: "http:", host: "x:1" } }))
      .toEqual({ ok: true, url: "wss://game.example/ws" });
  });
  it("uses wss over https", () => {
    expect(resolveServerUrl({ location: { protocol: "https:", host: "a.b" } })).toEqual({ ok: true, url: "wss://a.b" });
  });
  it("uses ws over http, with port", () => {
    expect(resolveServerUrl({ envUrl: "", location: { protocol: "http:", host: "localhost:5173" } }))
      .toEqual({ ok: true, url: "ws://localhost:5173" });
  });
  it("rejects a bad env url", () => {
    expect(resolveServerUrl({ envUrl: "http://nope", location: { protocol: "http:", host: "a" } })).toEqual({ ok: false, error: "bad_env_url" });
  });
  it("rejects file: pages and empty hosts", () => {
    expect(resolveServerUrl({ location: { protocol: "file:", host: "" } })).toEqual({ ok: false, error: "bad_location" });
    expect(resolveServerUrl({ location: { protocol: "http:", host: "" } })).toEqual({ ok: false, error: "bad_location" });
    expect(resolveServerUrl({ location: { protocol: "http:", host: "a/b" } })).toEqual({ ok: false, error: "bad_location" });
  });
});
