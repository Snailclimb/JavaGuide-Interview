import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { load } from "cheerio";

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

const [indexHtml, legacyHomeHtml, sitemapXml, robotsTxt, redirects] =
  await Promise.all([
    readDistFile("index.html"),
    readDistFile("home.html"),
    readDistFile("sitemap.xml"),
    readDistFile("robots.txt"),
    readDistFile("_redirects"),
  ]);

check(
  indexHtml.includes(
    "<title>后端开发、编程语言、计算机基础与 AI Agent 面试题 | JavaGuide 面试突击版</title>",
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
    "<title>后端与 AI Agent 面试题目录 | JavaGuide 面试突击版</title>",
  ) && legacyHomeHtml.includes('"@type":"ItemList"'),
  "/home.html 使用知识目录定位和 ItemList 结构化数据",
);

const home = load(indexHtml);
const catalog = load(legacyHomeHtml);
const itemList = catalog('script[type="application/ld+json"]')
  .toArray()
  .map((node) => JSON.parse(catalog(node).text()))
  .find((data) => data["@type"] === "ItemList");
const items = itemList?.itemListElement ?? [];
const listedPaths = new Set(items.map(({ url }) => new URL(url).pathname));
check(
  items.length > 0 &&
    items.length === listedPaths.size &&
    items.every(({ name, position }, index) => name && position === index + 1),
  "知识目录中的文章标题完整，链接无重复且序号连续",
);

const sections = ["后端开发", "编程语言", "计算机基础", "AI Agent"];
const headings = catalog("#markdown-content h2")
  .map((_, h) => catalog(h).text().trim())
  .get();
check(
  headings.length === sections.length &&
    sections.every((section, index) => headings[index] === section) &&
    !catalog("#markdown-content h3, #markdown-content details").length,
  "面试题目录只保留四个大标题，直接列出文章",
);
const nav = home(".vp-nav-links");
const navSections = nav
  .find('a[href^="/"]')
  .map((_, a) => a.attribs["aria-label"])
  .get();
check(
  !nav.find(".vp-dropdown").length &&
    JSON.stringify(navSections) === JSON.stringify(sections) &&
    nav.find('a[aria-label="后端开发"][href="/home.html"]').length === 1 &&
    nav.find('a[aria-label="编程语言"][href="/java/java-basis.html"]')
      .length === 1 &&
    nav.find('a[aria-label="计算机基础"][href^="/cs-basics/"]').length === 1 &&
    nav.find('a[aria-label="AI Agent"][href="/ai/"]').length === 1,
  "顶部四个栏目均为直达链接，编程语言不再下拉",
);
const catalogPaths = catalog("#markdown-content h2 + ul > li > a")
  .map((_, a) => a.attribs.href)
  .get();
check(
  JSON.stringify(catalogPaths) === JSON.stringify([...listedPaths]) &&
    catalogPaths.every((url) =>
      sitemapXml.includes(`https://interview.javaguide.cn${url}`),
    ),
  "目录文章顺序与结构化数据一致，且均收录于站点地图",
);
const backendGroups = [
  ["数据库和缓存", "/database/"],
  ["系统设计", "/system-design/"],
  ["高性能", "/high-performance/"],
  ["高可用", "/high-availability/"],
  ["分布式系统", "/distributed-system/"],
  ["测开", "/other/"],
];
const sidebarGroupMatches = (group, name, paths) => {
  const links = group
    .find("a[href]")
    .map((_, a) => a.attribs.href)
    .get();
  return (
    paths.length > 0 &&
    group.find(".vp-sidebar-title").text().trim() === name &&
    JSON.stringify(links) === JSON.stringify(paths)
  );
};
const catalogGroups = catalog(".vp-sidebar-group");
check(
  backendGroups.every(([name, prefix], index) =>
    sidebarGroupMatches(
      catalogGroups.eq(index),
      name,
      catalogPaths.filter((url) => url.startsWith(prefix)),
    ),
  ),
  "后端侧栏按原有六个分类展开，组内文章与面试题目录一致",
);
const languages = ["Java", "Go", "Python"];
const languageGroups = languages.map((name) => ({
  name,
  paths: catalogPaths.filter((url) =>
    url.startsWith(`/${name.toLowerCase()}/`),
  ),
}));
for (const { name, paths } of languageGroups) {
  check(
    name === "Java" ? paths.length > 0 : paths.length === 2,
    `${name} 文章数量符合目录配置`,
  );
  for (const url of paths) {
    const article = load(await readDistFile(url));
    const groups = article(".vp-sidebar-group");
    check(
      groups.length === languageGroups.length &&
        languageGroups.every((expected, index) =>
          sidebarGroupMatches(groups.eq(index), expected.name, expected.paths),
        ) &&
        article('.vp-sidebar a[href="/home.html"]').length === 1,
      `${url} 侧栏按 Java、Go、Python 分组且可返回总目录`,
    );
    if (name === "Java") continue;
    const questions = article("#markdown-content h3");
    check(
      questions.length > 0 &&
        questions
          .toArray()
          .every(
            (h) =>
              h.attribs.id &&
              article(h).find(".header-anchor").attr("href") ===
                `#${h.attribs.id}`,
          ) &&
        catalog(`#markdown-content a[href="${url}"]`)
          .text()
          .includes(`（${questions.length} 道）`),
      `${url} 的目录题数及题目锚点与正文一致`,
    );
  }
}

