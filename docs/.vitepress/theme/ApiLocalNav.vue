<script lang="ts" setup>
// The default theme's local nav bar, with the drawer's button reading "Explorer" with a compass on an API page while
// the Explorer preview is on: there the drawer holds the Explorer's rail and list. In focus mode from 600px the button
// shows and hides the Explorer list as a column instead (explorer-list-mode.ts). Swapped in for VPLocalNav by the
// alias in config.mts; the rest of the markup and the styling are the default theme's own (VitePress 1.6), so a
// VitePress upgrade that changes VPLocalNav.vue needs the same change here (test/api-local-nav.test.ts).
import { useWindowScroll } from '@vueuse/core'
import { onContentUpdated, useData, useRoute } from 'vitepress'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLocalNav } from 'vitepress/dist/client/theme-default/composables/local-nav.js'
import { getHeaders } from 'vitepress/dist/client/theme-default/composables/outline.js'
import { useSidebar } from 'vitepress/dist/client/theme-default/composables/sidebar.js'
import VPLocalNavOutlineDropdown from 'vitepress/dist/client/theme-default/components/VPLocalNavOutlineDropdown.vue'
import { API_ROOT } from '../../../src/site-routes'
import { registerDrawerOpener, setDrawerOpen } from './explorer-drawer'
import { initExplorerListMode, listIsColumn } from './explorer-list-mode'
import { explorerCollapsed, explorerPreview, setExplorerCollapsed } from './explorer-preview'
import { focusMode } from './focus-mode'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'open-menu'): void
}>()

const { theme, frontmatter } = useData()
const { hasSidebar } = useSidebar()
const { headers } = useLocalNav()
const { y } = useWindowScroll()
const route = useRoute()

const navHeight = ref(0)
const mounted = ref(false)

// After mount, as every Explorer control: the server render and the first client render agree on "Menu".
const explorer = computed(
  () => mounted.value && explorerPreview.value === 'on' && route.path.includes(API_ROOT)
)

// In focus mode from 600px the Explorer list is a column beside the page, not the drawer (explorer-list-mode.ts):
// the button shows and hides that column, and says which through `aria-expanded`.
const column = computed(() => explorer.value && focusMode.value && listIsColumn.value)

function onMenu(): void {
  if (column.value) setExplorerCollapsed(explorerCollapsed.value === 'on' ? 'off' : 'on')
  else emit('open-menu')
}

// The rail says whether the drawer is open too (ExplorerRail.vue), and only this component is told.
watch(() => props.open, setDrawerOpen, { immediate: true })

onBeforeUnmount(() => {
  registerDrawerOpener(undefined)
  setDrawerOpen(false)
})

onMounted(() => {
  mounted.value = true
  // The rail opens the drawer through this event too.
  registerDrawerOpener(() => emit('open-menu'))
  initExplorerListMode()
  navHeight.value = parseInt(
    getComputedStyle(document.documentElement).getPropertyValue(
      '--vp-nav-height'
    )
  )
})

onContentUpdated(() => {
  headers.value = getHeaders(frontmatter.value.outline ?? theme.value.outline)
})

const empty = computed(() => {
  return headers.value.length === 0
})

const emptyAndNoSidebar = computed(() => {
  return empty.value && !hasSidebar.value
})

const classes = computed(() => {
  return {
    VPLocalNav: true,
    'has-sidebar': hasSidebar.value,
    empty: empty.value,
    fixed: emptyAndNoSidebar.value
  }
})
</script>

<template>
  <div
    v-if="frontmatter.layout !== 'home' && (!emptyAndNoSidebar || y >= navHeight)"
    :class="classes"
  >
    <div class="container">
      <button
        v-if="hasSidebar"
        class="menu"
        :aria-expanded="column ? explorerCollapsed === 'off' : open"
        aria-controls="VPSidebarNav"
        @click="onMenu"
      >
        <span v-if="explorer" class="glyph glyph-compass menu-icon menu-glyph" aria-hidden="true"></span>
        <span v-else class="vpi-align-left menu-icon"></span>
        <span class="menu-text">
          {{ explorer ? 'Explorer' : theme.sidebarMenuLabel || 'Menu' }}
        </span>
      </button>

      <VPLocalNavOutlineDropdown :headers="headers" :navHeight="navHeight" />
    </div>
  </div>
</template>

<style scoped>
.VPLocalNav {
  position: sticky;
  top: 0;
  /*rtl:ignore*/
  left: 0;
  z-index: var(--vp-z-index-local-nav);
  border-bottom: 1px solid var(--vp-c-gutter);
  padding-top: var(--vp-layout-top-height, 0px);
  width: 100%;
  background-color: var(--vp-local-nav-bg-color);
}

.VPLocalNav.fixed {
  position: fixed;
}

@media (min-width: 960px) {
  .VPLocalNav {
    top: var(--vp-nav-height);
  }

  .VPLocalNav.has-sidebar {
    padding-left: var(--vp-sidebar-width);
  }

  .VPLocalNav.empty {
    display: none;
  }
}

@media (min-width: 1280px) {
  .VPLocalNav {
    display: none;
  }
}

@media (min-width: 1440px) {
  .VPLocalNav.has-sidebar {
    padding-left: calc((100vw - var(--vp-layout-max-width)) / 2 + var(--vp-sidebar-width));
  }
}

.container {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.menu {
  display: flex;
  align-items: center;
  padding: 12px 24px 11px;
  line-height: 24px;
  font-size: 12px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  transition: color 0.5s;
}

.menu:hover {
  color: var(--vp-c-text-1);
  transition: color 0.25s;
}

@media (min-width: 768px) {
  .menu {
    padding: 0 32px;
  }
}

@media (min-width: 960px) {
  .menu {
    display: none;
  }
}

.menu-icon {
  margin-right: 8px;
  font-size: 14px;
}

/* Lucide `compass` (glyphs.css), 20px, in the button's ink. */
.menu-glyph {
  width: 20px;
  height: 20px;
}

@media (forced-colors: active) {
  .menu-glyph {
    forced-color-adjust: none;
    background-color: ButtonText;
  }
}

.VPOutlineDropdown {
  padding: 12px 24px 11px;
}

@media (min-width: 768px) {
  .VPOutlineDropdown {
    padding: 12px 32px 11px;
  }
}
</style>
