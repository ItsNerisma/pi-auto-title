import {
  DefaultResourceLoader,
  SessionManager,
  createAgentSession,
  getAgentDir,
  ModelRuntime,
} from "@earendil-works/pi-coding-agent";
import { CORE_TITLE_PROMPT, normalizeSessionTitle, pickCheapestAvailableModel } from "../extensions/title.ts";

async function generateTitle(prompt: string, model: any, guidance?: string): Promise<{ title?: string; cost: number }> {
  const sysPrompt = guidance
    ? `${CORE_TITLE_PROMPT}\n\nExtra guidance: ${guidance}`
    : CORE_TITLE_PROMPT;

  const loader = new DefaultResourceLoader({
    cwd: process.cwd(),
    agentDir: getAgentDir(),
    systemPromptOverride: () => sysPrompt,
    extensionsOverride: (base) => ({ ...base, extensions: [] }),
  });
  await loader.reload();

  const { session } = await createAgentSession({
    cwd: process.cwd(),
    resourceLoader: loader,
    model,
    thinkingLevel: "off",
    noTools: "all",
    sessionManager: SessionManager.inMemory(),
  });

  try {
    await session.prompt(`Title this message:\n\n---\n${prompt}\n---`);
    const title = normalizeSessionTitle(session.getLastAssistantText() ?? "");
    const cost = session.getSessionStats().cost;
    return { title, cost };
  } finally {
    session.abort();
  }
}

async function main() {
  const runtime = await ModelRuntime.create();
  const available = await runtime.getAvailable();

  // PI_GEN_EXAMPLES_MODEL="provider/model" pins the model; otherwise the cheapest one is used.
  const spec = process.env.PI_GEN_EXAMPLES_MODEL?.trim();
  const separator = spec?.lastIndexOf("/") ?? -1;
  const model = spec
    ? available.find(
        (candidate: any) =>
          candidate.provider === spec?.slice(0, separator) && candidate.id === spec?.slice(separator + 1),
      )
    : pickCheapestAvailableModel(available);
  if (!model) {
    console.error(spec ? `Model not found: ${spec}` : "No model available");
    process.exit(1);
  }
  console.log(`Model: ${model.provider}/${model.id} ($${model.cost.output}/M output)`);
  console.log();

  const prompt = "I need to organize my tasks for today: reply to emails, prepare tomorrow’s presentation, buy groceries, and book a dentist appointment.";
  const tests: Array<{ guidance?: string; prompt: string; label: string }> = [
    {
      label: "none",
      prompt,
    },
    {
      label: "5-year-old",
      guidance: "Talk like a 5-year-old — use very simple words, be playful, and make the title sound like a little kid said it",
      prompt,
    },
    {
      label: "roast",
      guidance: "Roast the user mercilessly — deliver one savage comedian-style punchline under 6 words",
      prompt,
    },
    {
      label: "dramatic",
      guidance: "Sound like an overdramatic best friend — turn this tiny bug into an epic tragedy, with playful exaggeration",
      prompt,
    },
  ];

  if (new Set(tests.map((test) => test.prompt)).size !== 1) {
    throw new Error("Example cases must reuse the same prompt");
  }

  for (const t of tests) {
    const start = performance.now();
    const { title, cost } = await generateTitle(t.prompt, model, t.guidance);
    const elapsed = Math.round((performance.now() - start) / 100) / 10;
    const costStr = cost > 0 ? ` $${cost.toFixed(6).replace(/\.?0+$/, "")}` : "";
    console.log(`[${t.label.padEnd(14)}] ${title ?? "(no title)"}  (${elapsed}s${costStr})`);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
