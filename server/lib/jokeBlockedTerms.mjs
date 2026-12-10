// Kid-friendly safety net for the joke ticker, applied to every joke source on top of JokeAPI's
// safe mode and blacklist flags. A joke is dropped if it contains any blocked term, even innocently:
// we would rather lose a harmless joke than show one that targets people.
//
// The term lists are stored encoded so that offensive words and slurs don't appear as readable text
// in the source, diffs or search results. Each group below says what kind of phrases it covers.
// To view or change the lists, use `node scripts/joke-terms.mjs` (see its header for usage).
//
// How terms match (case-insensitive, whole words only, so a short term never matches inside a longer word):
//   "word"      matches the word and its plural/possessive (word, words, wordes, word's)
//   "word*"     matches any word that starts with it
//   "two words" matches the phrase with any spacing or hyphens

export const JOKE_BLOCKED_TERM_TOPICS = {
  gender: "Gender roles, spouses and relationships (sexist and misogynist humor)",
  sexual: "Sexual content, nudity and body parts",
  orientation: "Sexual orientation and gender identity, including slurs",
  ethnicity: "Race, ethnicity, nationality and immigration stereotypes, including slurs",
  religion: "Religion, religious figures and places of worship",
  politics: "Politics, political parties, politicians and extremist movements",
  language: "Swearing, insults, ableist slurs and body shaming",
  people: "Disability, mental health, age, appearance, poverty and name-calling stereotypes",
  gross: "Bathroom humor, illness, disease and real-world tragedies",
  mature: "Violence, death, weapons, drugs, alcohol and smoking",
  themes: "Family hardship and adult themes: abandonment, divorce, marriage and spouse jokes, dying and drinking",
};

