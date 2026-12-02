"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { localStore } = require("../local-store");
const { createEngine, round, curve, result, atX } = require("../patang");

test("all eight requested milestones, commitment and replay", () => {
  for (const [ms, x] of [
    [0, 1],
    [8370, 2],
    [16740, 4],
    [25110, 8],
    [33480, 16],
    [41850, 32],
    [50220, 64],
    [55610, 100],
  ]) {
    assert.equal(curve(ms), x);
    assert.ok(Math.abs(atX(x) - ms) < 0.00001);
  }
  const r = round(10);
  assert.equal(
    r.hash,
    crypto
      .createHash("sha256")
      .update(r.id + "|" + r.seed)
      .digest("hex"),
  );
  assert.equal(result(r.id, r.seed), r.x);
});

for (const cash of [false, true])
  test(
    "two devices, settlement, retry and recovery · " + (cash ? "₹" : "coins"),
    async (t) => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "patang-"));
      t.after(() => fs.rm(dir, { recursive: true, force: true }));
      const file = path.join(dir, "db.json"),
        store = await localStore(file);
      let now = 1000;
      const fixture = (id) => ({ ...round(id), x: 4 });
      const engine = createEngine(store, false, () => now, fixture, cash);
      for (const id of ["a", "b"]) {
        await store.set("players/" + id, {
          name: id,
          accessGrant: true,
          firstCashDeposit: true,
        });
        await store.set(
          (cash ? "cashWallets/" : "matkaSimulation/") + id,
          cash ? { cashPaise: 100000 } : { coins: 1000 },
        );
      }
      const read = (id) => engine.view(id),
        key = () => crypto.randomUUID();
      const bet = (panel, amount, target = null, round = 1) => ({
        key: key(),
        kind: "bet",
        round,
        panel,
        amount,
        target,
      });
      const command = (kind, panel, ticket, round = 1) => ({
        kind,
        panel,
        ticket,
        round,
        key: key(),
      });
      const [a, b] = await Promise.all([read("a"), read("b")]);
      assert.equal(a.hash, b.hash);
      assert.equal(a.start, b.start);
      assert.equal(a.crash, null);
      assert.equal(JSON.stringify(a).includes('"seed"'), false);
      await assert.rejects(engine.action("a", bet(1, 1001)));
      await assert.rejects(engine.action("a", bet(9, 10)));
      await assert.rejects(engine.action("a", bet(1, -10)));
      await store.set("settings/practice", { games: { patang: false } });
      await assert.rejects(engine.action("a", bet(1, 10)));
      await store.set("settings/practice", { games: { patang: true } });
      const first = bet(1, 100, 2);
      await Promise.all([engine.action("a", first), engine.action("a", first)]);
      assert.equal((await read("a")).coins, 900);
      assert.equal((await read("b")).mine[0], null);
      const second = bet(2, 50);
      await engine.action("a", second);
      const cancel = command("cancel", 2, second.key);
      await Promise.all([
        engine.action("a", cancel),
        engine.action("a", cancel),
      ]);
      assert.equal((await read("a")).coins, 900);
      const manual = bet(1, 20);
      await engine.action("b", manual);
      now = a.start + 8370;
      const cmds = await Promise.allSettled(
        [1, 2].map(() => engine.action("b", command("cash", 1, manual.key))),
      );
      assert.equal(cmds.filter((v) => v.status === "fulfilled").length, 1);
      assert.equal((await read("b")).coins, 1020);
      await engine.action("b", bet(2, 10, 4, 2));
      await assert.rejects(engine.action("a", command("cancel", 1, first.key)));
      now = a.start + 16740;
      await assert.rejects(engine.action("a", command("cash", 1, first.key)));
      const resumed = createEngine(
        await localStore(file),
        false,
        () => now,
        fixture,
        cash,
      );
      await resumed.tick();
      await resumed.tick();
      assert.equal((await resumed.view("a")).coins, 1100);
      now += 3000;
      await resumed.tick();
      const next = await resumed.view("b");
      assert.equal(next.id, 2);
      assert.equal(next.hash, b.nextHash);
      assert.equal(next.mine[1].amount, 10);
      assert.equal(next.history[0].x, 4);
      now = next.start + 16740;
      await resumed.tick();
      const lost = await resumed.view("b");
      assert.equal(lost.mine[1].status, "lost");
      assert.equal(lost.coins, 1010);
    },
  );
