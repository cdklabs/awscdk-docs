/**
 * Shared reactive signal between the Locate current page controls (the rail
 * button in ExplorerRail.vue with the Explorer preview on, the JumpToCurrent.vue
 * row with it off) and the lazy-loaded API sidebar (ApiSidebar.vue). Only one
 * control is drawn at a time. A module-level ref is enough: the components live
 * in the same client app.
 *
 * The signal is a monotonically increasing counter rather than a boolean so
 * consecutive activations each trigger the sidebar's watcher.
 */
import { ref } from 'vue';

/** Bumped once per activation of a Locate current page control. */
export const jumpToCurrentRequest = ref(0);

/** Ask the API sidebar to reveal and scroll to the active page's entry. */
export function requestJumpToCurrent(): void {
  jumpToCurrentRequest.value += 1;
}

/**
 * What a screen reader hears after Locate current page leaves the showing view for Packages. Empty at rest: every
 * press clears it first, and it is cleared on the next navigation, on another view picked on the rail (except
 * right after the switch to Packages sets it), and when the Explorer rail appears or goes away. Nothing is spoken
 * when Locate stays in the showing view.
 */
export const jumpToCurrentSwitchNote = ref('');

/** The note for a switch to Packages; the switch shows itself on screen, so this note is never painted. */
export const SHOWN_IN_PACKAGES = 'Shown in Packages';
