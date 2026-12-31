import { getText } from "@vuepress/helper";
import { getDirname, path } from "vuepress/utils";
import { hopeTheme } from "vuepress-theme-hope";

import navbar from "./navbar.js";
import sidebar from "./sidebar/index.js";

const __dirname = getDirname(import.meta.url);
const siteUrl = "https://interview.javaguide.cn";
const canonicalOverrides = new Map([
  [
    "/interview-preparation/pdf-interview-javaguide.html",
    "https://javaguide.cn/interview-preparation/pdf-interview-javaguide.html",
  ],
]);
const getCanonicalUrl = (page) =>
  canonicalOverrides.get(page.path) ?? `${siteUrl}${page.path}`;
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

const buildSeoDescription = (page, app) => {
  const existingDescription = normalizeDescriptionText(
    page.frontmatter.description,
  );

  if (existingDescription.length >= MIN_META_DESCRIPTION_LENGTH)
    return trimDescription(existingDescription);

  if (page.path === "/")
    return trimDescription(
      "JavaGuide 面试突击版是一份面向 Java 后端面试和后端通用面试的快速复习指南，覆盖 Java 基础、集合、并发、JVM、MySQL、Redis、Spring、Spring 事务、微服务、消息队列、高性能、计算机基础、分布式、高可用、系统设计、认证授权和 Web 安全等高频考点。",
    );

  if (page.path === "/home.html")
    return trimDescription(
      "JavaGuide 面试突击版首页聚合 Java 后端面试高频知识入口，覆盖 Java 基础、集合、并发、JVM、MySQL、Redis、Spring 事务、微服务、消息队列、高性能、计算机基础、高可用、分布式、系统设计、认证授权和 Web 安全，适合校招社招面试前快速查缺补漏。",
    );

  if (page.path === "/404.html")
    return trimDescription(
      "JavaGuide 面试突击版页面未找到提示页，帮助读者返回 Java 面试指南、计算机基础、数据库、Redis、分布式、高可用、系统设计和面试准备等核心内容入口。",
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
              alternateName: "Java 面试指南",
              url: `${siteUrl}/`,
              inLanguage: "zh-CN",
              description:
                "JavaGuide 面试突击版是一份 Java 后端面试和后端通用面试快速复习指南，覆盖 Java、MySQL、Redis、Spring、微服务、消息队列、高性能、计算机基础、分布式、高可用、系统设计、认证授权和 Web 安全等核心考点。",
              publisher: {
                "@type": "Person",
                name: "Guide",
                url: "https://javaguide.cn/article/",
              },
            }),
          ]);

        if (page.path === "/home.html")
          head.push([
            "script",
            { type: "application/ld+json" },
            JSON.stringify({
              "@context": "https://schema.org",
              "@type": "ItemList",
              name: "JavaGuide 面试突击版核心内容",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "Java 基础常见面试题总结",
                  url: `${siteUrl}/java/java-basis.html`,
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: "Java 集合常见面试题总结",
                  url: `${siteUrl}/java/java-collection.html`,
                },
                {
                  "@type": "ListItem",
                  position: 3,
                  name: "Java 并发常见面试题总结",
                  url: `${siteUrl}/java/java-concurrent.html`,
                },
                {
                  "@type": "ListItem",
                  position: 4,
                  name: "JVM 常见面试题总结",
                  url: `${siteUrl}/java/java-jvm.html`,
                },
                {
                  "@type": "ListItem",
                  position: 5,
                  name: "MySQL 常见面试题总结",
                  url: `${siteUrl}/database/mysql.html`,
                },
                {
                  "@type": "ListItem",
                  position: 6,
                  name: "Redis 常见面试题总结",
                  url: `${siteUrl}/database/redis.html`,
                },
                {
                  "@type": "ListItem",
                  position: 7,
                  name: "Spring 与 Spring Boot 常见面试题总结",
                  url: `${siteUrl}/system-design/spring.html`,
                },
                {
                  "@type": "ListItem",
                  position: 8,
                  name: "分布式系统常见面试题总结",
                  url: `${siteUrl}/distributed-system/distributed-system.html`,
                },
                {
                  "@type": "ListItem",
                  position: 9,
                  name: "消息队列常见面试题总结",
                  url: `${siteUrl}/high-performance/message-queue-interview-questions.html`,
                },
                {
                  "@type": "ListItem",
                  position: 10,
                  name: "高性能系统常见面试题总结",
                  url: `${siteUrl}/high-performance/high-performance-system-interview-questions.html`,
                },
                {
                  "@type": "ListItem",
                  position: 11,
                  name: "高可用系统设计常见面试题总结",
                  url: `${siteUrl}/high-availability/high-availability-system-interview-questions.html`,
                },
                {
                  "@type": "ListItem",
                  position: 12,
                  name: "系统设计与场景题总结",
                  url: `${siteUrl}/system-design/system-design-and-scenario-questions.html`,
                },
              ],
            }),
          ]);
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
