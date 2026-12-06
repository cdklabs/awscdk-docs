<script setup lang="ts">
// "Locate current page" asks the API sidebar to reveal the active entry or flash it when already visible. It is
// always live: when the page is not in the showing Explorer view the sidebar switches to Packages first, and a
// visually hidden live line says so. When Packages has no row for the page either, or its list did not load, the
// page stays where it is, the line says why, and the same words show under the control, since nothing else on
// screen changes. They show while the control has focus or after a press (a pointer press may not focus it), and
// Escape, a press elsewhere or leaving the control hides them.
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useData, useRoute } from "vitepress";
import { API_ROOT } from "../../../src/site-routes";
import { normalizePath } from "./api-sidebar";
import { swallowEscapeRelease } from "./escape-release";
import { jumpToCurrentSwitchNote, requestJumpToCurrent, SHOWN_IN_PACKAGES } from "./sidebar-jump";

const route = useRoute();
const { site } = useData();

const base = computed(() => site.value.base || "/");
const activePath = computed(() => normalizePath(route.path, base.value));
const show = computed(() => activePath.value.startsWith(API_ROOT.replace(/^\//, "")));
// The live line is mounted on the client only, so the server render of every API page carries no extra node. The
// control unmounts while the filter is active, so a note left from before is cleared here: the line is in place,
// empty, before a press writes to it.
const mounted = ref(false);
onMounted(() => {
  jumpToCurrentSwitchNote.value = "";
  mounted.value = true;
  document.addEventListener("pointerdown", onDocumentPointerDown);
  document.addEventListener("keydown", onDocumentKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  document.removeEventListener("keydown", onDocumentKeydown);
});
// A switch to Packages shows itself (the rail and the Views button change); only a page that stays needs words.
const stayed = computed(() => jumpToCurrentSwitchNote.value !== "" && jumpToCurrentSwitchNote.value !== SHOWN_IN_PACKAGES);
const focused = ref(false);
const pressed = ref(false);
const rootEl = ref<HTMLElement | null>(null);
const noteShown = computed(() => stayed.value && (focused.value || pressed.value));

function press(): void {
  pressed.value = true;
  requestJumpToCurrent();
}

function onBlur(): void {
  focused.value = false;
  pressed.value = false;
}

// Escape hides the note wherever focus is, before anything else hears it; in the drawer the release would also
// close the drawer.
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !noteShown.value) return;
  jumpToCurrentSwitchNote.value = "";
  pressed.value = false;
  event.stopPropagation();
  swallowEscapeRelease();
}

// A press anywhere outside the control hides the note.
function onDocumentPointerDown(event: PointerEvent): void {
  if (!pressed.value) return;
  const target = event.target as Node | null;
  if (rootEl.value && target && rootEl.value.contains(target)) return;
  pressed.value = false;
}
</script>

<template>
  <span v-if="show" ref="rootEl" class="sidebar-jump-current-root">
    <button
      type="button"
      class="sidebar-jump-current"
      @click="press"
      @focus="focused = true"
      @blur="onBlur"
    >
      <span class="glyph glyph-locate jump-to-current-glyph" aria-hidden="true" />
      <span class="sidebar-jump-current-text">Locate current page</span>
    </button>
    <span v-if="mounted" class="sidebar-jump-current-live" role="status" aria-live="polite">{{ jumpToCurrentSwitchNote }}</span>
    <!-- The same words, painted; hidden from assistive tech, which hears the live line. -->
    <span v-if="noteShown" class="sidebar-jump-current-note" aria-hidden="true">{{ jumpToCurrentSwitchNote }}</span>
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

/* Right-aligned under the control with a 4px gap, over the sidebar content, as a short note. */
.sidebar-jump-current-note {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 3;
  /* 3px 7px plus the 1px border: in forced colors, where backgrounds and shadows are dropped, the border draws the
     outline in the system text color. */
  padding: 3px 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  background-color: var(--vp-c-text-1);
  color: var(--vp-c-bg);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0, 7, 22, 0.22);
}

.jump-to-current-glyph {
  width: 12px;
  height: 12px;
}
</style>
