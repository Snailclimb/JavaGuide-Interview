<template>
  <div class="project-banner">
    <strong class="project-title">
      <svg width="24" height="24" aria-hidden="true">
        <use :href="`${icons}#mark`" />
      </svg>
      跟小 G 一起学 AI 全栈开发
    </strong>
    <span class="project-intro">
      <span>学 AI 编程、做实战项目，</span
      ><span>从零开发并上线自己的产品。</span>
    </span>
    <div class="project-books">
      <a
        v-for="project in projects"
        :key="project.id"
        class="project-book no-external-link-icon"
        :href="`https://cguide.cn/books/${project.id}/`"
        :title="project.title"
        target="_blank"
        rel="noopener noreferrer"
      >
        <img
          :src="project.cover"
          :alt="project.title"
          width="384"
          height="524"
          decoding="async"
          no-view
        />
      </a>
    </div>
    <a
      class="project-action no-external-link-icon"
      :href="href"
      target="_blank"
      rel="noopener noreferrer"
    >
      了解 CGuide
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3.5 12h16m-6-6 6 6-6 6" />
      </svg>
    </a>
  </div>
</template>

<script setup lang="ts">
import icons from "../../images/projects/cguide/services.svg?no-inline";
import { projects } from "./cguideProjectData";

defineProps<{ href: string }>();
</script>

<style scoped lang="scss">
.project-banner {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 43%;
  align-items: center;
  gap: 8px 16px;
  padding: 19px 24px;
  border: 1px solid #c8dfef;
  border-radius: 13px;
  background: linear-gradient(107deg, #f5faff, #e1f0fd);
  color: #193954;
  font-size: 14px;

  &::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: inherit;
    background: url("../../images/projects/cguide/shelf-landscape.webp") right
      bottom / auto 114% no-repeat;
    mask-image: linear-gradient(90deg, transparent 32%, black 90%);
    mix-blend-mode: luminosity;
    opacity: 0.19;
  }

  [data-theme="dark"] & {
    border-color: #394e63;
    background: linear-gradient(107deg, #202933, #23384a);
    color: #e5f1fc;

    &::before {
      opacity: 0.1;
    }
  }
}

.project-title,
.project-action {
  display: flex;
  align-items: center;
  gap: 9px;

  svg {
    flex: none;
  }
}

.project-title {
  color: inherit;
  font-size: clamp(17px, 2.8cqi, 22px);
  font-weight: 650;
  line-height: 1.4;
  text-wrap: balance;
}

.project-intro {
  color: color-mix(in srgb, currentColor 83%, transparent);
  line-height: 1.6;

  span {
    display: inline-block;
  }
}

.project-books {
  position: relative;
  z-index: 1;
  grid-column: 2;
  grid-row: 1 / 4;
  display: flex;
  justify-content: center;
}

.project-book {
  display: block;
  width: 25%;
  max-width: 88px;
  border-radius: 4px;

  img {
    display: block;
    width: 100%;
    height: auto;
    margin: 0;
    filter: drop-shadow(2px 5px 4px #10234826);
  }

  @media (prefers-reduced-motion: no-preference) {
    img {
      transition: transform 0.18s ease;
    }

    &:is(:hover, :focus-visible) img {
      transform: translateY(-4px);
    }
  }
}

.project-action {
  justify-self: start;
  min-height: 30px;
  font-weight: 650;
  color: #125985;

  // 保留横幅原来的点击范围，封面各自链接到项目教程。
  &::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: 13px;
  }

  [data-theme="dark"] & {
    color: #a6d6f5;
  }

  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:is(:hover, :focus-visible) {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
}

.project-banner a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

@container (max-width: 680px) {
  .project-banner {
    grid-template-columns: minmax(0, 1fr) 40%;
    padding: 16px 18px;
  }

  .project-intro {
    font-size: 13px;
  }

  .project-title svg {
    width: 21px;
    height: 21px;
  }
}

@container (max-width: 565px) {
  .project-banner {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    padding: 14px 12px 10px;
    text-align: center;

    &::before {
      background-size: 100% auto;
    }
  }

  .project-title {
    font-size: clamp(15px, 5cqi, 18px);
    gap: 6px;
  }

  .project-books {
    grid-area: auto;
    width: min(100%, 246px);
  }

  .project-action {
    justify-self: center;
  }
}
</style>
