<script setup lang="ts">
import { withBase } from "vitepress";
import { SITE_TITLE } from "../../../src/site-routes";

// One cached file serves every page and both color modes. Inlining its 6 KB in each page grew the deploy zip
// by 11 percent, so a page only references it.
const logo = `${withBase("/aws-logo.svg")}#aws-logo`;
</script>

<template>
  <!-- The logo file is drawn as supplied and hidden from assistive technology. The hidden name says the
       logo's word once, so the link's name matches what is painted when the logo stands alone. -->
  <span class="nav-site-logo" aria-hidden="true">
    <svg viewBox="0 0 57 35" width="57" height="35" focusable="false">
      <use :href="logo" width="57" height="35" />
    </svg>
  </span>
  <span class="nav-site-title-full" aria-hidden="true">{{ SITE_TITLE }}</span>
  <span class="nav-site-title-accessible">AWS {{ SITE_TITLE }}</span>
</template>
