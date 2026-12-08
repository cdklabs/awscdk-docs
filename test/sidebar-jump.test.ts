/**
 * "Locate current page" sidebar control signal.
 */
import { jumpToCurrentRequest, requestJumpToCurrent, SHOWN_IN_PACKAGES } from '../docs/.vitepress/theme/sidebar-jump.js';

describe('sidebar-jump shared signal', () => {
  test('each activation bumps the counter so repeat clicks re-trigger', () => {
    const before = jumpToCurrentRequest.value;
    requestJumpToCurrent();
    requestJumpToCurrent();
    expect(jumpToCurrentRequest.value).toBe(before + 2);
  });
});

describe('the switch note', () => {
  test('the switch note text is "Shown in Packages"', () => {
    expect(SHOWN_IN_PACKAGES).toBe('Shown in Packages');
  });
});
