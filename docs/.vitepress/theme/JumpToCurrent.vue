<script setup lang="ts">
// "Locate current page" asks the API sidebar to reveal the active entry or flash it when already visible. When
// the page is not in the showing Explorer view and Packages has a row for it, the sidebar switches to Packages
// first, and a visually hidden live line says so.
import { computed, onMounted, ref } from "vue";
import { useData, useRoute } from "vitepress";
import { API_ROOT } from "../../../src/site-routes";
import { normalizePath } from "./api-sidebar";
import { explorerPreview, explorerView } from "./explorer-preview";
import { jumpToCurrentSwitchNote, requestJumpToCurrent } from "./sidebar-jump";

const route = useRoute();
const { site } = useData();

const mounted = ref(false);
const base = computed(() => site.value.base || "/");
const activePath = computed(() => normalizePath(route.path, base.value));
// The Related view lists the types around the page, not the page itself, so there is no row to locate.
const inRelated = computed(
  () => mounted.value && explorerPreview.value === "on" && explorerView.value === "related",
);
const show = computed(() => activePath.value.startsWith(API_ROOT.replace(/^\//, "")) && !inRelated.value);
// The live line is mounted on the client only, so the server render of every API page carries no extra node. The
// control unmounts while the filter is active, so a note left from before is cleared here: the line is in place,
// empty, before a press writes to it.
onMounted(() => {
  jumpToCurrentSwitchNote.value = "";
  mounted.value = true;
});
</script>

<template>
  <span v-if="show" class="sidebar-jump-current-root">
    <button type="button" class="sidebar-jump-current" @click="requestJumpToCurrent">
      <span class="glyph glyph-locate jump-to-current-glyph" aria-hidden="true" />
      <span class="sidebar-jump-current-text">Locate current page</span>
    </button>
    <span v-if="mounted" class="sidebar-jump-current-live" role="status" aria-live="polite">{{ jumpToCurrentSwitchNote }}</span>
  </span>
</template>

<style scoped>
.sidebar-jump-current-root {
  position: relative;
  display: inline-flex;
}

.sidebar-jump-current {
  display: flex;
  align-items: center;
  gap: 6px;
  /* 24px of hit area (WCAG 2.5.8), matching the 24px row the sidebar header
     reserves, so the header keeps one height whether this control renders or
     not. */
  min-height: 24px;
  padding: 3px 4px;
  border: none;
  background: none;
  font-size: 12px;
  line-height: 18px;
  color: var(--vp-c-text-2);
  cursor: pointer;
  border-radius: 4px;
  transition: color 0.2s;
}

.sidebar-jump-current:hover,
.sidebar-jump-current:focus-visible {
  color: var(--vp-c-brand-1);
}

.sidebar-jump-current:focus-visible {
  outline: 1px solid var(--vp-c-brand-1);
  outline-offset: 1px;
}

/* Polite live line read by a screen reader, never painted. */
.sidebar-jump-current-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.jump-to-current-glyph {
  width: 12px;
  height: 12px;
}
</style>
