<script setup lang="ts">
// The Filter settings button beside the filter box, and the menu it opens: which rows the Explorer's Services,
// Framework and Packages lists show. A panel under the filter row from 960px up; below that a modal bottom sheet.
// Settings apply at once and persist (explorer-filter-settings.ts).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  changedSettings,
  closeFilterSettings,
  type ConstructsSetting,
  DEFAULT_FILTER_SETTINGS,
  filterSettings,
  filterSettingsMenu,
  type FilterSettings,
  initFilterSettings,
  openFilterSettings,
  setFilterSettings,
} from "./explorer-filter-settings";
import { swallowEscapeRelease } from "./escape-release";
import { explorerView } from "./explorer-preview";

const CONSTRUCTS: readonly { value: ConstructsSetting; label: string; sub: string }[] = [
  { value: "all", label: "Show all", sub: "Every L1 and L2 construct" },
  { value: "l2", label: "Show only L2s", sub: "Hides every L1 (Cfn) row" },
  { value: "l2-or-uncovered-l1", label: "Show L2s and L1s with no L2", sub: "Hides an L1 only when an L2 covers it" },
];
const ROWS: readonly { key: "deprecated" | "experimental" | "helperTypes"; label: string; sub: string }[] = [
  { key: "deprecated", label: "Show deprecated", sub: "Rows marked deprecated" },
  { key: "experimental", label: "Show experimental", sub: "Rows tagged Preview" },
  { key: "helperTypes", label: "Show helper types", sub: "Structs, interfaces, enums, property types" },
];

// Show helper types hides no row of the Related view, so its row is not in the menu while that view is open.
const rows = computed(() => ROWS.filter((row) => row.key !== "helperTypes" || explorerView.value !== "related"));

initFilterSettings();

const buttonEl = ref<HTMLButtonElement | null>(null);
const menuEl = ref<HTMLElement | null>(null);
const rootEl = ref<HTMLElement | null>(null);
const phone = ref(false);
const open = computed(() => filterSettingsMenu.value.open);
// Counts the settings the menu shows: a changed Show helper types has no row in the Related view, so it is not
// counted there.
const changed = computed(
  () =>
    changedSettings(filterSettings.value).filter((key) => key !== "helperTypes" || explorerView.value !== "related")
      .length,
);
const buttonName = computed(() => (changed.value > 0 ? `Filter settings, ${changed.value} changed` : "Filter settings"));
const menuId = "filter-settings-menu";
const titleId = "filter-settings-title";

function update(patch: Partial<FilterSettings>): void {
  setFilterSettings({ ...filterSettings.value, ...patch });
}

function reset(): void {
  if (changed.value > 0) setFilterSettings(DEFAULT_FILTER_SETTINGS);
}

function toggle(): void {
  if (open.value) close();
  else openFilterSettings(phone.value);
}

// Where focus was when the menu opened (the button, or the status line's hidden-matches button), to go back to.
let openedFrom: HTMLElement | null = null;

function close(returnFocus = true): void {
  closeFilterSettings();
  if (!returnFocus) return;
  const back = openedFrom;
  nextTick(() => (back?.isConnected ? back : buttonEl.value)?.focus());
}

function focusables(): HTMLElement[] {
  return [...(menuEl.value?.querySelectorAll<HTMLElement>("input, button") ?? [])].filter(
    (el) => !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked),
  );
}

function onMenuKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    // The drawer closes on the Escape release; this Escape is the sheet's alone.
    swallowEscapeRelease();
    close();
    return;
  }
  // The sheet is modal: Tab wraps inside it.
  if (event.key === "Tab" && phone.value) {
    const list = focusables();
    if (list.length === 0) return;
    const first = list[0];
    const last = list[list.length - 1];
    const from = document.activeElement;
    if (event.shiftKey && (from === first || from === menuEl.value)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && from === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value || phone.value) return;
  const target = event.target as Node | null;
  if (target && rootEl.value?.contains(target)) return;
  close(false);
}

// On desktop the panel covers the list, so it closes once keyboard focus leaves the button and the panel. A press on a
// part of the panel that takes no focus focuses the panel itself (tabindex="-1"), so it stays open.
function onFocusOut(event: FocusEvent): void {
  if (!open.value || phone.value) return;
  const next = event.relatedTarget as Node | null;
  if (!next || rootEl.value?.contains(next)) return;
  close(false);
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (open.value && event.key === "Escape" && document.activeElement === buttonEl.value) close();
}

// Behind the sheet the sidebar drawer is inert, so focus and the accessibility tree stay in the sheet.
function setDrawerInert(inert: boolean): void {
  const drawer = document.querySelector<HTMLElement>(".VPSidebar");
  if (drawer) drawer.inert = inert;
}

