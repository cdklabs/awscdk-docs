// Open, close and focus behavior shared by the two settings panels: the Filter settings in the Explorer and the site
// Settings under the gear. From 960px up a panel is a popover; below that a modal bottom sheet. Escape and focus
// return, a click outside, focus leaving the popover, the sheet's Tab wrap and the inert page behind the sheet live
// here, so both panels behave the same.
import { computed, nextTick, onBeforeUnmount, onMounted, type Ref, ref, watch } from "vue";
import { swallowEscapeRelease } from "./escape-release";

/**
 * Whether a panel is open, and whether opening it should move focus into it (a press on its button does not on
 * desktop).
 */
export type PanelState = { open: boolean; focusInside: boolean };

/** The parts a sheet covers: with it open they take no focus and leave the accessibility tree. */
const BEHIND_THE_SHEET = [".VPSidebar", ".VPNavScreen"];

function setBehindInert(inert: boolean): void {
  for (const selector of BEHIND_THE_SHEET) {
    const part = document.querySelector<HTMLElement>(selector);
    if (part) part.inert = inert;
  }
}

export function useSettingsPanel(parts: {
  state: Ref<PanelState>;
  rootEl: Ref<HTMLElement | null>;
  buttonEl: Ref<HTMLElement | null>;
  menuEl: Ref<HTMLElement | null>;
}) {
  const { state, rootEl, buttonEl, menuEl } = parts;
  const phone = ref(false);
  const open = computed(() => state.value.open);

  // Where focus was when the panel opened (its button, or the Filter status line's hidden-matches button), to go
  // back to.
  let openedFrom: HTMLElement | null = null;

  function close(returnFocus = true): void {
    state.value = { open: false, focusInside: false };
    if (!returnFocus) return;
    const back = openedFrom;
    nextTick(() => (back?.isConnected ? back : buttonEl.value)?.focus());
  }

  function toggle(): void {
    if (open.value) close();
    else state.value = { open: true, focusInside: phone.value };
  }

  function focusables(): HTMLElement[] {
    return [...(menuEl.value?.querySelectorAll<HTMLElement>("input, button") ?? [])].filter(
      (el) => !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked),
    );
  }

  function onMenuKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      // The drawer closes on the Escape release; this Escape is the panel's alone.
      swallowEscapeRelease();
      close();
      return;
    }
    // The sheet is modal: Tab wraps inside it.
    if (event.key === "Tab" && phone.value) {
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const from = document.activeElement;
      if (event.shiftKey && (from === first || from === menuEl.value)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && from === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  function onDocumentPointerDown(event: PointerEvent): void {
    if (!open.value || phone.value) return;
    const target = event.target as Node | null;
    if (target && rootEl.value?.contains(target)) return;
    close(false);
  }

  // On desktop the popover covers the page, so it closes once keyboard focus leaves the button and the popover. A
  // press on a part of it that takes no focus focuses the popover itself (tabindex="-1"), so it stays open.
  function onFocusOut(event: FocusEvent): void {
    if (!open.value || phone.value) return;
    const next = event.relatedTarget as Node | null;
    if (!next || rootEl.value?.contains(next)) return;
    close(false);
  }

  function onDocumentKeydown(event: KeyboardEvent): void {
    if (open.value && event.key === "Escape" && document.activeElement === buttonEl.value) close();
  }

  watch(
    () => [open.value, phone.value] as const,
    ([isOpen, isPhone], previous) => {
      // A closed panel leaves the inert state alone, so it never undoes the state of the other, open panel.
      if (isOpen || previous?.[0]) setBehindInert(isOpen && isPhone);
      if (!isOpen || previous?.[0]) return;
      openedFrom = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!state.value.focusInside && !isPhone) return;
      nextTick(() => {
        const selected = menuEl.value?.querySelector<HTMLElement>('input[type="radio"]:checked');
        (selected ?? focusables()[0])?.focus();
      });
    },
  );

  let media: MediaQueryList | undefined;
  const onMedia = () => {
    phone.value = media?.matches ?? false;
  };
  onMounted(() => {
    media = window.matchMedia("(max-width: 959px)");
    onMedia();
    media.addEventListener("change", onMedia);
    document.addEventListener("pointerdown", onDocumentPointerDown, true);
    document.addEventListener("keydown", onDocumentKeydown);
  });
  onBeforeUnmount(() => {
    media?.removeEventListener("change", onMedia);
    document.removeEventListener("pointerdown", onDocumentPointerDown, true);
    document.removeEventListener("keydown", onDocumentKeydown);
    if (open.value) {
      state.value = { open: false, focusInside: false };
      setBehindInert(false);
    }
  });

  return { phone, open, toggle, close, onMenuKeydown, onFocusOut };
}
