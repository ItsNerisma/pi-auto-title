import {
  DefaultResourceLoader,
  SessionManager,
  createAgentSession,
  getAgentDir,
  type ExtensionAPI,
  type ExtensionContext,
  type SessionEntry,
} from "@earendil-works/pi-coding-agent";
import {
  CORE_TITLE_PROMPT,
  buildTitleRequest,
  messageText,
  parseTitleDecision,
  pickCheapestAvailableModel,
  type TitleRequest,
} from "./title.js";

const EXTRA_GUIDANCE = process.env.PI_AUTO_TITLE_GUIDANCE_PROMPT?.trim();
const TITLE_PROMPT = EXTRA_GUIDANCE
  ? `${CORE_TITLE_PROMPT}\n\nExtra guidance: ${EXTRA_GUIDANCE}`
  : CORE_TITLE_PROMPT;

/** Parse PI_AUTO_TITLE_MODEL (format "provider/model") and look it up in the registry. */
function resolveModel(ctx: ExtensionContext) {
  const spec = process.env.PI_AUTO_TITLE_MODEL?.trim();
  if (!spec) return pickCheapestAvailableModel(ctx.modelRegistry.getAvailable());

  const sep = spec.lastIndexOf("/");
  if (sep <= 0) {
    ctx.ui.notify(`PI_AUTO_TITLE_MODEL: invalid format "${spec}", expected provider/model — falling back to cheapest`, "warning");
    return pickCheapestAvailableModel(ctx.modelRegistry.getAvailable());
  }

  const provider = spec.slice(0, sep);
  const modelId = spec.slice(sep + 1);
  const found = ctx.modelRegistry.find(provider, modelId);
  if (found) return found;

  ctx.ui.notify(`PI_AUTO_TITLE_MODEL="${spec}" not found, falling back to cheapest`, "warning");
  return pickCheapestAvailableModel(ctx.modelRegistry.getAvailable());
}

async function generateTitle(request: TitleRequest, ctx: ExtensionContext): Promise<string | undefined> {
  const start = performance.now();
  const model = resolveModel(ctx);
  if (!model) return undefined;

  const loader = new DefaultResourceLoader({
    cwd: ctx.cwd,
    agentDir: getAgentDir(),
    systemPromptOverride: () => TITLE_PROMPT,
    extensionsOverride: (base) => ({ ...base, extensions: [] }),
  });
  await loader.reload();

  const { session } = await createAgentSession({
    cwd: ctx.cwd,
    resourceLoader: loader,
    model,
    thinkingLevel: "off",
    noTools: "all",
    sessionManager: SessionManager.inMemory(),
  });

  try {
    await session.prompt(buildTitleRequest(request));
    const raw = session.getLastAssistantText() ?? "";
    const decision = parseTitleDecision(raw, request.currentTitle);
    if (decision.type === "keep") {
      const failure = lastAssistantError(session);
      if (failure) throw new Error(failure);
      return undefined;
    }
    const { title } = decision;

    const verb = request.currentTitle ? "retitled" : "titled";
    const elapsed = Math.round((performance.now() - start) / 100) / 10;
    const cost = session.getSessionStats().cost;
    const costStr = cost > 0 ? `, $${cost.toFixed(6).replace(/\.?0+$/, "")}` : "";
    ctx.ui.notify(`Session ${verb}: « ${title} » (${model.name ?? model.id}, ${elapsed}s${costStr})`, "info");
    return title;
  } finally {
    session.abort();
  }
}

/** Why the titling model produced no text, when the provider reported a failure. */
function lastAssistantError(session: { messages: readonly unknown[] }): string | undefined {
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const message = session.messages[index] as { role?: string; errorMessage?: unknown };
    if (message?.role === "assistant" && typeof message.errorMessage === "string") return message.errorMessage;
  }
  return undefined;
}

/** Custom entry that records the last title written, so a reload can tell our name from the user's. */
const STATE_CUSTOM_TYPE = "pi-auto-title";

interface TitleState {
  title: string;
}

function readPersistedTitle(entries: SessionEntry[]): string | undefined {
  let title: string | undefined;
  for (const entry of entries) {
    if (entry.type !== "custom" || entry.customType !== STATE_CUSTOM_TYPE) continue;
    const state = entry.data as Partial<TitleState> | undefined;
    if (typeof state?.title === "string") title = state.title;
  }
  return title;
}

/** How many user messages the titling model sees, newest last. */
const MAX_HISTORY_MESSAGES = 8;

/** The user's requests so far and the agent's last answer, for a title that covers the thread. */
function readConversationDigest(ctx: ExtensionContext, prompt: string): Pick<TitleRequest, "history" | "lastAnswer"> {
  const entries = ctx.sessionManager.getEntries();
  const history: string[] = [];
  let lastAnswer: string | undefined;

  for (const entry of entries) {
    if (entry.type !== "message") continue;
    const message = entry.message;
    if (message.role !== "assistant" && message.role !== "user") continue;

    const text = messageText(message.content);
    if (!text) continue;

    if (message.role === "assistant") lastAnswer = text;
    else history.push(text);
  }

  // The prompt being titled may already be persisted; it is sent separately.
  if (history.at(-1) === prompt) history.pop();

  return { history: history.slice(-MAX_HISTORY_MESSAGES), lastAnswer };
}

export default function registerAutoTitle(pi: ExtensionAPI): void {
  /** Last title this extension wrote to the session. */
  let autoTitle: string | undefined;
  /** True once the session name is not ours, so a manual name is never overwritten. */
  let userNamed = false;
  /** Only the latest request may rename the session; earlier answers are stale. */
  let latestRequest = 0;
  /** Titling failures are reported once per session, not on every message. */
  let warned = false;

  pi.on("session_start", (_event, ctx) => {
    autoTitle = readPersistedTitle(ctx.sessionManager.getEntries());
    const name = pi.getSessionName();
    // A name we did not write comes from the user (a /name, --name, an older version, or a fork).
    userNamed = name !== undefined && name !== autoTitle;
  });

  pi.on("session_info_changed", (event) => {
    if (event.name === autoTitle) return;
    autoTitle = undefined;
    userNamed = event.name !== undefined;
  });

  pi.on("before_agent_start", (event, ctx) => {
    // Older pi releases have no `messageType` and only start runs from user prompts.
    const userEvent = event as { messageType?: string; prompt?: string };
    if (userNamed || (userEvent.messageType !== undefined && userEvent.messageType !== "user")) return;
    const prompt = userEvent.prompt?.trim();
    if (!prompt) return;

    const request: TitleRequest = {
      ...readConversationDigest(ctx, prompt),
      prompt,
      currentTitle: autoTitle,
    };

    const sequence = ++latestRequest;
    // Titling must never wait for the agent: keep it in the background.
    void generateTitle(request, ctx)
      .then((title) => {
        if (!title || sequence !== latestRequest) return;
        // A rename during generation wins over our title.
        if (pi.getSessionName() !== autoTitle) return;
        if (title === autoTitle) return;

        autoTitle = title;
        pi.appendEntry<TitleState>(STATE_CUSTOM_TYPE, { title });
        pi.setSessionName(title);
      })
      .catch((error: unknown) => {
        if (warned) return;
        warned = true;
        const reason = error instanceof Error ? error.message : String(error);
        ctx.ui.notify(`Auto-title failed: ${reason}`, "warning");
      });
  });
}
