import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")) as Record<string, any>;

describe("desktop packaging config", () => {
  const pkg = read("package.json");
  const builder = read("electron-builder.json");

  it("main points at the built main process, not source", () => {
    expect(pkg["main"]).toBe("dist/main.cjs");
    expect(builder["files"]).toContain("dist/**");
  });

  it("includes the web bundle", () => {
    expect(builder["extraResources"]).toContainEqual({ from: "../web/dist", to: "web/dist" });
  });

  it("unpacks steamworks.js native binaries from the asar", () => {
    expect(builder["asarUnpack"]).toContain("node_modules/steamworks.js/**");
    expect(builder["files"]).toContain("node_modules/steamworks.js/**");
  });

  it("declares steamworks.js as a runtime dependency and electron as a dev one", () => {
    expect(pkg["dependencies"]["steamworks.js"]).toBeTruthy();
    expect(pkg["devDependencies"]["electron"]).toBeTruthy();
    expect(pkg["devDependencies"]["electron-builder"]).toBeTruthy();
  });

  it("targets mac, win and linux", () => {
    expect(Object.keys(builder).filter((k) => ["mac", "win", "linux"].includes(k)).sort()).toEqual(["linux", "mac", "win"]);
  });
});

describe("desktop packaging pins", () => {
  const pkg = read("package.json");
  it("pins electron, electron-builder and steamworks.js exactly", () => {
    for (const v of [pkg["dependencies"]["steamworks.js"], pkg["devDependencies"]["electron"], pkg["devDependencies"]["electron-builder"]]) {
      expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it("keeps packaging out of the root build", () => {
    expect(pkg["scripts"]["package"]).toContain("electron-builder");
    expect(pkg["scripts"]["build"]).not.toContain("electron-builder");
  });
});
