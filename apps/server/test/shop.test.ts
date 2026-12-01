import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@cinderpit/protocol";
import { Hub } from "../src/hub.js";
import type { HubConnection, HubSocket } from "../src/hub.js";
import { Room, TICK_MS } from "../src/room.js";

function shopRoom(): Room {
  const r = new Room({ seed: 1, seats: 2 });
  r.join(1, "a");
  r.setBots(1, 3); r.start(1);
  r.advance(0);
  r.drain();
  return r;
}
const toShop = (r: Room): void => {
  const g = r.game!;
  g.phase = "shop"; g.phaseT = 0; g.round = 1;
};
const of = (m: ServerMessage[] | undefined, t: string): ServerMessage[] => (m ?? []).filter((x) => x.type === t);

describe("Room shop", () => {
  it("buys an item in the shop phase, updates gold and items, and replies with shop", () => {
    const r = shopRoom(); toShop(r);
    const gold = r.game!.warlocks[0]!.gold;
    expect(r.buy(1, "boots")).toBe(true);
    const w = r.game!.warlocks[0]!;
    expect(w.items).toEqual(["boots"]);
    expect(w.gold).toBe(gold - 10);
    const shop = of(r.drain().get(1), "shop")[0] as Extract<ServerMessage, { type: "shop" }>;
    expect(shop).toMatchObject({ gold: gold - 10, items: ["boots"] });
    expect(shop.secondsLeft).toBeGreaterThan(0);
  });

  it("rejects buy during countdown and fight", () => {
    const r = shopRoom();
    for (const phase of ["countdown", "fight"] as const) {
      r.game!.phase = phase;
      expect(r.buy(1, "boots")).toBe(false);
      expect(r.drain().get(1)![0]).toMatchObject({ type: "error", code: "not_shop" });
    }
    expect(r.game!.warlocks[0]!.items).toEqual([]);
  });

  it("rejects buy before the match starts and from unknown players", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    expect(r.buy(1, "boots")).toBe(false);
    expect(r.drain().get(1)!.some((m) => m.type === "error")).toBe(true);
    expect(r.buy(9, "boots")).toBe(false);
    expect(r.drain().get(9)).toBeUndefined();
  });

  it("sells the scourge ultimate, and rejects other ultimates as unknown items", () => {
    const r = shopRoom(); toShop(r);
    r.game!.warlocks[0]!.gold = 30;
    expect(r.buy(1, "scourge")).toBe(true);
    expect(r.game!.warlocks[0]!.items).toEqual(["scourge"]);
    expect(r.game!.warlocks[0]!.gold).toBe(5);
    r.drain();
    expect(r.buy(1, "scourge")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ code: "already_owned" });
    expect(r.buy(1, "meteorstorm")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ code: "unknown_item" });
  });

  it("rejects an unaffordable purchase", () => {
    const r = shopRoom(); toShop(r);
    r.game!.warlocks[0]!.gold = 5;
    expect(r.buy(1, "armour")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ type: "error", code: "not_enough_gold" });
    expect(r.game!.warlocks[0]!.gold).toBe(5);
  });

  it("rejects an unknown item and a repeat purchase", () => {
    const r = shopRoom(); toShop(r);
    expect(r.buy(1, "sword")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ code: "unknown_item" });
    expect(r.buy(1, "boots")).toBe(true);
    r.drain();
    const gold = r.game!.warlocks[0]!.gold;
    expect(r.buy(1, "boots")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ code: "already_owned" });
    expect(r.game!.warlocks[0]!.gold).toBe(gold);
  });

  it("sends shop on entering the phase and about once per second after", () => {
    const r = shopRoom(); toShop(r);
    let t = 0;
    const secs: number[] = [];
    for (let i = 0; i < 90; i++) {
      t += TICK_MS;
      for (const m of of(r.advance(t).get(1), "shop")) secs.push((m as Extract<ServerMessage, { type: "shop" }>).secondsLeft);
    }
    expect(secs.length).toBeGreaterThanOrEqual(3);
    expect(secs.length).toBeLessThanOrEqual(4);
    expect(secs[0]).toBeGreaterThan(secs[secs.length - 1]!);
  });

  it("does not send shop outside the shop phase", () => {
    const r = shopRoom();
    let t = 0;
    for (let i = 0; i < 30; i++) { t += TICK_MS; expect(of(r.advance(t).get(1), "shop")).toHaveLength(0); }
  });

  it("bots buy at the start of the shop without error", () => {
    const r = shopRoom();
    const g = r.game!;
    g.phase = "over"; g.phaseT = 100; g.round = 1;
    for (const w of g.warlocks) w.gold = 50;
    r.advance(TICK_MS);
    r.advance(2 * TICK_MS);
    expect(g.phase).toBe("shop");
    const bot = g.warlocks.find((w) => w.bot)!;
    expect(bot.items.length).toBeGreaterThan(0);
  });
});

