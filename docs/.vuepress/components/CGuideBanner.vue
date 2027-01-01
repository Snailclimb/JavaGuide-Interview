<template>
  <aside
    class="cguide-banner"
    :aria-label="showProjects ? 'CGuide 实战项目' : 'CGuide 六项服务'"
    data-docsearch-ignore
  >
    <CGuideProjectBanner v-if="showProjects" :href="aboutUrl" />
    <div v-else class="banner-panel">
      <a
        class="banner-intro no-external-link-icon"
        :href="aboutUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span class="brand">
          <svg width="23" height="23" aria-hidden="true">
            <use :href="`${icons}#mark`" />
          </svg>
          CGuide
        </span>
        <span class="tagline"><span>AI 时代的</span>程序员成长指南</span>
        <span class="intro-action">
          了解 CGuide
          <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 12h16m-6-6 6 6-6 6" />
          </svg>
        </span>
      </a>
      <div class="services">
        <a
          v-for="service in services"
          :key="service.icon"
          class="service no-external-link-icon"
          :href="service.link"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg class="service-icon" width="27" height="27" aria-hidden="true">
            <use :href="`${icons}#${service.icon}`" />
          </svg>
          <strong>{{ service.title }}</strong>
          <span>{{ service.description }}</span>
        </a>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePageData } from "vuepress/client";
import CGuideProjectBanner from "./CGuideProjectBanner.vue";
import { projectBannerPages } from "./cguideProjectData";
// 外部 SVG 的 <use> 需要可引用的文件地址。
import icons from "../../images/projects/cguide/services.svg?no-inline";

const page = usePageData();
const showProjects = computed(() => projectBannerPages.has(page.value.path));

const aboutUrl = "https://javaguide.cn/about-the-author/cguide.html";
const booksUrl = "https://cguide.cn/books/";
const services = [
  {
    icon: "project",
    title: "AI 全栈开发",
    description: "用 AI 开发并上线自己的产品",
    link: `${booksUrl}dsh-picks/`,
  },
  {
    icon: "bot",
    title: "AI 应用开发",
    description: "大模型、RAG、Agent、MCP、Skills",
    link: `${booksUrl}interview-guide/`,
  },
  {
    icon: "folder",
    title: "实战项目",
    description: "AI 模拟面试、多 Agent 股票分析、RPC",
    link: booksUrl,
  },
  {
    icon: "infra",
    title: "后端技术",
    description: "Java、数据库、分布式与系统设计",
    link: `${booksUrl}backend-system-design/`,
  },
  {
    icon: "journal",
    title: "小 G 手记",
    description: "独立开发、做产品与职业成长",
    link: "https://cguide.cn/notes/",
  },
  {
    icon: "chat",
    title: "求职指导",
    description: "小 G 亲自改简历、一对一答疑",
    link: `${aboutUrl}#简历修改`,
  },
];
</script>

<style scoped lang="scss">
.cguide-banner {
  --service-title: #17342f;
  --service-hover: #10765f;
  --service-divider: #e8e1d2;
  container-type: inline-size;
  margin-block: 1.25rem;
  font:
    400 13px/1.5 -apple-system,
    "PingFang SC",
    "Microsoft YaHei",
    system-ui,
    sans-serif;
  text-align: start;
  letter-spacing: normal;

  [data-theme="dark"] & {
    --service-title: #f6f1de;
    --service-hover: #9ee6cf;
    --service-divider: #39504b;
  }

  a {
    text-decoration: none;
    &:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -3px;
    }
  }

  @media print {
    display: none;
  }
}

.banner-panel {
  display: flex;
  overflow: hidden;
  border: 1px solid #e8ddc5;
  border-radius: 14px;
  background: #fffbf2;
  color: #4b5d53;

  [data-theme="dark"] & {
    border-color: #39504b;
    background: #1c2c2a;
    color: #c4d4cc;
  }
}

.banner-intro {
  position: relative;
  isolation: isolate;
  display: flex;
  flex: 0 0 26%;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  box-sizing: border-box;
  padding: 20px 23px 14px;
  background: #124d42;
  color: #fffbf2;

  &::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    background: url("../../images/projects/cguide/shelf-landscape.webp") 70%
      100% / auto 110% no-repeat;
    mix-blend-mode: luminosity;
    opacity: 0.22;
    mask-image: linear-gradient(150deg, #0001, #0003 55%, #000 95%);
  }

  &:is(:hover, :focus-visible) .intro-action {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
}

.brand,
.intro-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.brand {
  font:
    800 21px/1 "Avenir Next",
    Arial,
    sans-serif;
  letter-spacing: -0.7px;

  svg {
    border-radius: 4px;
    box-shadow: 0 0 0 1px #fff3;
  }
}

.tagline {
  margin: 16px 0 15px;
  font:
    800 clamp(17px, 2.75cqi, 24px) / 1.38 "Songti SC",
    "STSong",
    serif;
  letter-spacing: 0.025em;

  span {
    display: block;
    color: #ffdc91;
  }
}

.intro-action {
  gap: 8px;
  min-height: 36px;
  color: #ffe19f;
  font-weight: 600;
  font-size: 15px;

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
}

.services {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;
  min-width: 0;
  padding: 7px 14px 7px 22px;
}

.service {
  display: grid;
  grid-template-columns: auto 1fr;
  align-content: center;
  gap: 3px 10px;
  padding-block: 12px;
  color: inherit;
  font: inherit;

  &:nth-child(n + 3) {
    border-top: 1px solid var(--service-divider);
  }

  strong {
    color: var(--service-title);
    font-size: 16px;
    font-weight: 650;
    line-height: 1.35;
  }

  &:is(:hover, :focus-visible) strong {
    color: var(--service-hover);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
}

.service-icon {
  grid-row: span 2;
  margin-top: 4px;
  fill: #bce4d5;
  stroke: #155045;
  stroke-width: 2.35;
  stroke-linejoin: round;
  stroke-linecap: round;
  overflow: visible;
}

@container (max-width: 810px) {
  .banner-intro {
    flex-basis: 25%;
    padding-inline: 14px;
  }
  .services {
    padding-inline: 12px;
    column-gap: 10px;
  }
  .service {
    column-gap: 8px;
  }
  .service-icon {
    width: 23px;
    height: 23px;
  }
}

@container (max-width: 745px) {
  .banner-panel {
    display: block;
  }
  .banner-intro {
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    padding: 12px 16px;
    gap: 12px;
  }
  .tagline {
    margin: 0;
    font-size: 18px;

    span {
      display: inline;
    }
  }
  .intro-action {
    margin-inline-start: auto;
  }
  .service {
    padding-block: 11px;
  }
}

@container (max-width: 560px) {
  .tagline {
    display: none;
  }
  .service {
    align-content: start;
    align-items: center;
    gap: 5px;
    font-size: 12px;

    strong {
      font-size: 15px;
    }

    span {
      grid-column: 1 / -1;
    }
  }
  .service-icon {
    grid-row: auto;
    width: 21px;
    height: 21px;
    margin: 0;
  }
}
</style>