const ENCODED_TERM_GROUPS = {
  gender: "d29tYW4Kd29tZW4KZ2lybApnaXJsZnJpZW5kCmxhZHkKbGFkaWVzCmZlbWFsZSoKZmVtaW5pcyoKd2lmZQp3aXZlcwpob3VzZXdpZmUKaG91c2V3aXZlcwpodXNiYW5kCmJveWZyaWVuZApibG9uZGUKYmxvbmQKYmltYm8KbWlzdHJlc3MKbW90aGVyIGluIGxhdwptb3RoZXItaW4tbGF3Cm1vdGhlcnMgaW4gbGF3CnlvIG1hbWEKeW8gbW9tbWEKeW91ciBtb20KeW91ciBtb3RoZXIKbWlzb2d5bioKc2V4aXMqCmdlbmRlcioKbmFnCm5hZ2dpbmcKa2l0Y2hlbg==",
  sexual: "c2V4KgpudWRlKgpuYWtlZApwb3JuKgpob3JueQpib29iKgpicmVhc3QqCmJyYQpiaWtpbmkKY29uZG9tKgp2aWFncmEKdmlyZ2luKgplcm90aWMqCnN0cmlwIGNsdWIKc3RyaXBwZXIKaG9va2VyCnByb3N0aXR1dCoKb3JnYXNtKgpwZW5pcyoKdmFnaW5hKgpnZW5pdGFsKgpraW5reQpmZXRpc2gqCnNlZHVjKgpsaW5nZXJpZQpib290eQpidXR0CmJ1bQpwcmVnbmFuKg==",
  orientation: "Z2F5KgpsZXNiaWFuKgpob21vCmhvbW9zZXh1YWwqCmhvbW9waG9iKgpxdWVlcioKYmlzZXh1YWwqCmxnYnQqCnRyYW5zCnRyYW5zZ2VuZGVyKgp0cmFuc3NleHVhbCoKZHJhZyBxdWVlbgpkeWtlKgpmYWcqCnRyYW5ueQp0cmFubmllcw==",
  ethnicity: "cmFjaXMqCnJhY2lhbCoKZXRobmljKgpibGFjayBwZW9wbGUKd2hpdGUgcGVvcGxlCmJsYWNrIGd1eQp3aGl0ZSBndXkKYXNpYW4qCmFmcmljYW4qCm1leGljYW4qCmNoaW5lc2UKamFwYW5lc2UKaW5kaWFuKgpuYXRpdmUgYW1lcmljYW4qCmFyYWIqCmpldwpqZXdpc2gKaXJpc2gqCnNjb3R0aXNoCnNjb3RzbWFuCnBvbGlzaAppdGFsaWFuKgpmcmVuY2gqCmdlcm1hbioKcnVzc2lhbioKZXNraW1vKgpneXBzeQpneXBzaWVzCmltbWlncmEqCmdoZXR0byoKcmVkbmVjayoKaGlsbGJpbGx5CmhpbGxiaWxsaWVzCnNsYXZlKgpuaWdnKgpuZWdybyoKY29vbgpzcGljCmNoaW5rKgpnb29rKgpraWtlKgp3ZXRiYWNrKgpiZWFuZXIqCnJhZ2hlYWQqCnRvd2VsaGVhZCoKY3JhY2tlcg==",
  religion: "cmVsaWdpbyoKZ29kCmdvZHMKamVzdXMKY2hyaXN0CmNocmlzdGlhbioKY2h1cmNoKgpwcmllc3QqCm51bgpudW5zCnJhYmJpKgpwb3BlKgpiaWJsZSoKbXVzbGltKgppc2xhbSoKYWxsYWgKaGluZHUqCmJ1ZGRoKgphdGhlaXMqCmhlYXZlbgpzYXRhbioKZGV2aWwqCm1vc3F1ZSoKc3luYWdvZ3VlKgphbWVu",
  politics: "cG9saXRpYyoKZGVtb2NyYXQqCnJlcHVibGljYW4qCmxpYmVyYWwqCmNvbnNlcnZhdGl2ZSoKcHJlc2lkZW50Kgpjb25ncmVzcyoKc2VuYXRvcioKZWxlY3Rpb24qCnRydW1wKgpiaWRlbioKb2JhbWEqCmNsaW50b24qCmNvbW11bmlzKgpzb2NpYWxpcyoKbmF6aSoKaGl0bGVyKgp0ZXJyb3Jpcyo=",
  language: "ZGFtbioKaGVsbApjcmFwKgphc3MKYXNzaG9sZSoKYXJzZSoKYml0Y2gqCmJhc3RhcmQqCnNoaXQqCmZ1Y2sqCnBpc3MqCmRpY2sqCmNvY2sqCnd0ZgpyZXRhcmQqCm1vcm9uKgptaWRnZXQqCmNyaXBwbGUqCmZhdApmYXR0eQpmYXR0aWVzCm9iZXNlCnVnbHkKc3R1cGlk",
  people: "ZGlzYWJsZWQKZGlzYWJpbGl0KgpoYW5kaWNhcCoKZGVhZgpibGluZAp3aGVlbGNoYWlyKgphdXRpcyoKY3JhenkKaW5zYW5lCnBzeWNobyoKbHVuYXRpYyoKbWVudGFsKgpzY2hpem8qCmJpcG9sYXIKc3BheioKb2xkIHBlb3BsZQpvbGQgbWFuCm9sZCBtZW4Kb2xkIHdvbWFuCmdyYW5kbWEqCmdyYW5kcGEqCmdyYW5ueQpib29tZXIqCnNlbmlvciBjaXRpemVuKgprYXJlbgpiYWxkKgpzaG9ydCBwZW9wbGUKaG9tZWxlc3MKcG9vciBwZW9wbGUKdHJhaWxlciB0cmFzaAp3ZWxmYXJl",
  gross: "cG9vcCoKZmFydCoKcGVlCnBlZWQKcGVlaW5nCnRvaWxldCoKZGlhcnJoKgp2b21pdCoKcHVrZSoKYm9vZ2VyKgpjYW5jZXIKZGlzZWFzZSoKZGlzZWFzZWQKaWxsbmVzcyoKc2ljayoKZmx1CmluZmx1ZW56YQp2aXJ1cwp2aXJ1c2VzCmluZmVjdCoKY29udGFnaW8qCmVwaWRlbWljKgpwbGFndWUqCmdlcm0KZ2VybXMKdHVtb3IqCmRpYWJldCoKaGVhcnQgYXR0YWNrKgpzdHJva2UKaG9zcGl0YWwqCnN0ZApzdGRzCmxlcHJvc3kKbGVwZXIqCmNvdmlkKgpwYW5kZW1pYyoKZWJvbGEKYWlkcwpoaXYKd2FyCndhcnMKaG9sb2NhdXN0CjkvMTEKOS0xMQ==",
  mature: "a2lsbCoKbXVyZGVyKgpkZWFkCmRlYXRoKgpzdWljaWQqCmd1bioKc2hvb3QqCnN0YWIKc3RhYmJlZApzdGFiYmluZwpib21iKgpjb3Jwc2UqCmZ1bmVyYWwqCmRydW5rKgpiZWVyKgp3aW5lCnZvZGthCndoaXNrZXkKYWxjb2hvbCoKYm9vemUKYmFydGVuZGVyKgpkcnVnKgp3ZWVkCnN0b25lZApjb2NhaW5lCm1hcmlqdWFuYQpjaWdhcmV0dGUqCnNtb2tpbmc=",
  themes: "bmV2ZXIgcmV0dXJuZWQKbmV2ZXIgY2FtZSBiYWNrCm5ldmVyIGNhbWUgaG9tZQpuZXZlciBzZWVuIGFnYWluCndhbGtlZCBvdXQKcmFuIG9mZgpyYW4gYXdheQpsZWZ0IG1lCmxlZnQgdXMKbGVmdCBoaXMgZmFtaWx5CmxlZnQgaGVyIGZhbWlseQphYmFuZG9uKgpvcnBoYW4qCmRpdm9yYyoKZXgtd2lmZQpleC1odXNiYW5kCm15IGV4CmFsaW1vbnkKY3VzdG9keQpzZXBhcmF0ZWQKYnJlYWt1cApicm9rZSB1cApkdW1wZWQKaG9uZXkKc3BvdXNlKgptYXJyaWVkCm1hcnJpYWdlKgptYXJyeQp3ZWRkaW5nKgpicmlkZSoKZ3Jvb20KaW4tbGF3cwpkaWVkCmRpZXMKZHlpbmcKZ3JhdmUKZ3JhdmV5YXJkKgpjZW1ldGVyeQpjZW1ldGVyaWVzCmNvZmZpbioKd2lkb3cqCmRyaW5rKgpkcmFuawpoYW5nb3ZlcioKcHViCnRhdmVybioKY29ja3RhaWwqCmxpcXVvcgp0aXBzeQpydW0KdGVxdWlsYQpjaGFtcGFnbmUKYnJld2VyeQpicmV3ZXJpZXMKc2Fsb29uKgpzb2Jlcio=",
};

