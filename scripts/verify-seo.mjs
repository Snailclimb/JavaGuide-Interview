import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const distDir = path.resolve(process.cwd(), "dist");
const failures = [];

const readDistFile = async (relativePath) =>
  readFile(path.join(distDir, relativePath), "utf8");

const check = (condition, message) => {
  if (condition) {
    console.log(`✓ ${message}`);
    return;
  }

  failures.push(message);
  console.error(`✗ ${message}`);
};

const getCanonicalUrls = (html) =>
  [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/gu)].map(
    ([, url]) => url,
  );

const [
  indexHtml,
  legacyHomeHtml,
  legacyPdfHtml,
  sitemapXml,
  robotsTxt,
  redirects,
] = await Promise.all([
  readDistFile("index.html"),
  readDistFile("home.html"),
  readDistFile("interview-preparation/pdf-interview-javaguide.html"),
  readDistFile("sitemap.xml"),
  readDistFile("robots.txt"),
  readDistFile("_redirects"),
]);

check(
  indexHtml.includes(
    "<title>Java 后端面试题与复习指南 | JavaGuide 面试突击版</title>",
  ),
  "首页 title 不重复堆叠品牌名",
);
check(
  JSON.stringify(getCanonicalUrls(indexHtml)) ===
    JSON.stringify(["https://interview.javaguide.cn/"]),
  "首页只有一个规范 URL",
);
check(
  indexHtml.includes('"@type":"WebSite"') &&
    !indexHtml.includes('"@type":"ItemList"'),
  "根首页使用 WebSite 结构化数据",
);

check(
  JSON.stringify(getCanonicalUrls(legacyHomeHtml)) ===
    JSON.stringify(["https://interview.javaguide.cn/home.html"]),
  "/home.html 保留独立规范 URL",
);
check(
  legacyHomeHtml.includes(
    "<title>Java 后端面试题大全与知识目录 | JavaGuide 面试突击版</title>",
  ) && legacyHomeHtml.includes('"@type":"ItemList"'),
  "/home.html 使用知识目录定位和 ItemList 结构化数据",
);

const pdfTarget =
  "https://javaguide.cn/interview-preparation/pdf-interview-javaguide.html";
check(
  JSON.stringify(getCanonicalUrls(legacyPdfHtml)) ===
    JSON.stringify([pdfTarget]),
  "旧 PDF 页面规范化到主站新地址",
);
check(
  legacyPdfHtml.includes(`content="0; url=${pdfTarget}"`),
  "旧 PDF 页面提供静态托管可用的跳转兜底",
);

const removedInterview =
  "real-interview-experience/dachang/2025-alibaba-taotian-1.html";
check(
  !existsSync(path.join(distDir, removedInterview)),
  "不再生成已删除的淘天一面面经",
);

for (const excludedUrl of [
  "https://interview.javaguide.cn/interview-preparation/pdf-interview-javaguide.html",
  "https://interview.javaguide.cn/real-interview-experience/2025-alibaba-taotian-1.html",
  `https://interview.javaguide.cn/${removedInterview}`,
]) {
  check(!sitemapXml.includes(excludedUrl), `sitemap 排除 ${excludedUrl}`);
}

for (const requiredUrl of [
  "https://interview.javaguide.cn/",
  "https://interview.javaguide.cn/home.html",
  "https://interview.javaguide.cn/java/java-jvm.html",
  "https://interview.javaguide.cn/system-design/design-pattern.html",
]) {
  check(sitemapXml.includes(requiredUrl), `sitemap 包含 ${requiredUrl}`);
}

check(
  robotsTxt.includes("Sitemap: https://interview.javaguide.cn/sitemap.xml"),
  "robots.txt 声明正式 sitemap",
);
check(
  !redirects.includes("/home.html") &&
    redirects.includes(
      `/interview-preparation/pdf-interview-javaguide.html ${pdfTarget} 301`,
    ),
  "仅为旧 PDF 地址生成静态托管 301 规则",
);

if (failures.length > 0) {
  throw new Error(`SEO verification failed with ${failures.length} issue(s).`);
}

console.log("SEO verification passed.");
