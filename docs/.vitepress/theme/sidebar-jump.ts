/**
 * Shared reactive signal between the "Locate current page" control
 * (JumpToCurrent.vue) and the lazy-loaded API sidebar (ApiSidebar.vue). A
 * module-level ref is enough — both components live in the same client app and
 * there is exactly one control.
 *
 * The signal is a monotonically increasing counter rather than a boolean so
 * consecutive activations each trigger the sidebar's watcher.
 */
import { ref } from 'vue';

/** Bumped once per activation of the jump-to-current control. */
export const jumpToCurrentRequest = ref(0);

/** Ask the API sidebar to reveal and scroll to the active page's entry. */
export function requestJumpToCurrent(): void {
  jumpToCurrentRequest.value += 1;
}

/**
 * Whether the control has nothing to locate in the showing Explorer list view: in the Services view, the current
 * page is in no service (a framework or `constructs` page); in the Framework view, no row of the view links to it
 * (a service page at once; a page a Framework chunk owns once every Framework chunk has loaded or failed). The
 * sidebar sets it from the loaded skeleton and chunks and the route; the control renders dimmed with a tooltip and
 * activation does nothing. False in every other view.
 */
export const jumpToCurrentUnavailable = ref(false);

/**
 * Why the control is dimmed: the page is in no part of the view (`not-in-view`), or the page's own list did not
 * load (`list-failed`), so the tooltip says the list is missing rather than the page. Read only while
 * `jumpToCurrentUnavailable` is true.
 */
export const jumpToCurrentUnavailableReason = ref<'not-in-view' | 'list-failed'>('not-in-view');
