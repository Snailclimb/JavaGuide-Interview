# JavaGuide 面试突击版 SEO 部署清单

这份清单用于每次发布 `interview.javaguide.cn` 后检查抓取、索引、站内搜索和 IndexNow 提交流程。

## 构建

- 普通构建：`pnpm docs:build`
- 清理缓存后构建：`pnpm docs:build:clean`
- 构建产物目录：`dist`

## 静态部署

- HTML、XML、JSON、RSS、robots 等非 `assets/` 文件跟随新版本删除。
- `dist/assets/` 只增量覆盖，旧 hash 资源保留一段时间，避免旧 HTML 或 CDN 缓存引用的 chunk 变成 404。
- Google/Bing 验证文件和 IndexNow key 文件部署后重新放回站点根目录。
- CDN 优先刷新 `/`、`/home.html`、旧 PDF 地址、`/sitemap.xml`、`/robots.txt`、`/atom.xml`、`/rss.xml`、`/feed.json` 和本次变更页面。
- 在源站或 CDN 配置旧 PDF 地址 → 主站新地址的永久跳转。仓库中的 `_redirects` 可直接用于支持该格式的平台；其他平台按同样映射配置 301。
- `/` 是品牌落地页，`/home.html` 是 Java 后端面试题知识目录；两个页面都长期保留并使用各自的 canonical。
- 已永久删除且没有替代内容的页面返回 404 或 410，不要统一跳转到首页。

## 搜索索引

前端 DocSearch 只使用 Search-Only API Key：

```bash
DOCSEARCH_APP_ID=你的 Algolia App ID \
DOCSEARCH_API_KEY=你的 Search-Only API Key \
DOCSEARCH_INDEX_NAME=javaguide-interview \
pnpm docs:build
```

写入索引使用 Admin API Key，并且只放在本地环境变量或 CI Secret：

```bash
pnpm docs:build

DOCSEARCH_APP_ID=你的 Algolia App ID \
DOCSEARCH_ADMIN_API_KEY=你的 Admin API Key \
DOCSEARCH_INDEX_NAME=javaguide-interview \
DOCSEARCH_SOURCE_DIR=dist \
pnpm docsearch:index
```

## IndexNow

准备一个随机 key，并把同名 `.txt` 文件部署到站点根目录：

```bash
node -e "console.log(crypto.randomUUID())"
```

提交少量变更页面：

```bash
INDEXNOW_KEY=你的 IndexNow Key pnpm indexnow:submit / /home.html
```

大范围更新后提交 sitemap 内所有 URL：

```bash
INDEXNOW_KEY=你的 IndexNow Key pnpm indexnow:submit --sitemap
```

## 发布后验证

```bash
curl -I https://interview.javaguide.cn/
curl -I https://interview.javaguide.cn/home.html
curl -I https://interview.javaguide.cn/interview-preparation/pdf-interview-javaguide.html
curl -s https://interview.javaguide.cn/robots.txt
curl -s https://interview.javaguide.cn/sitemap.xml | head
```

本地抽查 sitemap 频率：

```bash
node - <<'NODE'
const fs = require("fs");
const xml = fs.readFileSync("dist/sitemap.xml", "utf8");
const counts = {};
for (const m of xml.matchAll(/<changefreq>(.*?)<\/changefreq>/g)) {
  counts[m[1]] = (counts[m[1]] || 0) + 1;
}
console.log(counts);
NODE
```

重点确认：

- `robots.txt` 包含 `Sitemap: https://interview.javaguide.cn/sitemap.xml`。
- sitemap 中没有 `TODO.md`、snippet、内部草稿页面。
- 根首页和 `/home.html` 都是 `weekly`，旧 PDF 地址不出现在 sitemap 中。
- `/` 和 `/home.html` 分别使用自己的 canonical；旧 PDF 地址以 301 跳转到主站新页面。
- 重点页面包含标题、描述、canonical、Open Graph 和 JSON-LD。
- `pnpm seo:verify` 校验通过。
- DocSearch 能搜到最新页面。
- Bing Webmaster Tools 和 Google Search Console 能正常抓取。
