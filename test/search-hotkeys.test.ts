import { el, FakeElement, installFakeDocument } from './fake-dom.js';
import {
  HotkeyEvent,
  installSearchHotkeys,
  isDialogOpen,
  isEditableTarget,
  isGuardedEscape,
  isOpenSearchShortcut,
  isSearchHotkey,
  markSearchShortcuts,
  SEARCH_DIALOG_LEAVING_CLASS,
  SEARCH_INPUT_ID,
  SEARCH_KEYSHORTCUTS,
} from '../docs/.vitepress/theme/search-hotkeys.js';

function keydown(overrides: Partial<HotkeyEvent> = {}): HotkeyEvent {
  return {
    key: '/',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { tagName: 'BODY' },
    ...overrides,
  };
}

describe('search hotkeys', () => {
  test('announces every opening shortcut in aria-keyshortcuts grammar', () => {
    expect(SEARCH_KEYSHORTCUTS).toBe('/ Control+K Meta+K');
  });

  test('a plain slash outside editable elements opens search', () => {
    expect(isSearchHotkey(keydown(), false)).toBe(true);
    expect(isSearchHotkey(keydown({ target: { tagName: 'A' } }), false)).toBe(true);
  });

  test('other keys never open search', () => {
    expect(isSearchHotkey(keydown({ key: '?' }), false)).toBe(false);
    expect(isSearchHotkey(keydown({ key: 'k' }), false)).toBe(false);
  });

  test('a held modifier keeps the slash a character', () => {
    expect(isSearchHotkey(keydown({ ctrlKey: true }), false)).toBe(false);
    expect(isSearchHotkey(keydown({ metaKey: true }), false)).toBe(false);
    expect(isSearchHotkey(keydown({ altKey: true }), false)).toBe(false);
  });

  test('AltGr, reported as Ctrl+Alt on Windows, still types the shortcut', () => {
    const altGraph = (key: string) => key === 'AltGraph';
    expect(isSearchHotkey(keydown({ ctrlKey: true, altKey: true, getModifierState: altGraph }), false)).toBe(true);
    expect(isSearchHotkey(keydown({ ctrlKey: true, altKey: true, getModifierState: () => false }), false)).toBe(false);
    expect(isSearchHotkey(keydown({ metaKey: true, getModifierState: altGraph }), false)).toBe(false);
  });

  test('focus in an editable element keeps the slash a character', () => {
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(isEditableTarget({ tagName })).toBe(true);
      expect(isSearchHotkey(keydown({ target: { tagName } }), false)).toBe(false);
    }
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: false })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  test('an open dialog, a handled event or IME composition leave the key alone', () => {
    expect(isSearchHotkey(keydown(), true)).toBe(false);
    expect(isSearchHotkey(keydown({ defaultPrevented: true }), false)).toBe(false);
    expect(isSearchHotkey(keydown({ isComposing: true }), false)).toBe(false);
  });

  test('Escape is guarded only while the dialog is open', () => {
    expect(isGuardedEscape({ key: 'Escape' }, true)).toBe(true);
    expect(isGuardedEscape({ key: 'Escape' }, false)).toBe(false);
    expect(isGuardedEscape({ key: 'a' }, true)).toBe(false);
    expect(isGuardedEscape({ key: 'Escape', isComposing: true }, true)).toBe(false);
  });

  test('Cmd+K and Ctrl+K have their default prevented; other k chords are left alone', () => {
    const k = (mods: Partial<HotkeyEvent>) => keydown({ key: 'k', ...mods });
    expect(isOpenSearchShortcut(k({ metaKey: true }))).toBe(true);
    expect(isOpenSearchShortcut(k({ ctrlKey: true }))).toBe(true);
    expect(isOpenSearchShortcut(k({}))).toBe(false);
    expect(isOpenSearchShortcut(k({ metaKey: true, altKey: true }))).toBe(false);
    expect(isOpenSearchShortcut(k({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isOpenSearchShortcut(keydown({ key: 'K', metaKey: true, shiftKey: true }))).toBe(false);
    // Caps Lock: an uppercase key without Shift is still the shortcut.
    expect(isOpenSearchShortcut(keydown({ key: 'K', metaKey: true }))).toBe(true);
    expect(isOpenSearchShortcut(keydown({ key: 'j', metaKey: true }))).toBe(false);
  });

  test('a dialog in its leave transition counts as closed', () => {
    expect(isDialogOpen(null)).toBe(false);
    expect(isDialogOpen({ closest: () => null })).toBe(true);
    expect(isDialogOpen({ closest: () => ({}) })).toBe(false);
  });
});

describe('search hotkeys in the page', () => {
  type Listener = (event: HotkeyEvent & { preventDefault(): void }) => void;
  const globals = globalThis as Record<string, unknown>;
  let dom: ReturnType<typeof installFakeDocument>;
  let windowListeners: Listener[];
  let windowCapture: (boolean | undefined)[];
  let documentCapture: (boolean | undefined)[];
  let button: FakeElement;
  let clicks: number;

  beforeEach(() => {
    dom = installFakeDocument();
    clicks = 0;
    button = el('button', 'nav-search-btn-wait');
    (button as FakeElement & { click(): void }).click = () => void clicks++;
    dom.body.append(button);
    const doc = globals.document as Record<string, unknown>;
    doc.getElementById = (id: string) => dom.html.querySelector(`[data-id-${id}]`);
    const listen = doc.addEventListener as (type: string, listener: unknown) => void;
    documentCapture = [];
    doc.addEventListener = (type: string, listener: unknown, options?: { capture?: boolean }) => {
      if (type === 'keydown') {
        documentCapture.push(options?.capture);
      }
      listen(type, listener);
    };
    windowListeners = [];
    windowCapture = [];
    // Only keydown listeners are kept, so one registered for another event never runs in press().
    globals.addEventListener = (type: string, listener: Listener, options?: { capture?: boolean }) => {
      if (type === 'keydown') {
        windowListeners.push(listener);
        windowCapture.push(options?.capture);
      }
    };
  });
  afterEach(() => {
    dom.uninstall();
    delete globals.addEventListener;
  });

  /** Run every keydown listener, window first as the capture phase does, and say if the default was prevented. */
  function press(overrides: Partial<HotkeyEvent> = {}): boolean {
    const event: HotkeyEvent & { preventDefault(): void } = {
      ...keydown(overrides),
      preventDefault: () => void (event.defaultPrevented = true),
    };
    for (const listener of [...windowListeners, ...(dom.listeners.get('keydown') ?? [])]) {
      (listener as Listener)(event);
    }
    return event.defaultPrevented;
  }

  /** Mount the plugin's open dialog, with its query input. */
  function openDialog(): FakeElement {
    const input = el('input');
    input.setAttribute(`data-id-${SEARCH_INPUT_ID}`, '');
    const dialog = el('div', '', input);
    dialog.setAttribute('command-dialog', '');
    dom.body.append(dialog);
    return dialog;
  }

  test('the search button announces its shortcuts', () => {
    markSearchShortcuts();
    expect(button.getAttribute('aria-keyshortcuts')).toBe(SEARCH_KEYSHORTCUTS);
  });

  test('without a document nothing is stamped or installed', () => {
    dom.uninstall();
    expect(() => markSearchShortcuts()).not.toThrow();
    installSearchHotkeys();
    expect(windowListeners).toHaveLength(0);
  });

  test('a slash clicks the search button and keeps the character out of the page', () => {
    installSearchHotkeys();
    expect(press()).toBe(true);
    expect(clicks).toBe(1);
  });

  test('a slash while search is open, or in a text field, is left alone', () => {
    installSearchHotkeys();
    expect(press({ target: { tagName: 'INPUT' } })).toBe(false);
    openDialog();
    expect(press()).toBe(false);
    expect(clicks).toBe(0);
  });

  test('a slash another listener already handled is left alone', () => {
    installSearchHotkeys();
    press({ defaultPrevented: true });
    expect(clicks).toBe(0);
  });

  test('a slash does nothing when the plugin has no button yet', () => {
    dom.body.replaceChildren();
    installSearchHotkeys();
    expect(press()).toBe(false);
    expect(clicks).toBe(0);
  });

  test('Escape has its default prevented only while the dialog is open and not fading out', () => {
    installSearchHotkeys();
    // The Escape guard listens in the capture phase, the slash handler in the bubble phase.
    expect(documentCapture).toEqual([true, undefined]);
    expect(press({ key: 'Escape' })).toBe(false);
    const dialog = openDialog();
    expect(press({ key: 'Escape' })).toBe(true);
    dialog.className = SEARCH_DIALOG_LEAVING_CLASS;
    expect(press({ key: 'Escape' })).toBe(false);
  });

  test('Cmd+K and Ctrl+K have their default prevented without clicking the button', () => {
    installSearchHotkeys();
    // In the capture phase on window, so it runs before the plugin's own window listener.
    expect(windowCapture).toEqual([true]);
    expect(press({ key: 'k', metaKey: true })).toBe(true);
    expect(press({ key: 'k', ctrlKey: true })).toBe(true);
    expect(press({ key: 'k', ctrlKey: true, shiftKey: true })).toBe(false);
    expect(clicks).toBe(0);
  });
});
