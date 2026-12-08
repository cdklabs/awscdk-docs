<script setup lang="ts">
// The Focus mode switch of a page with a chip row (type pages and module and package overviews). It is drawn
// twice: in a row above "On this page" in the outline column (from 1280px) and in a strip under the "On this
// page" bar (below 1280px). CSS shows one of the two.
import { useData } from "vitepress";
import { computed, ref, watch } from "vue";
import { focusMode, setFocusMode } from "./focus-mode";

defineProps<{ placement: "aside" | "strip" }>();

const { page } = useData();

// Pressed on this page: the switch stays until the route changes, so turning focus mode off on a page with no chip row
// keeps the control, its focus and its "off" state in place.
const pressedHere = ref(false);
watch(
  () => page.value.relativePath,
  () => {
    pressedHere.value = false;
  },
);

// Pages with a chip row (`typeHeader`: type pages and module and package overviews) offer the switch. While
// focus mode is on, every doc page shows it, so a link to another page never leaves the reader without a way back.
const shown = computed(() => page.value.frontmatter?.typeHeader === true || focusMode.value || pressedHere.value);

function toggle(): void {
  pressedHere.value = true;
  setFocusMode(!focusMode.value);
}
</script>

<template>
  <div v-if="shown" class="focus-mode-row" :class="`focus-mode-${placement}`">
    <button type="button" class="focus-mode-switch" role="switch" :aria-checked="focusMode" @click="toggle">
      <span class="focus-mode-track" aria-hidden="true"><span class="focus-mode-thumb" /></span>
      <span class="focus-mode-label">Focus mode</span>
    </button>
  </div>
</template>
