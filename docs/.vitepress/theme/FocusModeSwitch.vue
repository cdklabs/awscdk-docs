<script setup lang="ts">
// The Focus mode switch of a type page. It is drawn twice: in a row above "On this page" in the outline column (from
// 1280px) and in a strip under the "On this page" bar (below 1280px). CSS shows one of the two.
import { useData } from "vitepress";
import { computed } from "vue";
import { focusMode, setFocusMode } from "./focus-mode";

defineProps<{ placement: "aside" | "strip" }>();

const { page } = useData();
// Type pages offer the switch. While focus mode is on, every page shows it, so a link to another page never leaves the
// reader without a way back.
const shown = computed(() => page.value.frontmatter?.typeHeader === true || focusMode.value);
</script>

<template>
  <div v-if="shown" class="focus-mode-row" :class="`focus-mode-${placement}`">
    <button
      type="button"
      class="focus-mode-switch"
      role="switch"
      :aria-checked="focusMode"
      @click="setFocusMode(!focusMode)"
    >
      <span class="focus-mode-track" aria-hidden="true"><span class="focus-mode-thumb" /></span>
      <span class="focus-mode-label">Focus mode</span>
    </button>
  </div>
</template>
