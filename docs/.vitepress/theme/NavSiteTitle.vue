<script setup lang="ts">
import { SITE_TITLE } from "../../../src/site-routes";
import { siteLogoHref } from "./site-logo";

// One cached file serves every page and both color modes; each page references it.
const logo = siteLogoHref();
</script>

<template>
  <!-- The logo file is drawn as supplied and hidden from assistive technology. The bar paints the logo and the
       label "CDK Reference", which together read as the site's title. The hidden name is that title, so it says
       the logo's word once and matches what is painted when the logo stands alone. -->
  <span class="nav-site-logo" aria-hidden="true">
    <svg viewBox="0 0 57 35" width="57" height="35" focusable="false">
      <use :href="logo" width="57" height="35" />
    </svg>
  </span>
  <span class="nav-site-title-full" aria-hidden="true">CDK Reference</span>
  <span class="nav-site-title-accessible">{{ SITE_TITLE }}</span>
</template>
