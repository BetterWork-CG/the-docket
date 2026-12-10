import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createJokeFeed, pickSafeJokeApiLines, JOKEAPI_URL, DAD_JOKE_URL } from "../server/lib/jokeFeed.mjs";
import { registerJokeRoutes } from "../server/routes/jokeRoutes.mjs";
import { findBlockedJokeTerm, isKidFriendlyJoke, JOKE_BLOCKED_TERM_GROUPS, JOKE_BLOCKED_TERM_TOPICS } from "../server/lib/jokeBlockedTerms.mjs";
import { readFileSync } from "node:fs";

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

describe("kid-friendly joke filter", () => {
  // Samples are built from the encoded lists so the tests don't spell out offensive words.
  const sampleTerm = (term) => term.replace(/\*$/, "");

  it("covers every topic, and blocks every term of every topic inside a sentence", () => {
    assert.deepEqual(Object.keys(JOKE_BLOCKED_TERM_GROUPS), Object.keys(JOKE_BLOCKED_TERM_TOPICS));
    for (const [topic, terms] of Object.entries(JOKE_BLOCKED_TERM_GROUPS)) {
      assert.ok(terms.length > 0, `${topic} has no terms`);
      for (const term of terms) {
        const sample = sampleTerm(term);
        assert.ok(findBlockedJokeTerm(`Why did the ${sample} cross the road?`), `${topic}: should block a listed term`);
        assert.ok(findBlockedJokeTerm(`${sample.toUpperCase()} walks into a function.`), `${topic}: should ignore case`);
      }
    }
  });

  it("matches whole words only, so ordinary words and code terms still pass", () => {
    for (const text of [
      "Why do programmers prefer dark mode? Because light attracts bugs.",
      "Hello world: this class will assert the passing test.",
      "Knock knock. Race condition. Who's there?",
      "Homogeneous arrays make the transaction stable.",
      "A SQL query walks into a bar, walks up to two tables and asks: can I join you?",
      "I'm reading a book on anti-gravity. It's impossible to put down!",
      "There are 10 types of people: those who understand binary and those who don't.",
      "I sent the bug to the nerds at the help desk after the build crashed.",
    ]) {
      assert.equal(findBlockedJokeTerm(text), null, `should allow: ${text}`);
    }
  });

  it("covers plurals, possessives, prefixes, curly apostrophes and accents", () => {
    const allTerms = Object.values(JOKE_BLOCKED_TERM_GROUPS).flat();
    const word = allTerms.find((term) => /^[a-z]{4,}$/.test(term) && !term.endsWith("s"));
    const prefix = allTerms.find((term) => /^[a-z]{3,}\*$/.test(term));
    assert.ok(findBlockedJokeTerm(`Two ${word}s`));
    assert.ok(findBlockedJokeTerm(`the ${word}\u2019s laptop`));
    assert.ok(findBlockedJokeTerm(`${sampleTerm(prefix)}ness`));
    const accented = word.replace(/e/, "\u00e9");
    if (accented !== word) assert.ok(findBlockedJokeTerm(accented));
  });

  it("has no duplicate or empty terms", () => {
    const terms = Object.values(JOKE_BLOCKED_TERM_GROUPS).flat();
    assert.equal(new Set(terms).size, terms.length);
    assert.ok(terms.every((term) => term.trim() === term && term.replace("*", "").length > 1));
  });

  it("drops blocked jokes from every API source", async () => {
    const feed = createJokeFeed({ fetchImpl: async (url) => url === JOKEAPI_URL
      ? jsonResponse({ error: false, jokes: [joke(`My ${JOKE_BLOCKED_TERM_GROUPS.gender[0]} writes Java.`), joke("Recursion: see recursion.")] })
      : jsonResponse({ joke: "unused" }) });
    assert.deepEqual((await feed.getJokes()).jokes, ["Recursion: see recursion."]);

    const dadOnly = createJokeFeed({ fetchImpl: async (url) => url === JOKEAPI_URL
      ? jsonResponse({}, 500)
      : jsonResponse({ joke: `Why did the ${sampleTerm(JOKE_BLOCKED_TERM_GROUPS.religion.at(-1))} cross the road?` }) });
    assert.deepEqual((await dadOnly.getJokes()).jokes, []);
  });

  it("keeps the ticker's built-in jokes kid-friendly", () => {
    const source = readFileSync(new URL("../src/Pages/hooks/useJokeTicker.js", import.meta.url), "utf8");
    const list = source.match(/const JOKE_TICKER_ITEMS = \[([\s\S]*?)\];/)[1];
    const builtIns = [...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]);
    assert.ok(builtIns.length >= 5);
    for (const text of builtIns) assert.ok(isKidFriendlyJoke(text), `built-in joke blocked: ${text}`);
  });
});
