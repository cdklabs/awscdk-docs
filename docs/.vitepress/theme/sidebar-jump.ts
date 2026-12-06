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
 * What a screen reader hears after Locate current page leaves the showing view for Packages, or finds that Packages
 * has no row for the page either, or that the list holding its row did not load. Empty at rest: every press clears
 * it first, and it is cleared on the next navigation and on a view picked on the rail (except the switch note
 * itself, which the switch to Packages sets). A note for a page that stays is written a moment after the press
 * cleared it, so a second press with the same answer is announced again.
 */
export const jumpToCurrentSwitchNote = ref('');

/** The note for a switch to Packages; the switch shows itself on screen, so this note is never painted. */
export const SHOWN_IN_PACKAGES = 'Shown in Packages';
