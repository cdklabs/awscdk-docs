<script setup lang="ts">
// One choice of the site Settings panel: a legend over a segmented control of native radios. Each radio is
// transparent over its label's segment, so a press lands on it, and the arrow keys move the choice and Tab leaves the
// group, as in any radio group.
// `value` is undefined until the client has read storage, so no segment shows as chosen before then.
const { legend, name, options, value, wrap = false } = defineProps<{
  legend: string;
  name: string;
  options: readonly { value: string; label: string }[];
  value: string | undefined;
  wrap?: boolean;
}>();

defineEmits<{ choose: [value: string] }>();
</script>

<template>
  <fieldset class="filter-settings-group settings-group" role="radiogroup">
    <legend class="filter-settings-legend">{{ legend }}</legend>
    <div class="settings-track" :class="{ 'settings-track-wrap': wrap }">
      <label v-for="option in options" :key="option.value" class="settings-segment">
        <input
          class="settings-radio"
          type="radio"
          :name="name"
          :value="option.value"
          :checked="value === option.value"
          @change="$emit('choose', option.value)"
        />
        <span class="settings-segment-text">{{ option.label }}</span>
      </label>
    </div>
  </fieldset>
</template>
