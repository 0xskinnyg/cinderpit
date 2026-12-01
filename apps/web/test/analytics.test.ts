import { describe, expect, it } from "vitest";
import { ANALYTICS_SRC, analyticsEnabled, injectAnalytics, type AnalyticsDoc, type AnalyticsWin } from "../src/analytics";

function fakeDoc() {
  const appended: Array<{ src: string; defer: boolean }> = [];
  const doc: AnalyticsDoc = {
    head: { appendChild: (el) => { appended.push(el as { src: string; defer: boolean }); } },
    createElement: () => ({ src: "", defer: false }),
    querySelector: () => (appended.length ? appended[0] : null),
  };
  return { doc, appended };
}

describe("injectAnalytics", () => {
  it("injects the script on https", () => {
    const { doc, appended } = fakeDoc();
    const win: AnalyticsWin = {};
    expect(injectAnalytics(doc, win, { protocol: "https:", hostname: "cinderpit.vercel.app" })).toBe(true);
    expect(appended).toHaveLength(1);
    expect(appended[0]!.src).toBe(ANALYTICS_SRC);
    expect(appended[0]!.defer).toBe(true);
  });
  it("sets a window.va queue stub", () => {
    const { doc } = fakeDoc();
    const win: AnalyticsWin = {};
    injectAnalytics(doc, win, { protocol: "https:", hostname: "a.b" });
    expect(typeof win.va).toBe("function");
    (win.va as (...a: unknown[]) => void)("event", { name: "x" });
    expect((win as { vaq?: unknown[] }).vaq).toHaveLength(1);
  });
  it("keeps an existing window.va", () => {
    const { doc } = fakeDoc();
    const va = () => {};
    const win: AnalyticsWin = { va };
    injectAnalytics(doc, win, { protocol: "https:", hostname: "a.b" });
    expect(win.va).toBe(va);
  });
  it("does nothing on file:, localhost, loopback and plain http", () => {
    for (const loc of [
      { protocol: "file:", hostname: "" },
      { protocol: "https:", hostname: "localhost" },
      { protocol: "https:", hostname: "127.0.0.1" },
      { protocol: "http:", hostname: "cinderpit.vercel.app" },
    ]) {
      const { doc, appended } = fakeDoc();
      const win: AnalyticsWin = {};
      expect(injectAnalytics(doc, win, loc)).toBe(false);
      expect(appended).toHaveLength(0);
      expect(win.va).toBeUndefined();
    }
  });
  it("never injects twice", () => {
    const { doc, appended } = fakeDoc();
    const loc = { protocol: "https:", hostname: "a.b" };
    expect(injectAnalytics(doc, {}, loc)).toBe(true);
    expect(injectAnalytics(doc, {}, loc)).toBe(false);
    expect(appended).toHaveLength(1);
  });
  it("analyticsEnabled matches", () => {
    expect(analyticsEnabled({ protocol: "https:", hostname: "x.y" })).toBe(true);
    expect(analyticsEnabled({ protocol: "file:", hostname: "" })).toBe(false);
  });
});
