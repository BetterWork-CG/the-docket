#!/usr/bin/env node
// View or edit the joke ticker's blocked-term lists (stored encoded in server/lib/jokeBlockedTerms.mjs).
//   node scripts/joke-terms.mjs topics                    list topics and what each covers
//   node scripts/joke-terms.mjs list <topic>              print one topic's terms (contains offensive words)
//   node scripts/joke-terms.mjs add <topic> <term>...     add terms ("word", "prefix*", "two words")
//   node scripts/joke-terms.mjs remove <topic> <term>...  remove terms
// After editing, run: node --test tests/jokeFeed.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JOKE_BLOCKED_TERM_GROUPS, JOKE_BLOCKED_TERM_TOPICS, encodeTermGroup } from "../server/lib/jokeBlockedTerms.mjs";

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../server/lib/jokeBlockedTerms.mjs");
const [command, topic, ...terms] = process.argv.slice(2);
const fail = (message) => { console.error(message); process.exit(1); };
const needTopic = () => { if (!JOKE_BLOCKED_TERM_GROUPS[topic]) fail(`Unknown topic "${topic}". Topics: ${Object.keys(JOKE_BLOCKED_TERM_GROUPS).join(", ")}`); };

const save = (nextTerms) => {
  const source = fs.readFileSync(file, "utf8");
  const pattern = new RegExp(`^(  ${topic}: )"[A-Za-z0-9+/=]*",$`, "m");
  if (!pattern.test(source)) fail(`Could not find the encoded line for "${topic}".`);
  fs.writeFileSync(file, source.replace(pattern, `$1"${encodeTermGroup(nextTerms)}",`));
};

if (command === "topics") {
  for (const [name, description] of Object.entries(JOKE_BLOCKED_TERM_TOPICS)) {
    console.log(`${name.padEnd(12)} ${String(JOKE_BLOCKED_TERM_GROUPS[name].length).padStart(3)} terms  ${description}`);
  }
} else if (command === "list") {
  needTopic();
  console.log(JOKE_BLOCKED_TERM_GROUPS[topic].join("\n"));
} else if (command === "add" || command === "remove") {
  needTopic();
  const cleaned = terms.map((term) => term.trim().toLowerCase()).filter(Boolean);
  if (!cleaned.length) fail("Give at least one term.");
  const current = JOKE_BLOCKED_TERM_GROUPS[topic];
  const next = command === "add"
    ? [...current, ...cleaned.filter((term) => !current.includes(term))]
    : current.filter((term) => !cleaned.includes(term));
  save(next);
  console.log(`${topic}: ${current.length} → ${next.length} terms`);
} else {
  fail("Usage: node scripts/joke-terms.mjs topics | list <topic> | add <topic> <term>... | remove <topic> <term>...");
}
