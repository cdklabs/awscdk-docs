<script setup lang="ts">
// The three choices of the site Settings panel, each a segmented control of text values (SettingsGroup.vue):
//
// - SITE theme: Light / Device / Dark. "Device" follows the OS `prefers-color-scheme` and reacts live to OS changes.
// - CODE theme: Light / Same as site / Dark. "Same as site" means code blocks follow the site theme; Light or Dark
//   decouples them. State and persistence live in code-theme.ts; the rendering switch is pure CSS over the Shiki
//   dual-theme vars (code-theme.css), no re-highlighting.
// - LAYOUT density: Spacious / Balanced / Compact, loosest to tightest. Balanced is the default. State and
//   persistence live in density.ts; the values are the `--density-*` tokens and their presets in density.css.
//
// SITE state plumbing: VitePress drives its appearance through VueUse's useColorMode on the localStorage key
// `vitepress-theme-appearance`, where 'auto' means "follow prefers-color-scheme". This picker runs its own
// useColorMode instance on the same key, so writes propagate to VitePress's internal instance in the same tab and to
// other tabs via the storage event.
//
// - Light / Dark persist an explicit override ('light' / 'dark').
// - Device stores 'auto': the site follows the OS setting and updates live.
// - No flash of the wrong theme: VitePress's pre-hydration inline script treats a missing key or 'auto' as
//   prefers-color-scheme; the code theme has its own bootstrap script in config.mts.
import { useColorMode } from "@vueuse/core";
import { onMounted, ref } from "vue";
import { codeTheme, initCodeTheme, setCodeTheme, type CodeTheme } from "./code-theme";
import { density, initDensity, setDensity, type Density } from "./density";
import SettingsGroup from "./SettingsGroup.vue";

// VitePress's appearance storage key. Not re-exported from the public
// 'vitepress' entry point, so mirrored here and guarded by a test that
// fails if it drifts from the VitePress client source.
const APPEARANCE_KEY = "vitepress-theme-appearance";

type Mode = "light" | "auto" | "dark";

// Mirror VitePress's useDark configuration exactly (valueDark: 'dark',
// valueLight: '') so both instances apply the identical class to <html>.
const mode = useColorMode({
  storageKey: APPEARANCE_KEY,
  emitAuto: true,
  modes: { light: "", dark: "dark" },
  // Apply only when the class changes. VueUse's default handler adds a global
  // `transition: none` stylesheet and forces a whole-page style recalc each
  // time, which on mount (class already set) is pure cost.
  onChanged: (value, apply) => {
    if (typeof document === "undefined") return apply(value);
    if (document.documentElement.classList.contains("dark") !== (value === "dark")) apply(value);
  },
});

const SITE_OPTIONS: { value: Mode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "auto", label: "Device" },
  { value: "dark", label: "Dark" },
];

const CODE_OPTIONS: { value: CodeTheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "auto", label: "Same as site" },
  { value: "dark", label: "Dark" },
];

// Spacious / Balanced / Compact, so the row reads as a scale from loosest to tightest. Balanced is the default and
// removes the `data-density` attribute; state, storage and the pre-hydration bootstrap live in density.ts and
// config.mts. The stored values do not depend on this order.
const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: "spacious", label: "Spacious" },
  { value: "balanced", label: "Balanced" },
  { value: "compact", label: "Compact" },
];

// Gates the chosen segment to avoid a hydration mismatch: the server has no localStorage, so until the client has read
// it no segment shows as chosen.
const mounted = ref(false);

// Both calls are idempotent and set the shared codeTheme and density refs from storage.
onMounted(() => {
  initCodeTheme();
  initDensity();
  mounted.value = true;
});
</script>

<template>
  <SettingsGroup
    legend="Site theme"
    name="settings-site-theme"
    :options="SITE_OPTIONS"
    :value="mounted ? mode : undefined"
    @choose="mode = $event as Mode"
  />
  <SettingsGroup
    legend="Code theme"
    name="settings-code-theme"
    :options="CODE_OPTIONS"
    :value="mounted ? codeTheme : undefined"
    @choose="setCodeTheme($event as CodeTheme)"
  />
  <SettingsGroup
    legend="Layout"
    name="settings-layout"
    :options="DENSITY_OPTIONS"
    :value="mounted ? density : undefined"
    @choose="setDensity($event as Density)"
  />
</template>
