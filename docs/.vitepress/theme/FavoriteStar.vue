<!--
  Star/unstar toggle for API pages. An icon-only button with hover text that
  teleports into the `type-action-fav` mount point of the header row under
  the page's title, so the star sits with the page's other actions. Every
  page with the page frame has that row in its served HTML. The star renders
  nothing until that mount point resolves, so it never paints above the title
  and then jumps. State is read in onMounted so the SSG-rendered markup never
  mismatches hydration.
-->
<script setup lang="ts">
import { onContentUpdated, useData, useRoute } from "vitepress";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { favoritesStore, apiPathFrom } from "./favorites";

const route = useRoute();
const { page } = useData();

const mounted = ref(false);
const starred = ref(false);
// The mount point the star teleports into. Re-resolved on every content
// update: SPA navigation replaces the rendered page and its elements.
const rowTarget = ref<HTMLElement | null>(null);

// `route.path` carries the site base.
const pagePath = computed(() => apiPathFrom(route.path));
const isApiPage = computed(() => pagePath.value !== undefined);

function refresh(): void {
  const path = pagePath.value;
  starred.value = path !== undefined && favoritesStore().isFavorite(path);
}

function resolveTarget(): void {
  if (typeof document === "undefined") {
    rowTarget.value = null;
    return;
  }
  rowTarget.value = document.querySelector<HTMLElement>(
    ".vp-doc .type-header-row .type-action-fav"
  );
}
onContentUpdated(resolveTarget);

let unsubscribe: (() => void) | undefined;
onMounted(() => {
  mounted.value = true;
  refresh();
  resolveTarget();
  unsubscribe = favoritesStore().subscribe(refresh);
});
onUnmounted(() => unsubscribe?.());
watch(pagePath, refresh);

const hoverText = computed(() =>
  starred.value ? "Remove from favorites" : "Add to favorites"
);

function toggle(): void {
  const path = pagePath.value;
  if (path === undefined) {
    return;
  }
  const result = favoritesStore().toggle({
    path,
    title: page.value.title || path,
  });
  starred.value = result.favorited;
}
</script>

<template>
  <Teleport v-if="mounted && isApiPage && rowTarget" :to="rowTarget">
    <span class="favorite-star in-row">
      <button
        type="button"
        class="favorite-star-button"
        :class="{ starred }"
        :aria-pressed="starred"
        :aria-label="hoverText"
        :title="hoverText"
        @click="toggle"
      >
        <span class="favorite-star-icon" aria-hidden="true">{{
          starred ? "★" : "☆"
        }}</span>
      </button>
    </span>
  </Teleport>
</template>
