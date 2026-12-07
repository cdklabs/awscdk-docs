<script setup lang="ts">
import { SITE_TITLE } from "../../../src/site-routes";
</script>

<template>
  <!-- VitePress draws the logo before this, with no alt text. The bar paints the logo and the label
       "CDK Reference", which together read as the site's title. The hidden name is that title, so it says
       the logo's word once and matches what is painted when the logo stands alone. -->
  <span class="nav-site-title-full" aria-hidden="true">CDK Reference</span>
  <span class="nav-site-title-accessible">{{ SITE_TITLE }}</span>
</template>
