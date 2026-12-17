// Extend the VitePress default theme with CDK brand styling, the navbar
// type-ahead symbol filter, interactive API page layout, doc-footer
// contribution links, favorite pages, the global language toggle, the
// lazy-loaded API sidebar, and two tri-state theme controls (a
// Light/Device/Dark site picker and an independent Light/Default/Dark
// code-block theme).
import { useData, type Theme } from "vitepress";
import DefaultTheme from "vitepress/theme-without-fonts";
import { defineAsyncComponent, h, nextTick, onMounted, watch } from "vue";
import { hasPageFrame } from "../../../src/page-frame";
import { setFocusMode } from "./focus-mode";
import ApiSidebar from "./ApiSidebar.vue";
import { initCodeTheme } from "./code-theme";
import CopyMarkdown from "./CopyMarkdown.vue";
import { applyFoldoutsAfterNavigation, initDensity } from "./density";
import ExplorerRail from "./ExplorerRail.vue";
import ExplorerViewName from "./ExplorerViewName.vue";
import { initExplorer } from "./explorer";
import { installFavoritesSearchBoost } from "./favorites-client";
import FavoriteStar from "./FavoriteStar.vue";
import FocusModeSwitch from "./FocusModeSwitch.vue";
import LanguageTabs from "./LanguageTabs.vue";
import LanguageToggle from "./LanguageToggle.vue";
import { installMemberFlash } from "./member-flash";
import NavFilter from "./NavFilter.vue";
import NavSiteTitle from "./NavSiteTitle.vue";
import NotFound from "./NotFound.vue";
import PageFooterLinks from "./PageFooterLinks.vue";
import { warmSearchIndex } from "./search-client";
import { installSearchHotkeys, markSearchShortcuts } from "./search-hotkeys";
import SettingsMenu from "./SettingsMenu.vue";
import SiteFooter from "./SiteFooter.vue";
import BackToTop from "./BackToTop.vue";
import ThemePicker from "./ThemePicker.vue";
import { installTypeTooltips } from "./type-tooltips";
import VersionBadge from "./VersionBadge.vue";
import "./custom.css";
import "./typeface.css";
import "./signatures.css";
import "./api-layout.css";
import "./density.css";
import "./responsive.css";
import "./wide-layout.css";
import "./page-offset.css";
import "./page-room.css";
import "./favorites.css";
import "./api-sidebar.css";
import "./theme-picker.css";
import "./code-theme.css";
import "./nav-controls.css";
import "./explorer.css";
import "./filter-settings.css";
import "./outline.css";
import "./focus-mode.css";
import "./home-hero.css";
import "./home-features.css";
import "./callouts.css";
import "./glyphs.css";

// Set in enhanceApp, called from setup and after each route change.
let flashMember: (hash: string) => void = () => {};

/**
 * The favorites section draws nothing in the server HTML and nothing at all
 * outside the API reference, so its view, menus and toast are fetched when a
 * reader first needs them rather than in the chunk every page loads.
 */
const FavoritesList = defineAsyncComponent(() => import("./FavoritesList.vue"));

