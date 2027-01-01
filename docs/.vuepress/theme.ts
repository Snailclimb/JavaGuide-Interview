import { getText } from "@vuepress/helper";
import { getDirname, path } from "vuepress/utils";
import { hopeTheme } from "vuepress-theme-hope";

import { interviewSections } from "./interviewTopics.js";
import navbar from "./navbar.js";
import sidebar from "./sidebar/index.js";

const __dirname = getDirname(import.meta.url);
const siteUrl = "https://interview.javaguide.cn";
const mainSitePaths = new Set([
  "/interview-preparation/pdf-interview-javaguide.html",
  "/interview-preparation/interview-experience.html",
  "/interview-preparation/self-test-of-common-interview-questions.html",
]);
const getCanonicalUrl = (page) =>
  `${mainSitePaths.has(page.path) ? "https://javaguide.cn" : siteUrl}${page.path}`;
const docsearchAppId = process.env.DOCSEARCH_APP_ID;
const docsearchApiKey = process.env.DOCSEARCH_API_KEY;
const docsearchIndexName = process.env.DOCSEARCH_INDEX_NAME;
const docsearchOptions =
  docsearchAppId && docsearchApiKey && docsearchIndexName
    ? {
        appId: docsearchAppId,
        apiKey: docsearchApiKey,
        indexName: docsearchIndexName,
        locales: {
          "/": {
            placeholder: "搜索 JavaGuide 面试突击版",
          },
        },
      }
    : null;
const MIN_META_DESCRIPTION_LENGTH = 150;
const MAX_META_DESCRIPTION_LENGTH = 160;
const MIN_COMPLETE_DESCRIPTION_LENGTH = 120;
const genericHeaderTitles = new Set([
  "前言",
  "总结",
  "结语",
  "写在最后",
  "参考资料",
  "相关阅读",
]);

const segmentDisplayNames = {
  algorithms: "算法",
  "authentication-and-authorization-interview-questions": "认证与授权",
  "cs-basics": "计算机基础",
  "data-structure": "数据结构",
  database: "数据库",
  dachang: "大厂面经",
  "design-pattern": "设计模式",
  "distributed-system": "分布式系统",
  "high-availability": "高可用",
  "high-performance": "高性能",
  "interview-preparation": "面试准备",
  intro: "项目介绍",
  java: "Java",
  jvm: "JVM",
  linux: "Linux",
  "linux-interview-questions": "Linux",
  "message-queue-interview-questions": "消息队列",
  "microservices-interview-questions": "微服务",
  mysql: "MySQL",
  network: "计算机网络",
  operating: "操作系统",
  "operating-system": "操作系统",
  other: "测试开发",
  redis: "Redis",
  "real-interview-experience": "真实面经",
  "security-interview-questions": "Web 安全",
  spring: "Spring",
  "spring-transaction-interview-questions": "Spring 事务",
  "system-design": "系统设计",
};

const normalizeDescriptionText = (value) =>
  String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const toArray = (value) => {
  if (Array.isArray(value)) return value;
  return value ? [value] : [];
};

const formatPathSegment = (segment) =>
  segmentDisplayNames[segment] ??
  decodeURIComponent(segment)
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const getPathTopic = (page) =>
  page.path.split("/").filter(Boolean).map(formatPathSegment).join(" / ");

const getHeaderTitles = (page) =>
  toArray(page.headers)
    .map(({ title }) => normalizeDescriptionText(title))
    .filter((title) => title && !genericHeaderTitles.has(title))
    .slice(0, 4);

const getPageText = (page, app) =>
  normalizeDescriptionText(
    getText(
      page.data.excerpt ?? page.contentRendered ?? page.content ?? "",
      app.siteData.base,
      {
        length: 220,
        singleLine: true,
      },
    ),
  );

const trimDescription = (description) => {
  if (description.length <= MAX_META_DESCRIPTION_LENGTH) return description;

  const trimmed = description.slice(0, MAX_META_DESCRIPTION_LENGTH);
  const lastStop = Math.max(
    trimmed.lastIndexOf("。"),
    trimmed.lastIndexOf("！"),
    trimmed.lastIndexOf("？"),
    trimmed.lastIndexOf(";"),
    trimmed.lastIndexOf("；"),
  );

  if (lastStop >= MIN_COMPLETE_DESCRIPTION_LENGTH)
    return trimmed.slice(0, lastStop + 1);

  const lastSoftStop = Math.max(
    trimmed.lastIndexOf("，"),
    trimmed.lastIndexOf("、"),
    trimmed.lastIndexOf(","),
  );

  if (lastSoftStop >= MIN_COMPLETE_DESCRIPTION_LENGTH) {
    const base = trimmed.slice(0, lastSoftStop).replace(/[，、,;\s]+$/, "");
    const result = `${base}等核心内容。`;

    return result.length <= MAX_META_DESCRIPTION_LENGTH
      ? result
      : `${result.slice(0, MAX_META_DESCRIPTION_LENGTH - 1)}。`;
  }

  return `${description.slice(0, MAX_META_DESCRIPTION_LENGTH - 1)}。`;
};

const coreArticlePaths = interviewSections.flatMap(({ children }) =>
  children.map((link) => encodeURI(link.replace(/\.md$/, ".html"))),
);

