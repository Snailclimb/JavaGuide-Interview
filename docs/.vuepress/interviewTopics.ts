// 侧栏使用文章的 shortTitle，没有时沿用 title。

export const backendGroups = [
  {
    text: "数据库和缓存",
    icon: "mdi:database-outline",
    collapsible: false,
    children: ["/database/mysql.md", "/database/redis.md"],
  },
  {
    text: "系统设计",
    icon: "mdi:palette-swatch-outline",
    collapsible: false,
    children: [
      "/system-design/system-design-and-scenario-questions.md",
      "/system-design/authentication-and-authorization-interview-questions.md",
      "/system-design/security-interview-questions.md",
      "/system-design/spring.md",
      "/system-design/design-pattern.md",
    ],
  },
  {
    text: "高性能",
    icon: "mdi:speedometer",
    collapsible: false,
    children: [
      "/high-performance/high-performance-system-interview-questions.md",
      "/high-performance/message-queue-interview-questions.md",
    ],
  },
  {
    text: "高可用",
    icon: "mdi:shield-check-outline",
    collapsible: false,
    children: [
      "/high-availability/high-availability-system-interview-questions.md",
    ],
  },
  {
    text: "分布式系统",
    icon: "mdi:lan",
    collapsible: false,
    children: [
      "/distributed-system/distributed-system.md",
      "/distributed-system/microservices-interview-questions.md",
    ],
  },
  {
    text: "测开",
    icon: "mdi:test-tube",
    collapsible: false,
    children: ["/other/test-development.md"],
  },
];

export const languages = [
  {
    text: "Java",
    icon: "mdi:language-java",
    collapsible: false,
    children: [
      "/java/java-basis.md",
      "/java/java-new-features.md",
      "/java/java-collection.md",
      "/java/java-concurrent.md",
      "/java/java-jvm.md",
    ],
  },
  {
    text: "Go",
    icon: "mdi:language-go",
    collapsible: false,
    children: ["/go/go-basic-questions.md", "/go/go-backend-questions.md"],
  },
  {
    text: "Python",
    icon: "mdi:language-python",
    collapsible: false,
    children: [
      "/python/python-basic-questions.md",
      "/python/python-backend-questions.md",
    ],
  },
];

export const csBasics = {
  collapsible: false,
  text: "计算机基础",
  icon: "mdi:desktop-classic",
  children: [
    "/cs-basics/network.md",
    "/cs-basics/operating-system.md",
    "/cs-basics/linux-interview-questions.md",
    "/cs-basics/data-structure.md",
    "/cs-basics/algorithms.md",
    "/cs-basics/计算机基础合集.md",
  ],
};

export const aiAgent = {
  collapsible: false,
  text: "AI Agent",
  icon: "mdi:robot-outline",
  children: [
    "/ai/",
    "/ai/interview-questions/agent-interview-questions.md",
    "/ai/interview-questions/agent-project-interview-guide.md",
    "/ai/interview-questions/llm-interview-questions.md",
    "/ai/interview-questions/rag-interview-questions.md",
    "/ai/interview-questions/ai-system-design-interview-questions.md",
    "/ai/interview-questions/java-ai-framework-interview-questions.md",
  ],
};

export const interviewSections = [
  ...backendGroups,
  ...languages,
  csBasics,
  aiAgent,
];
