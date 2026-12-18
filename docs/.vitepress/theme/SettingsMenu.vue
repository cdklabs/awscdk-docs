<script setup lang="ts">
// The site Settings: the gear in the top bar and the panel it opens, built on the Filter settings panel
// (settings-panel.css, settings-panel.ts). Three choices: Site theme, Code theme and Layout. Below 960px the panel is
// a bottom sheet; at 767px and below the sheet also holds the language switcher as a fourth group, so the menu screen
// holds only links.
// Every choice applies at once and persists (ThemePicker.vue, language-state.ts).
import { onBeforeUnmount, onMounted, ref } from "vue";
import { ENABLED_LANGUAGES, LANGUAGE_TOGGLE_VISIBLE } from "./enabled-languages";
import { activeLanguage, initLanguageState, LANGUAGE_LABELS, setLanguage, type TabLanguage } from "./language-state";
import SettingsGroup from "./SettingsGroup.vue";
import { type PanelState, useSettingsPanel } from "./settings-panel";
import ThemePicker from "./ThemePicker.vue";

const rootEl = ref<HTMLElement | null>(null);
const buttonEl = ref<HTMLButtonElement | null>(null);
const menuEl = ref<HTMLElement | null>(null);
const state = ref<PanelState>({ open: false, focusInside: false });
const { phone, open, toggle, close, onMenuKeydown, onFocusOut } = useSettingsPanel({
  state,
  rootEl,
  buttonEl,
  menuEl,
});

const LANGUAGE_OPTIONS = ENABLED_LANGUAGES.map((lang) => ({ value: lang, label: LANGUAGE_LABELS[lang] }));
// Five languages fill two rows of the sheet's grid; fewer stay in one row.
const wrapLanguages = LANGUAGE_OPTIONS.length === 5;

// The phone bar drops the language tabs, so the sheet holds the switcher. It renders only after mount: the server knows
// neither the viewport nor the stored language.
const narrow = ref(false);
let media: MediaQueryList | undefined;
const onMedia = () => {
  narrow.value = media?.matches ?? false;
};
onMounted(() => {
  initLanguageState();
  media = window.matchMedia("(max-width: 767px)");
  onMedia();
  media.addEventListener("change", onMedia);
});
onBeforeUnmount(() => media?.removeEventListener("change", onMedia));
</script>

<template>
  <div ref="rootEl" class="SettingsMenu" @focusout="onFocusOut">
    <button
      ref="buttonEl"
      type="button"
      class="settings-trigger"
      aria-label="Settings"
      title="Settings"
      aria-haspopup="dialog"
      :aria-expanded="open"
      aria-controls="settings-menu-panel"
      @click="toggle"
    >
      <span class="glyph glyph-gear settings-gear" aria-hidden="true" />
    </button>
    <Teleport to="body" :disabled="!phone">
      <div v-if="open && phone" class="filter-settings-scrim" aria-hidden="true" @click="close()" />
      <div
        v-show="open"
        id="settings-menu-panel"
        ref="menuEl"
        class="filter-settings-menu settings-menu"
        :class="{ 'filter-settings-sheet': phone }"
        role="dialog"
        tabindex="-1"
        :aria-modal="phone ? 'true' : undefined"
        aria-labelledby="settings-menu-title"
        @keydown="onMenuKeydown"
      >
        <div class="filter-settings-head">
          <p id="settings-menu-title" class="filter-settings-title">Settings</p>
          <button v-if="phone" type="button" class="filter-settings-done" @click="close()">Done</button>
        </div>
        <div class="settings-groups">
          <ThemePicker />
          <SettingsGroup
            v-if="LANGUAGE_TOGGLE_VISIBLE && narrow"
            legend="Language"
            name="settings-language"
            :options="LANGUAGE_OPTIONS"
            :value="activeLanguage"
            :wrap="wrapLanguages"
            @choose="setLanguage($event as TabLanguage)"
          />
        </div>
      </div>
    </Teleport>
  </div>
</template>
