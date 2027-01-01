import { createRequire } from "node:module";
import { viteBundler } from "@vuepress/bundler-vite";
import { defineUserConfig } from "vuepress";
import { getArticleImageSize } from "./articleImageSizes.js";
import theme from "./theme.js";

const require = createRequire(import.meta.url);
// pnpm 将图表插件安装在主题的依赖目录中。
const themeRequire = createRequire(require.resolve("vuepress-theme-hope"));
const mermaidComponentPath = themeRequire.resolve(
  "@vuepress/plugin-markdown-chart/client/components/Mermaid.js",
);

export default defineUserConfig({
  dest: "./dist",

  title: "JavaGuide 面试突击版",
  description:
    "JavaGuide 面试突击版按后端开发、编程语言、计算机基础、AI Agent 四个方向整理高频面试题，结合 Java、Go、Python 代码、图解和项目追问，帮助校招和社招读者复习。",
  lang: "zh-CN",

  head: [
    // meta
    ["meta", { name: "robots", content: "all" }],
    ["meta", { name: "author", content: "Guide" }],
    ["meta", { name: "apple-mobile-web-app-capable", content: "yes" }],
    // 添加百度统计 - 异步加载避免阻塞渲染
    [
      "script",
      { defer: true },
      `var _hmt = _hmt || [];
        (function() {
          var hm = document.createElement("script");
          hm.src = "https://hm.baidu.com/hm.js?e1bad04c60516dda715993552ed7ebb1";
          hm.async = true;
          var s = document.getElementsByTagName("script")[0]; 
          s.parentNode.insertBefore(hm, s);
        })();`,
    ],
  ],

  bundler: viteBundler({
    viteOptions: {
      resolve: {
        alias: {
          "@vuepress/plugin-markdown-chart/client/components/Mermaid.js":
            mermaidComponentPath,
        },
      },
      css: {
        preprocessorOptions: {
          scss: {
            silenceDeprecations: ["if-function"],
          },
        },
      },
    },
  }),

  theme,

  // 提前给长文配图占位，避免从专题页跳到某一题后被图片加载挤走。
  extendsMarkdown(md) {
    const image = md.renderer.rules.image!;
    md.renderer.rules.image = (tokens, index, options, env, renderer) => {
      const token = tokens[index];
      if (!token.attrGet("width") && !token.attrGet("height")) {
        const size = getArticleImageSize(
          env?.filePath,
          token.attrGet("src") ?? "",
        );
        if (size) {
          token.attrJoin("class", "article-figure");
          token.attrSet("width", String(size[0]));
          token.attrSet("height", String(size[1]));
        }
      }
      return image(tokens, index, options, env, renderer);
    };
  },

  pagePatterns: [
    "**/*.md",
    "!**/*.snippet.md",
    "!**/TODO.md",
    "!.vuepress",
    "!node_modules",
  ],

  shouldPrefetch: false,
  shouldPreload: false,
});