watch(
  () => [open.value, phone.value] as const,
  ([isOpen, isPhone], previous) => {
    setDrawerInert(isOpen && isPhone);
    if (!isOpen || previous?.[0]) return;
    openedFrom = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!filterSettingsMenu.value.focusInside && !isPhone) return;
    nextTick(() => {
      const selected = menuEl.value?.querySelector<HTMLElement>('input[type="radio"]:checked');
      (selected ?? focusables()[0])?.focus();
    });
  },
);

let media: MediaQueryList | undefined;
const onMedia = () => {
  phone.value = media?.matches ?? false;
};
onMounted(() => {
  media = window.matchMedia("(max-width: 959px)");
  onMedia();
  media.addEventListener("change", onMedia);
  document.addEventListener("pointerdown", onDocumentPointerDown, true);
  document.addEventListener("keydown", onDocumentKeydown);
});
onBeforeUnmount(() => {
  media?.removeEventListener("change", onMedia);
  document.removeEventListener("pointerdown", onDocumentPointerDown, true);
  document.removeEventListener("keydown", onDocumentKeydown);
  if (open.value) closeFilterSettings();
  setDrawerInert(false);
});
</script>

<template>
  <div ref="rootEl" class="filter-settings" @focusout="onFocusOut">
    <button
      ref="buttonEl"
      type="button"
      class="filter-settings-button"
      :aria-label="buttonName"
      :title="buttonName"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="menuId"
      @click="toggle"
    >
      <span class="glyph glyph-sliders filter-settings-glyph" aria-hidden="true" />
      <span v-if="changed > 0" class="filter-settings-button-dot" aria-hidden="true" />
    </button>
    <Teleport to="body" :disabled="!phone">
      <div v-if="open && phone" class="filter-settings-scrim" aria-hidden="true" @click="close()" />
      <div
        v-show="open"
        :id="menuId"
        ref="menuEl"
        class="filter-settings-menu"
        :class="{ 'filter-settings-sheet': phone }"
        role="dialog"
        tabindex="-1"
        :aria-modal="phone ? 'true' : undefined"
        :aria-labelledby="titleId"
        @keydown="onMenuKeydown"
      >
        <div class="filter-settings-head">
          <p :id="titleId" class="filter-settings-title">Filter settings</p>
          <button v-if="phone" type="button" class="filter-settings-done" @click="close()">Done</button>
        </div>
        <fieldset class="filter-settings-group">
          <legend class="filter-settings-legend">Constructs</legend>
          <label v-for="option in CONSTRUCTS" :key="option.value" class="filter-settings-option">
            <input
              class="filter-settings-radio"
              type="radio"
              name="filter-settings-constructs"
              :value="option.value"
              :checked="filterSettings.constructs === option.value"
              @change="update({ constructs: option.value })"
            />
            <span class="filter-settings-text">
              <span class="filter-settings-label"
                >{{ option.label }}<span v-if="option.value === 'all'" class="filter-settings-badge">Default</span
                ><span
                  v-if="filterSettings.constructs === option.value && option.value !== DEFAULT_FILTER_SETTINGS.constructs"
                  class="filter-settings-dot"
                  ><span class="filter-settings-hidden">, changed</span></span
                ></span
              >
              <span class="filter-settings-sub">{{ option.sub }}</span>
            </span>
          </label>
        </fieldset>
        <hr class="filter-settings-separator" />
        <fieldset class="filter-settings-group">
          <legend class="filter-settings-legend">Rows</legend>
          <label v-for="option in rows" :key="option.key" class="filter-settings-option">
            <input
              class="filter-settings-checkbox"
              type="checkbox"
              :checked="filterSettings[option.key]"
              @change="update({ [option.key]: ($event.target as HTMLInputElement).checked })"
            />
            <span class="filter-settings-text">
              <span class="filter-settings-label"
                >{{ option.label
                }}<span
                  v-if="filterSettings[option.key] !== DEFAULT_FILTER_SETTINGS[option.key]"
                  class="filter-settings-dot"
                  ><span class="filter-settings-hidden">, changed</span></span
                ></span
              >
              <span class="filter-settings-sub">{{ option.sub }}</span>
            </span>
          </label>
        </fieldset>
        <hr class="filter-settings-separator" />
        <div class="filter-settings-footer">
          <button
            type="button"
            class="filter-settings-reset"
            :aria-disabled="changed === 0 ? 'true' : undefined"
            @click="reset"
          >
            Reset to defaults
          </button>
          <span class="filter-settings-summary">{{ changed > 0 ? `${changed} changed` : "All defaults" }}</span>
        </div>
      </div>
    </Teleport>
  </div>
</template>
