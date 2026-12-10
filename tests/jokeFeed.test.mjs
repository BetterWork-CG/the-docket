import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createJokeFeed, pickSafeJokeApiLines, JOKEAPI_URL, DAD_JOKE_URL } from "../server/lib/jokeFeed.mjs";
import { registerJokeRoutes } from "../server/routes/jokeRoutes.mjs";

const clean = { nsfw: false, religious: false, political: false, racist: false, sexist: false, explicit: false };
const joke = (text, extra = {}) => ({ type: "single", category: "Programming", joke: text, safe: true, flags: clean, ...extra });
const jsonResponse = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

describe("joke feed", () => {
  it("asks JokeAPI for safe-mode jokes with every blacklist flag", () => {
    const url = new URL(JOKEAPI_URL);
    assert.equal(url.host, "v2.jokeapi.dev");
    assert.ok(url.searchParams.has("safe-mode"));
    assert.deepEqual(url.searchParams.get("blacklistFlags").split(",").sort(),
      ["explicit", "nsfw", "political", "racist", "religious", "sexist"]);
    assert.equal(url.searchParams.get("type"), "single");
  });

  it("drops jokes that are flagged, unsafe, dark, two-part or too long", () => {
    const lines = pickSafeJokeApiLines({ error: false, jokes: [
      joke("Keep me"),
      joke("Flagged", { flags: { ...clean, political: true } }),
      joke("Unsafe", { safe: false }),
      joke("Dark", { category: "Dark" }),
      { type: "twopart", setup: "a", delivery: "b", safe: true, flags: clean },
      joke("x".repeat(500)),
    ] });
    assert.deepEqual(lines, ["Keep me"]);
    assert.deepEqual(pickSafeJokeApiLines({ error: true }), []);
  });

  it("caches JokeAPI results and shares one request between callers", async () => {
    let calls = 0;
    let clock = 0;
    const feed = createJokeFeed({ now: () => clock, fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ error: false, jokes: [joke("One"), joke("Two")] });
    } });
    const [first, second] = await Promise.all([feed.getJokes(), feed.getJokes()]);
    assert.deepEqual(first.jokes, ["One", "Two"]);
    assert.equal(first.source, "jokeapi");
    assert.equal(second, first);
    clock = 29 * 60 * 1000;
    await feed.getJokes();
    assert.equal(calls, 1);
    clock = 31 * 60 * 1000;
    await feed.getJokes();
    assert.equal(calls, 2);
  });

  it("falls back to icanhazdadjoke, then keeps the last good jokes and backs off", async () => {
    const urls = [];
    let clock = 0;
    let mode = "ok";
    const feed = createJokeFeed({ now: () => clock, fetchImpl: async (url) => {
      urls.push(url);
      if (mode === "down") throw new Error("offline");
      if (url === JOKEAPI_URL) return jsonResponse({}, 429);
      return jsonResponse({ id: "1", joke: "Dad joke", status: 200 });
    } });
    const first = await feed.getJokes();
    assert.deepEqual(first.jokes, ["Dad joke"]);
    assert.equal(first.source, "icanhazdadjoke");
    assert.deepEqual(urls, [JOKEAPI_URL, DAD_JOKE_URL]);

    mode = "down";
    clock = 31 * 60 * 1000;
    const stale = await feed.getJokes();
    assert.deepEqual(stale.jokes, ["Dad joke"]);
    const callsAfterFailure = urls.length;
    clock += 60 * 1000;
    await feed.getJokes();
    assert.equal(urls.length, callsAfterFailure, "waits before retrying after a failure");
  });

  it("serves /api/jokes with an empty list when every source fails", async () => {
    const app = express();
    registerJokeRoutes(app, { jokeFeed: createJokeFeed({ fetchImpl: async () => { throw new Error("offline"); } }) });
    const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api/jokes`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { jokes: [], source: "none", fetchedAt: null });
    } finally {
      server.close();
    }
  });
});