export const decodeTermGroup = (encoded) => Buffer.from(encoded, "base64").toString("utf8").split("\n").filter(Boolean);
export const encodeTermGroup = (terms) => Buffer.from(terms.join("\n"), "utf8").toString("base64");

export const JOKE_BLOCKED_TERM_GROUPS = Object.fromEntries(
  Object.entries(ENCODED_TERM_GROUPS).map(([topic, encoded]) => [topic, decodeTermGroup(encoded)]),
);

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const termPattern = (term) => {
  const isPrefix = term.endsWith("*");
  const words = (isPrefix ? term.slice(0, -1) : term).trim().split(/[\s-]+/).map(escapeRegex);
  const body = words.join("[\\s-]+");
  return isPrefix ? `${body}[a-z']*` : `${body}(?:s|es|'s)?`;
};

const ALL_TERMS = Object.values(JOKE_BLOCKED_TERM_GROUPS).flat();
const BLOCKED_PATTERN = new RegExp(`(?<![a-z])(?:${ALL_TERMS.map(termPattern).join("|")})(?![a-z])`, "i");

export const findBlockedJokeTerm = (text) => {
  const normalized = String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[‘’]/g, "'");
  const match = normalized.match(BLOCKED_PATTERN);
  return match ? match[0] : null;
};

export const isKidFriendlyJoke = (text) => findBlockedJokeTerm(text) === null;
