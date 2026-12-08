<script setup lang="ts">
// The Focus mode switch of every page with the page frame. It is drawn twice: in a row above "On this page" in the
// outline column (from 1280px) and in a strip under the "On this page" bar (below 1280px). CSS shows one of the two.
import { useData } from "vitepress";
import { computed } from "vue";
import { hasPageFrame } from "../../../src/page-frame";
import { focusMode, setFocusMode } from "./focus-mode";

defineProps<{ placement: "aside" | "strip" }>();

const { page, frontmatter } = useData();

// The frame rule decides, so a page added later offers the switch without saying so in its frontmatter.
const shown = computed(() => hasPageFrame({ layout: frontmatter.value.layout, isNotFound: page.value.isNotFound }));

function toggle(): void {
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
