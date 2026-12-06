<script setup lang="ts">
import { SITE_TITLE } from "../../../src/site-routes";
import logo from "./aws-logo.svg?raw";
</script>

<template>
  <!-- The logo file is rendered as supplied; the link is named by the title text alone. -->
  <span class="nav-site-logo" aria-hidden="true" v-html="logo"></span>
  <span class="nav-site-title-full" aria-hidden="true">{{ SITE_TITLE }}</span>
  <span class="nav-site-title-accessible">{{ SITE_TITLE }}</span>
</template>
