// What the Related view hands to the filter box. Shared state, like sidebar-filter.ts.
import { ref } from 'vue';

/** The first match of the Related view in view order, which Enter opens while that view filters. */
export const relatedEnterTarget = ref<{ name: string; link: string } | undefined>(undefined);