const aiGuide = load(await readDistFile("ai/index.html"));
const aiPages = new Map([["/ai/", aiGuide]]);
const aiQuestions = [];
for (const url of catalogPaths.filter((url) =>
  url.startsWith("/ai/interview-questions/"),
)) {
  const page = load(await readDistFile(url));
  aiPages.set(url, page);
  if (!url.endsWith("-interview-questions.html")) continue;

  const label = catalog(`#markdown-content a[href="${url}"]`).text();
  const questions = page("#markdown-content h3");
  aiQuestions.push(
    ...questions
      .map((_, h) =>
        page(h)
          .text()
          .normalize("NFKC")
          .toLowerCase()
          .replace(/^[★⭐]|\s+|\?$/gu, ""),
      )
      .get(),
  );
  check(
    questions.length > 0 &&
      label.endsWith(`（${questions.length} 道详解）`) &&
      aiGuide(`#markdown-content a[href="${url}"]`).text() === label &&
      questions
        .toArray()
        .every((h) => page(h).nextUntil("h2, h3").text().trim()),
    `${url} 的题数与总目录和 AI 指南一致，每题均有解答`,
  );
}
check(
  aiGuide("#markdown-content table tbody tr").length === 5 &&
    aiGuide("#markdown-content")
      .text()
      .includes(`共 ${aiQuestions.length} 道详解`),
  "AI 指南按五个专题列出面试题，详解数量与正文一致",
);
check(
  new Set(aiQuestions).size === aiQuestions.length,
  "AI 各专题没有重复的面试题标题",
);
for (const [url, page] of aiPages) {
  const links = page(
    '#markdown-content a[href^="/ai/interview-questions/"][href*="#"]',
  );
  check(
    links.toArray().every((link) => {
      const [path, hash] = link.attribs.href.split("#");
      const target = aiPages.get(path);
      return target?.(`[id="${decodeURIComponent(hash)}"]`).length === 1;
    }),
    `${url} 的站内面试题链接指向有效章节`,
  );
}
check(
  ["agent-invest", "interview-guide", "dsh-picks", "java-rpc-framework"].every(
    (id) =>
      home(`.project-card[href="https://cguide.cn/books/${id}/"] img`)
        .length === 1,
  ) && catalog(".cguide-banner").length === 1,
  "首页包含四个 CGuide 实战项目，知识目录只有一条横幅",
);

const redirectRules = redirects.trim().split(/\r?\n/u);
const feed = JSON.parse(await readDistFile("feed.json"));
const listings = [
  home,
  catalog,
  load(await readDistFile("interview-preparation/index.html")),
  load(await readDistFile("timeline/index.html")),
];
for (const slug of [
  "pdf-interview-javaguide",
  "interview-experience",
  "self-test-of-common-interview-questions",
]) {
  const source = `/interview-preparation/${slug}.html`;
  const oldUrl = `https://interview.javaguide.cn${source}`;
  const target = `https://javaguide.cn${source}`;
  const page = load(await readDistFile(source));
  const canonical = page('link[rel="canonical"]');
  const refresh = page('meta[http-equiv="refresh"]');
  check(
    redirectRules.includes(`${source} ${target} 301`),
    `${source} 配置了指向主站的 301 规则`,
  );
  check(
    canonical.length === 1 &&
      canonical.attr("href") === target &&
      refresh.length === 1 &&
      refresh.attr("content") === `0; url=${target}` &&
      page(`#markdown-content a[href="${target}"]`).length === 1,
    `${source} 的 canonical、自动跳转和手动链接指向同一篇主站文章`,
  );
  const oldLinks = `a[href="${source}"], a[href="${oldUrl}"]`;
  check(
    listings.every((listing) => !listing(oldLinks).length) &&
      !sitemapXml.includes(oldUrl) &&
      !feed.items.some(({ url }) => url === oldUrl),
    `${source} 未在首页、目录、时间轴、站点地图或订阅源中收录`,
  );
}
check(!redirects.includes("/home.html"), "保留面试题目录的独立地址");

const removed = "real-interview-experience/dachang/2025-alibaba-taotian-1.html";
check(
  !existsSync(path.join(distDir, removed)) &&
    !sitemapXml.includes(`https://interview.javaguide.cn/${removed}`) &&
    !sitemapXml.includes(
      "https://interview.javaguide.cn/real-interview-experience/2025-alibaba-taotian-1.html",
    ) &&
    !indexHtml.includes(removed) &&
    !legacyHomeHtml.includes(removed),
  `已移除的页面不再生成或收录于首页、目录和站点地图：${removed}`,
);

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

if (failures.length > 0) {
  throw new Error(`SEO verification failed with ${failures.length} issue(s).`);
}

console.log("SEO verification passed.");