const editorialDescriptions = new Set([
  "/",
  "/home.html",
  "/intro/faq.html",
  ...coreArticlePaths.filter((url) => /^\/(go|python|ai)\//.test(url)),
]);

const buildSeoDescription = (page, app) => {
  const existingDescription = normalizeDescriptionText(
    page.frontmatter.description,
  );

  if (
    existingDescription &&
    (editorialDescriptions.has(page.path) ||
      existingDescription.length >= MIN_META_DESCRIPTION_LENGTH)
  )
    return trimDescription(existingDescription);

  if (page.path === "/404.html")
    return trimDescription(
      "JavaGuide 面试突击版页面未找到，请返回面试题目录查看后端开发、编程语言、计算机基础和 AI Agent 面试题。",
    );

  const title = normalizeDescriptionText(page.title);
  const category = toArray(page.frontmatter.category)
    .map(normalizeDescriptionText)
    .filter(Boolean);
  const tags = toArray(page.frontmatter.tag ?? page.frontmatter.tags)
    .map(normalizeDescriptionText)
    .filter(Boolean)
    .slice(0, 4);
  const headers = getHeaderTitles(page);
  const focusItems = [...new Set([...headers, ...tags])]
    .filter((item) => item && item !== title)
    .slice(0, 5);
  const topic = getPathTopic(page) || title || category[0] || "JavaGuide";
  const pageText = getPageText(page, app);
  const parts = [
    existingDescription || (title ? `${title}：` : ""),
    focusItems.length ? `内容覆盖${focusItems.join("、")}等重点。` : "",
    `结合 JavaGuide 面试突击版知识体系梳理 ${topic} 的核心概念、常见问题和高频面试考点，适合后端开发者面试复习、快速定位重点内容和查缺补漏。`,
    pageText && !existingDescription.includes(pageText.slice(0, 24))
      ? pageText
      : "",
  ];

  return trimDescription(
    normalizeDescriptionText(parts.filter(Boolean).join("")),
  );
};

export default hopeTheme({
  hostname: `${siteUrl}/`,
  logo: "/logo.png",
  favicon: "/favicon.ico",

  author: {
    name: "Guide",
    url: "https://javaguide.cn/article/",
  },

  repo: "https://github.com/Snailclimb/JavaGuide-Interview",
  docsDir: "docs",
  pure: true,
  focus: false,
  print: false,
  breadcrumb: false,
  navbar,
  sidebar,
  footer:
    '<a href="https://beian.miit.gov.cn/" target="_blank">鄂ICP备2020015769号-1</a>',
  displayFooter: true,

  pageInfo: ["Author", "Category", "Tag", "Original", "Word", "ReadingTime"],

  markdown: {
    align: true,
    codeTabs: true,
    mermaid: true,
    gfm: true,
    include: {
      resolvePath: (file, cwd) => {
        if (file.startsWith("@"))
          return path.resolve(
            __dirname,
            "../snippets",
            file.replace("@", "./"),
          );

        return path.resolve(cwd, file);
      },
    },
    tasklist: true,
  },

  plugins: {
    blog: true,

    // The upstream copyright plugin can throw during hydration if `#app` is unavailable.
    // Keep it disabled until the plugin adds a null-safe mount path.
    copyright: false,

    feed: {
      atom: true,
      json: true,
      rss: true,
    },

    sitemap: {
      changefreq: "monthly",
    },

    seo: {
      canonical: getCanonicalUrl,
      fallBackImage: `${siteUrl}/logo.png`,
      ogp: (ogp, page, app) => ({
        ...ogp,
        "og:description": buildSeoDescription(page, app),
      }),
      jsonLd: (jsonLD, page, app) => ({
        ...jsonLD,
        description: buildSeoDescription(page, app),
      }),
      customHead: (head, page, app) => {
        page.frontmatter.description = buildSeoDescription(page, app);

        if (page.path === "/")
          head.push([
            "script",
            { type: "application/ld+json" },
            JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "JavaGuide 面试突击版",
              alternateName: "后端与 AI Agent 面试指南",
              url: `${siteUrl}/`,
              inLanguage: "zh-CN",
              description: page.frontmatter.description,
              publisher: {
                "@type": "Person",
                name: "Guide",
                url: "https://javaguide.cn/article/",
              },
            }),
          ]);

        if (page.path === "/home.html") {
          const articleNames = new Map(
            app.pages.map((article) => [
              article.path,
              article.frontmatter.shortTitle || article.title,
            ]),
          );
          head.push([
            "script",
            { type: "application/ld+json" },
            JSON.stringify({
              "@context": "https://schema.org",
              "@type": "ItemList",
              name: "JavaGuide 面试突击版核心内容",
              itemListElement: coreArticlePaths.map((path, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: articleNames.get(path),
                url: `${siteUrl}${path}`,
              })),
            }),
          ]);
        }
      },
    },

    icon: {
      assets: "iconify",
    },

    // 申请到 DocSearch Search-Only Key 后配置环境变量；写入索引用 Admin Key 走本地脚本。
    ...(docsearchOptions ? { docsearch: docsearchOptions } : {}),
    search: false,
  },
});
