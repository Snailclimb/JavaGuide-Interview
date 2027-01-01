import { sidebar } from "vuepress-theme-hope";
import {
  aiAgent,
  backendGroups,
  csBasics,
  languages,
} from "../interviewTopics.js";

const catalog = {
  text: "面试题目录",
  icon: "mdi:book-open-outline",
  link: "/home.md",
};
const languageSidebar = [catalog, ...languages];

export default sidebar({
  "/java/": languageSidebar,
  "/go/": languageSidebar,
  "/python/": languageSidebar,
  "/cs-basics/": [catalog, csBasics],
  "/ai/": [catalog, aiAgent],
  "/": [
    catalog,
    ...backendGroups,
    {
      text: "面试准备（必看）",
      icon: "mdi:account-question-outline",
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
      text: "常见问题",
      icon: "mdi:help-circle-outline",
      link: "/intro/faq.md",
    },
  ],
});
