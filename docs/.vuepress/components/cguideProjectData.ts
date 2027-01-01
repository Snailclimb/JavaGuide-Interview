import agentInvest from "../../images/projects/cguide/agent-invest.webp";
import dshPicks from "../../images/projects/cguide/dsh-picks.webp";
import interviewGuide from "../../images/projects/cguide/interview-guide.webp";
import javaRpc from "../../images/projects/cguide/java-rpc-framework.webp";

export const projects = [
  {
    id: "agent-invest",
    title: "多 Agent 股票分析",
    description:
      "让多个 Agent 并行写报告，看看其中一个超时后，其他任务怎么继续。",
    topics: "Java · 多模型协作 · 超时处理",
    cover: agentInvest,
    color: "#9f4862",
  },
  {
    id: "dsh-picks",
    title: "AI 全栈开发",
    description: "用 AI 开发插件推荐网站，接入 GitHub 登录，再部署到腾讯云。",
    topics: "Codex · 自动化测试 · 云部署",
    cover: dshPicks,
    color: "#55559d",
  },
  {
    id: "interview-guide",
    title: "AI 模拟面试 2.0",
    description: "让 AI 根据简历追问项目细节，再用你的复习笔记生成专项面试题。",
    topics: "简历追问 · 语音面试 · RAG",
    cover: interviewGuide,
    color: "#26756c",
  },
  {
    id: "java-rpc-framework",
    title: "手写 Java RPC 框架",
    edition: "AI Agent 增强版",
    description: "用 Netty 实现远程调用，让 AI 助手通过你写的 RPC 框架查订单。",
    topics: "Netty · 服务发现 · Spring AI",
    cover: javaRpc,
    color: "#246297",
  },
];

// 这些页面使用四本书的实战项目横幅，其余已设置横幅的页面展示六项服务。
export const projectBannerPages = new Set([
  "/database/redis.html",
  "/system-design/authentication-and-authorization-interview-questions.html",
  "/system-design/spring.html",
  "/high-performance/high-performance-system-interview-questions.html",
  "/high-availability/high-availability-system-interview-questions.html",
  "/distributed-system/distributed-system.html",
  "/java/java-new-features.html",
  "/java/java-concurrent.html",
  "/go/go-backend-questions.html",
  "/python/python-backend-questions.html",
  "/cs-basics/network.html",
  "/ai/interview-questions/agent-interview-questions.html",
  "/ai/interview-questions/rag-interview-questions.html",
  "/ai/interview-questions/java-ai-framework-interview-questions.html",
]);
