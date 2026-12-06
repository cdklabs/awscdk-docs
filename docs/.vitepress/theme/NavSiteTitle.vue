<script setup lang="ts">
import { SITE_TITLE } from "../../../src/site-routes";
import logo from "./aws-logo.svg?raw";
</script>

<template>
  <!-- The logo file is rendered as supplied and hidden from assistive technology. The hidden name says the
       logo's word once, so the link's name matches what is painted when the logo stands alone. -->
  <span class="nav-site-logo" aria-hidden="true" v-html="logo"></span>
  <span class="nav-site-title-full" aria-hidden="true">{{ SITE_TITLE }}</span>
  <span class="nav-site-title-accessible">AWS {{ SITE_TITLE }}</span>
</template>