class Sock implements HubSocket {
  sent: ServerMessage[] = [];
  conn!: HubConnection;
  send(text: string): void { this.sent.push(JSON.parse(text) as ServerMessage); }
  close(): void {}
}

describe("Hub buy", () => {
  it("routes buy to the room and rejects it outside a room", () => {
    const hub = new Hub({ maxRooms: 2, rand: () => 0.5 });
    const s = new Sock();
    s.conn = hub.connect(s);
    s.conn.message(JSON.stringify({ type: "hello", name: "ann" }));
    s.conn.message(JSON.stringify({ type: "buy", item: "boots" }));
    expect(s.sent[s.sent.length - 1]).toMatchObject({ type: "error", code: "not_in_room" });
    s.conn.message(JSON.stringify({ type: "create" }));
    s.conn.message(JSON.stringify({ type: "setBots", count: 3 }));
    s.conn.message(JSON.stringify({ type: "ready" }));
    hub.advance(0);
    const room = [...(hub as unknown as { rooms: Map<string, Room> }).rooms.values()][0]!;
    room.game!.phase = "shop";
    s.sent.length = 0;
    s.conn.message(JSON.stringify({ type: "buy", item: "boots" }));
    hub.advance(TICK_MS);
    expect(room.game!.warlocks[0]!.items).toEqual(["boots"]);
    expect(s.sent.some((m) => m.type === "shop")).toBe(true);
  });
});

describe("Room chooseMode", () => {
  it("sets the mode in the shop and during the countdown", () => {
    const r = shopRoom(); toShop(r);
    expect(r.chooseMode(1, "lightning", "b")).toBe(true);
    expect(r.game!.warlocks[0]!.modes.lightning).toBe("b");
    r.game!.phase = "countdown";
    expect(r.chooseMode(1, "lightning", "a")).toBe(true);
    expect(r.game!.warlocks[0]!.modes.lightning).toBe("a");
  });

  it("rejects a spell with no second mode, and an unknown spell or mode", () => {
    const r = shopRoom(); toShop(r);
    expect(r.chooseMode(1, "blink", "b")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ type: "error", code: "bad_mode" });
    expect(r.chooseMode(1, "nuke" as never, "b")).toBe(false);
    expect(r.chooseMode(1, "lightning", "z" as never)).toBe(false);
    expect(r.game!.warlocks[0]!.modes.blink).toBe("a");
  });

  it("rejects a choice during the fight", () => {
    const r = shopRoom();
    r.game!.phase = "fight";
    expect(r.chooseMode(1, "lightning", "b")).toBe(false);
    expect(r.drain().get(1)![0]).toMatchObject({ type: "error", code: "bad_mode" });
    expect(r.game!.warlocks[0]!.modes.lightning).toBe("a");
  });

  it("rejects before the match starts, and ignores unknown players", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    expect(r.chooseMode(1, "lightning", "b")).toBe(false);
    expect(r.drain().get(1)!.at(-1)).toMatchObject({ type: "error", code: "not_shop" });
    expect(r.chooseMode(9, "lightning", "b")).toBe(false);
    expect(r.drain().get(9)).toBeUndefined();
  });
});
