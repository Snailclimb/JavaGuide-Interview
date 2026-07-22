import { sidebar } from "vuepress-theme-hope";

export default sidebar({
  "/": [
    {
      text: "项目介绍",
      icon: "star",
      collapsible: true,
      prefix: "intro/",
      children: ["faq"],
    },
    {
      text: "面试准备（必看）",
      icon: "interview",
      collapsible: true,
      prefix: "interview-preparation/",
      children: [
        "teach-you-how-to-prepare-for-the-interview-hand-in-hand",
        "resume-guide",
        "key-points-of-interview",
        "java-roadmap",
        "project-experience-guide",
        "how-to-handle-interview-nerves",
        "hr-interview-questions",
        "internship-experience",
      ],
    },
    {
      text: "Java",
      icon: "interview",
      collapsible: false,
      prefix: "java/",
      children: [
        "java-basis",
        "java-collection",
        "java-concurrent",
        "java-jvm",
      ],
    },
    {
      text: "计算机基础",
      icon: "computer",
      collapsible: false,
      prefix: "cs-basics/",
      children: ["network", "operating-system", "data-structure", "algorithms"],
    },
    {
      text: "数据库和缓存",
      icon: "database",
      collapsible: false,
      prefix: "database/",
      children: ["mysql", "redis"],
    },
    {
      text: "系统设计",
      icon: "design",
      collapsible: false,
      prefix: "system-design/",
      children: ["spring", "design-pattern"],
    },
    {
      text: "高可用",
      icon: "design",
      collapsible: false,
      prefix: "high-availability/",
      children: ["high-availability-system-interview-questions"],
    },
    {
      text: "分布式系统",
      icon: "network",
      collapsible: false,
      prefix: "distributed-system/",
      children: ["distributed-system"],
    },
    {
      text: "测开",
      icon: "framework",
      collapsible: false,
      prefix: "other/",
      children: ["test-development"],
    },
  ],
});