const theme: Theme = {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      // The symbol filter belongs in the sidebar rather than the nav header:
      // it is a navigation aid for the API tree beside it. The view name, the filter and the
      // favorites list share one wrapper so the block can be made sticky together — see
      // `.sidebar-header` in api-sidebar.css.
      // The Explorer's view rail (position: fixed, so its place here sets only the tab order: views, Locate current
      // page (not in Favorites or Related), the collapse toggle from 960px or Close Explorer below it, filter) heads
      // the pinned block, then the view's name (below 960px); both render nothing outside the API reference.
      "sidebar-nav-before": () => [
        h("div", { class: "sidebar-header" }, [
          h(ExplorerRail),
          h(ExplorerViewName),
          h(NavFilter),
          h(FavoritesList),
        ]),
      ],
      "doc-before": () => [h(FavoriteStar), h(CopyMarkdown)],
      // The Focus mode switch of a page with the page frame: a strip under the "On this page" bar below 1280px,
      // and a row above the outline from 1280px.
      "doc-top": () => h(FocusModeSwitch, { placement: "strip" }),
      "aside-outline-before": () => h(FocusModeSwitch, { placement: "aside" }),
      "doc-after": () => h(PageFooterLinks),
      // The Explorer's list views, built from the generated sidebar data fetched once. Inert
      // outside the /api/ section.
      "sidebar-nav-after": () => h(ApiSidebar),
      // NavSiteTitle draws the visible title and the one accessible name
      // inside VitePress's home link, after the logo VitePress draws.
      "nav-bar-title-after": () => h(NavSiteTitle),
      // Navbar: language slider (multi-language builds only), centered search,
      // and the two tri-state theme pickers behind the gear Settings dropdown.
      // Positioning is flex `order` + centering in nav-controls.css. The
      // aws-cdk-lib version badge sits just left of the gear.
      "nav-bar-content-after": () => [h(LanguageToggle), h(VersionBadge), h(SettingsMenu)],
      // Below 768px the Settings dropdown is hidden (nav-controls.css), so the
      // hamburger screen carries its controls directly.
      "nav-screen-content-after": () => [h(LanguageToggle), h(ThemePicker)],
      // Site-wide footer: community links + AWS legal line. In layout-bottom
      // because themeConfig.footer is hidden by the default theme on sidebar
      // pages (every /api/** page).
      "layout-bottom": () => [h(SiteFooter), h(BackToTop)],
      // Not-found body. Must be the `not-found` SLOT, not the theme's top-level
      // `NotFound` key: the slot renders the body, while the key is only the
      // client router's fallback for a page module it cannot load.
      "not-found": () => h(NotFound),
    }),
  enhanceApp({ app, router, siteData }) {
    // Client-side language tabs sharing one global language state. Registered
    // globally because generated markdown pages instantiate them directly.
    app.component("LanguageTabs", LanguageTabs);
    // Re-apply a stored decoupled code-block theme choice at client boot.
    // No-op on the server and when the code theme follows the site theme.
    initCodeTheme();
    // Re-apply a stored layout-density choice at client boot. No-op on the
    // server and at the default (Balanced) level, which carries no attribute.
    initDensity();
    // Re-apply the stored Explorer view and collapsed state at client boot. No-op on the server.
    initExplorer();
    // Mark the member row a jump lands on. Same-page links arrive as `hashchange`;
    // the route hook below covers back/forward, cross-page links with a hash and,
    // in a build, the initial load.
    flashMember = installMemberFlash();
    // Spacious opens every fold-out; a client-side navigation renders a new
    // page whose fold-outs start closed, so reapply the level after each one.
    // Chained so any hook another module set keeps running.
    const previousAfterRouteChange = router.onAfterRouteChange;
    router.onAfterRouteChange = async (to) => {
      await previousAfterRouteChange?.(to);
      applyFoldoutsAfterNavigation();
      // SSR renders through the same hook with no window; `to` is then not a jump to flash.
      if (typeof location !== "undefined") {
        // The new page's rows exist after Vue has patched the route component in.
        await nextTick();
        flashMember(new URL(to, location.href).hash);
      }
    };
    installTypeTooltips(siteData.value.themeConfig.typeSummariesAsset ?? "");
    installFavoritesSearchBoost(siteData.value.base);
    // `/` opens the Pagefind dialog beside the plugin's own Cmd+K / Ctrl+K.
    installSearchHotkeys();
    // Eagerly initialize Pagefind: the plugin's own idle loader leaves a window
    // where the first search silently returns an empty result. Runs after the
    // favorites trap so the warmed handle still gets filters + boosting.
    warmSearchIndex();
  },
  setup() {
    // Only a page with the page frame draws the Focus mode switch, so a page outside it (the homepage, the not-found
    // page, a page in a layout other than doc) turns focus mode off: there the reader would have no way back to the
    // top bar.
    const { page, frontmatter } = useData();
    watch(
      () => !hasPageFrame({ layout: frontmatter.value.layout, isNotFound: page.value.isNotFound }),
      (outsideFrame) => {
        if (outsideFrame) setFocusMode(false);
      },
      { immediate: true },
    );
    // Runs inside the root component, so the navbar search button exists once mounted.
    onMounted(markSearchShortcuts);
    // A load with a member hash: in a build the route hook already marked the server-rendered row;
    // on the dev server the rows exist only after mount, so this call covers it.
    onMounted(() => flashMember(location.hash));
  },
};

export default theme;
