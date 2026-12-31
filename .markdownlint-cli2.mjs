export default {
  config: {
    default: true,
    MD003: {
      style: "atx",
    },
    MD004: {
      style: "dash",
    },
    MD010: false,
    MD013: false,
    // VuePress 文章需要用内联 HTML 控制图片尺寸和居中布局。
    MD033: false,
    MD024: {
      allow_different_nesting: true,
    },
    MD035: {
      style: "---",
    },
    MD036: false,
    MD040: false,
    MD045: false,
    MD046: false,
  },
  ignores: [
    "**/node_modules/**",
    // 旧版 Docsify 封面，不参与当前 VuePress 内容构建。
    "**/_coverpage.md",
    // markdown import demo
    "**/*.snippet.md",
  ],
};
