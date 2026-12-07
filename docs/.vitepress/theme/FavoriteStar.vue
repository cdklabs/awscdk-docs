<!--
  Star/unstar toggle for API pages. An icon-only button with hover text that
  teleports into the `type-action-fav` mount point of the docgen-emitted chip
  row, so the star sits with the page's other actions. Every type page and
  every module or package overview has that row; a page without one keeps the
  standalone doc-before placement. A page whose frontmatter says it has a chip row renders
  nothing until that mount point resolves, so the star never paints in a
  fallback placement and then jumps. State is read in onMounted so the
  SSG-rendered markup never mismatches hydration.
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
// Whether the star sits in the chip row, which styles it as a pill.
const inRow = computed(() => rowTarget.value !== null);
// Whether THIS page has a chip row at all, known from frontmatter at
// server-render time. The mount point can only be queried in the browser, so
// without this the star would paint in its fallback placement and then move.
const hasRow = computed(() => page.value.frontmatter?.typeHeader === true);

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
  <Teleport
    v-if="mounted && isApiPage && (inRow || !hasRow)"
    :to="rowTarget ?? 'body'"
    :disabled="!rowTarget"
  >
    <span
      class="favorite-star"
      :class="inRow ? 'in-row' : 'standalone'"
    >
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
