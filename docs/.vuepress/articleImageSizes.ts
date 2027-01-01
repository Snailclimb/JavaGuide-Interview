import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

type ImageSize = [number, number];

// 与主站使用相同的插图展示宽度，按原图比例预留空间。
const figures: Record<string, ImageSize> = {
  "ai/agent/agent-agentic-workflows.png": [800, 350],
  "ai/agent/agent-core-arch.png": [800, 533],
  "ai/agent/agent-loop-flow.png": [800, 533],
  "ai/agent/agent-memory-markdown-memory-boundary.svg": [800, 239],
  "ai/agent/agent-memory-rag-vs-memory.svg": [800, 499],
  "ai/agent/agent-multi-agent-arch.png": [560, 492],
  "ai/agent/java-tool-default-threshold.webp": [480, 320],
  "ai/agent/multi-agent-partial-failure-strategies.webp": [800, 450],
  "ai/agent/project-memory-axes-51b3010fe9.webp": [520, 347],
  "ai/coding/shared/context-focus-4f10af1ebb.webp": [520, 347],
  "ai/context-engineering/claude-code-context-compression-thinking.png": [
    800, 450,
  ],
  "ai/context-engineering/context-engineering-eviction-strategy.png": [
    800, 402,
  ],
  "ai/context-engineering/context-engineering-vs-prompt-engineering.png": [
    800, 450,
  ],
  "ai/context-engineering/context-length-position.svg": [580, 320],
  "ai/context-engineering/exchange-confirmation-9139aa0f66.webp": [480, 320],
  "ai/context-engineering/long-task-context-persistence-three-weapons-against-corruption.svg":
    [800, 400],
  "ai/context-engineering/prompt-four-element-framework.svg": [800, 373],
  "ai/context-engineering/prompt-six-core-techniques.svg": [800, 453],
  "ai/context-engineering/structured-output-formats.svg": [800, 373],
  "ai/context-engineering/sub-agent-task-splitting-context-isolation%20.png": [
    480, 320,
  ],
  "ai/context-engineering/task-decomposition.svg": [800, 410],
  "ai/framework/chat-model-ai-services.webp": [480, 320],
  "ai/framework/history-query-rewrite.webp": [480, 320],
  "ai/framework/input-guardrail-timing.webp": [480, 320],
  "ai/framework/model-local-context.webp": [480, 320],
  "ai/framework/state-answer-write-strategies.webp": [480, 320],
  "ai/harness/agent-harness.svg": [700, 443],
  "ai/harness/context-rot-diagram.png": [520, 347],
  "ai/harness/harness-engineering-layers-arch.png": [800, 586],
  "ai/harness/harness-engineering-six-layer-architecture.svg": [600, 562],
  "ai/llm/llm-api-engineering-retry-idempotency.webp": [800, 450],
  "ai/llm/llm-api-engineering-streaming-exceptions.webp": [480, 320],
  "ai/llm/llm-context-window.png": [800, 541],
  "ai/llm/llm-temperature-params.png": [800, 591],
  "ai/llm/llm-token-process.png": [800, 533],
  "ai/llm/llm-evaluation-eval-harness-flow.webp": [800, 450],
  "ai/llm/structured-output-function-calling-function-calling-pipeline.png": [
    800, 533,
  ],
  "ai/llm/structured-output-function-calling-tool-call-security.png": [
    800, 607,
  ],
  "ai/rag/embedding-reranker-evaluation-controls.webp": [800, 450],
  "ai/rag/graphrag-core-concept.png": [800, 602],
  "ai/rag/graphrag-vs-rag.webp": [480, 320],
  "ai/rag/rag-2-embedding-map-text-to-semantic-space.png": [800, 486],
  "ai/rag/rag-document-processing-overall-link.png": [800, 389],
  "ai/rag/rag-document-processing-semantic-loss.webp": [480, 320],
  "ai/rag/rag-embedding-vector-retrieval.png": [800, 457],
  "ai/rag/rag-index-and-retrieval-explainer.webp": [480, 320],
  "ai/rag/rag-rag-engineering-link.png": [800, 429],
  "ai/rag/rag-simplified-architecture-diagram.jpeg": [800, 600],
  "ai/skills/mcp-simple-diagram.png": [800, 533],
  "ai/skills/pdf-skill-loading-dc525e4a73.webp": [480, 320],
  "ai/skills/skills-router.svg": [800, 137],
  "ai/system-design/voice-tts-playback.svg": [480, 278],
  "https://oss.javaguide.cn/java-guide-blog/5e3c1a71724a38245aa43b02_99bf70d46cc247be878de9d3a88f0c44.png":
    [773, 367],
  "https://oss.javaguide.cn/projects/shared/llm-vs-ai-agent.webp": [480, 320],
  "https://oss.javaguide.cn/projects/shared/memory-vs-current-evidence.webp": [
    480, 320,
  ],
  "https://oss.javaguide.cn/projects/shared/message-window-tool-rounds.webp": [
    480, 320,
  ],
  "https://oss.javaguide.cn/projects/shared/model-vs-provider-failover.webp": [
    480, 320,
  ],
  "https://oss.javaguide.cn/projects/shared/timeout-retry-application-id.webp":
    [480, 320],
  "go/gmp-download.webp": [540, 360],
  "go/resize-strategies.webp": [540, 360],
  "python/decorator-cache-hit.webp": [480, 320],
  "python/event-loop.webp": [540, 360],
  "python/fastapi-order-request.webp": [540, 360],
  "python/history-retention.webp": [480, 320],
  "python/mutable-cart-default.webp": [480, 320],
};

const ossBase = "https://oss.javaguide.cn/github/javaguide/";

export function getArticleImageSize(
  filePath: string | null | undefined,
  src: string,
): ImageSize | undefined {
  if (src.startsWith("https://")) return figures[src.replace(ossBase, "")];
  if (!filePath || !/^\.\/images\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.svg$/.test(src))
    return;

  // 在 Vite 把小图内联为 data URI 之前读取本地 SVG 的尺寸。
  const svg = readFileSync(resolve(dirname(filePath), src), "utf8");
  const tag = svg.match(/<svg\b[^>]*>/)?.[0];
  const width = Number(tag?.match(/\bwidth="(\d+)(?:px)?"/)?.[1]);
  const height = Number(tag?.match(/\bheight="(\d+)(?:px)?"/)?.[1]);
  if (width && height) return [width, height];
}
