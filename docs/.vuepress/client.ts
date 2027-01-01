import { definePhotoSwipeConfig } from "@vuepress/plugin-photo-swipe/client";
import { defineClientConfig } from "vuepress/client";
import { defineAsyncComponent, h } from "vue";
import CGuideBanner from "./components/CGuideBanner.vue";
import LayoutToggle from "./components/LayoutToggle.vue";

// PhotoSwipe 会忽略打开动画期间的关闭请求，快速缩放还可能打断动画。
definePhotoSwipeConfig({ showAnimationDuration: 0 });

const CHUNK_LOAD_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

const getCurrentLocation = (): string =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

export default defineClientConfig({
  enhance({ app, router }) {
    app.component("CGuideBanner", CGuideBanner);
    app.component(
      "CGuideProjects",
      defineAsyncComponent(() => import("./components/CGuideProjects.vue")),
    );

    router.onError((error, to) => {
      if (typeof window === "undefined") return;

      const message = error instanceof Error ? error.message : String(error);
      if (!CHUNK_LOAD_ERROR_PATTERN.test(message)) return;

      const target = to?.fullPath || getCurrentLocation();
      const reloadKey = `javaguide-interview:chunk-reload:${target}`;

      if (window.sessionStorage.getItem(reloadKey) === "1") return;

      window.sessionStorage.setItem(reloadKey, "1");
      window.location.assign(target);
    });

    router.afterEach((to) => {
      if (typeof window === "undefined") return;
      window.sessionStorage.removeItem(
        `javaguide-interview:chunk-reload:${to.fullPath}`,
      );
    });
  },
  rootComponents: [() => h(LayoutToggle)],
});
