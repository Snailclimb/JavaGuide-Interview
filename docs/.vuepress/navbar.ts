import { navbar } from "vuepress-theme-hope";

export default navbar([
  {
    text: "后端开发",
    icon: "mdi:server",
    link: "/home.md",
    activeMatch:
      "^/(?:home\\.html$|database/|distributed-system/|high-performance/|high-availability/|system-design/|other/)",
  },
  {
    text: "编程语言",
    icon: "mdi:code-tags",
    link: "/java/java-basis.md",
    activeMatch: "^/(?:java|go|python)/",
  },
  {
    text: "计算机基础",
    icon: "mdi:desktop-classic",
    link: "/cs-basics/network.md",
    activeMatch: "^/cs-basics/",
  },
  { text: "AI Agent", icon: "mdi:robot-outline", link: "/ai/" },
  {
    text: "PDF 下载",
    icon: "mdi:file-pdf-box",
    link: "https://javaguide.cn/interview-preparation/pdf-interview-javaguide.html",
  },
  {
    text: "CGuide 实战",
    icon: "mdi:rocket-launch-outline",
    link: "https://cguide.cn/books/",
  },
]);
