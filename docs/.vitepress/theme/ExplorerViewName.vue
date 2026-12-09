<script setup lang="ts">
// The name of the selected view, in a row at the top of the drawer's list column below 960px (CSS hides it from
// 960px up, where the rail's tooltips name the buttons). A touch screen cannot hover, so this row is where the
// drawer says which view the list shows. The Favorites view has its own heading, `Favorites (N)`, which names it, so
// the row is left out there. Like that heading it is an <h2>, so a reader who moves by heading finds the list's
// name in every view.
import { useRoute } from "vitepress";
import { computed, onMounted, ref } from "vue";
import { API_ROOT } from "../../../src/site-routes";
import { DEFAULT_EXPLORER_VIEW, EXPLORER_VIEWS, explorerPreview, explorerView } from "./explorer-preview";

// An unknown view reads as the default one, which is what the sidebar shows for it.
const label = computed(
  () =>
    (
      EXPLORER_VIEWS.find((view) => view.value === explorerView.value) ??
      EXPLORER_VIEWS.find((view) => view.value === DEFAULT_EXPLORER_VIEW)!
    ).label,
);

const route = useRoute();
const mounted = ref(false);
const enabled = computed(
  () =>
    mounted.value &&
    explorerPreview.value === "on" &&
    explorerView.value !== "favorites" &&
    route.path.includes(API_ROOT),
);

onMounted(() => {
  mounted.value = true;
});
</script>

<template>
  <h2 v-if="enabled" class="explorer-view-name">{{ label }}</h2>
</template>
