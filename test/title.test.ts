import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTitleRequest,
  messageText,
  normalizeSessionTitle,
  pickCheapestAvailableModel,
} from "../extensions/title.ts";

test("normalizeSessionTitle strips quotes, prefix, and trailing punctuation", () => {
  assert.equal(normalizeSessionTitle('  "Organiser la revue finale !"\nignore'), "Organiser la revue finale");
  assert.equal(normalizeSessionTitle("Titre: optimiser la session de débogage."), "optimiser la session de débogage");
  assert.equal(normalizeSessionTitle("   "), undefined);
});

test("normalizeSessionTitle handles English model output", () => {
  assert.equal(normalizeSessionTitle('title: Set up environment variables\nExtra text'), "Set up environment variables");
  assert.equal(normalizeSessionTitle('  Review the CI pipeline  '), "Review the CI pipeline");
  assert.equal(normalizeSessionTitle('"Debug authentication flow"'), "Debug authentication flow");
});

test("pickCheapestAvailableModel sorts by output cost then input cost", () => {
  const models = [
    { id: "a", reasoning: true, cost: { input: 10, output: 4 } },
    { id: "b", reasoning: false, cost: { input: 12, output: 2 } },
    { id: "c", reasoning: false, cost: { input: 1, output: 2 } },
  ];

  assert.equal(pickCheapestAvailableModel(models)?.id, "c");
});

test("normalizeSessionTitle leaves titles of 80 characters or less alone", () => {
  assert.equal(
    normalizeSessionTitle("Explication de la couverture des tests unitaires"),
    "Explication de la couverture des tests unitaires",
  );
  assert.equal(
    normalizeSessionTitle("Le drain prive de handles au runtime et au shutdown"),
    "Le drain prive de handles au runtime et au shutdown",
  );
  assert.equal(normalizeSessionTitle("a".repeat(60)), "a".repeat(60));
  assert.equal(
    normalizeSessionTitle("OAuth2 Integration for Auth Module"),
    "OAuth2 Integration for Auth Module",
  );
});

test("normalizeSessionTitle trims only pathological titles", () => {
  const bounded = normalizeSessionTitle(`${"word ".repeat(20)}end`);

  assert.ok(bounded);
  assert.ok(bounded.length <= 80, `expected <= 80 characters, got ${bounded.length}`);
  assert.ok(!bounded.endsWith(" "));
  assert.ok(bounded.startsWith("word word word"));
});

test("messageText keeps text blocks only", () => {
  assert.equal(messageText("  hello  "), "hello");
  assert.equal(messageText([
    { type: "thinking", text: "hidden" },
    { type: "text", text: "Visible" },
    { type: "toolCall", name: "read" },
  ]), "Visible");
  assert.equal(messageText([{ type: "image", data: "..." }]), "");
  assert.equal(messageText(undefined), "");
});

test("buildTitleRequest titles the first message on its own", () => {
  assert.equal(
    buildTitleRequest({ prompt: "Refactor the auth module" }),
    "Title this message:\n\n---\nRefactor the auth module\n---",
  );
});

test("buildTitleRequest includes the previous exchange for later messages", () => {
  const request = buildTitleRequest({
    previousPrompt: "Which tests fail?",
    lastAnswer: "Two tests fail in the auth module.",
    prompt: "Fix them and rerun the suite",
  });

  assert.match(request, /already underway/);
  assert.match(request, /Which tests fail\?/);
  assert.match(request, /Two tests fail in the auth module/);
  assert.match(request, /Fix them and rerun the suite/);
});

test("buildTitleRequest clips long texts", () => {
  const request = buildTitleRequest({
    previousPrompt: "p".repeat(2000),
    lastAnswer: "a".repeat(5000),
    prompt: "n".repeat(2000),
  });

  assert.ok(request.includes(`${"p".repeat(800)}\u2026`));
  assert.ok(request.includes(`${"a".repeat(2000)}\u2026`));
  assert.ok(request.includes(`${"n".repeat(800)}\u2026`));
  assert.ok(!request.includes("p".repeat(801)));
  assert.ok(!request.includes("a".repeat(2001)));
});
