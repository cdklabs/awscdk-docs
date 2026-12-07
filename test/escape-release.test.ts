import { jest } from '@jest/globals';
import { swallowEscapeRelease } from '../docs/.vitepress/theme/escape-release.js';

/** A key release whose propagation the test can read back. */
function keyup(key: string): Event & { key: string; stopped: boolean } {
  const event = Object.assign(new Event('keyup'), { key, stopped: false });
  event.stopPropagation = () => {
    event.stopped = true;
  };
  return event;
}

describe('swallowEscapeRelease', () => {
  let win: EventTarget;

  beforeEach(() => {
    win = new EventTarget();
    (globalThis as Record<string, unknown>).window = win;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });

  test('stops the next Escape release, then lets later ones through', () => {
    swallowEscapeRelease();
    const first = keyup('Escape');
    win.dispatchEvent(first);
    expect(first.stopped).toBe(true);

    const second = keyup('Escape');
    win.dispatchEvent(second);
    expect(second.stopped).toBe(false);
  });

  test('another key released first passes through and the Escape release is still stopped', () => {
    swallowEscapeRelease();
    const shift = keyup('Shift');
    win.dispatchEvent(shift);
    expect(shift.stopped).toBe(false);

    const escape = keyup('Escape');
    win.dispatchEvent(escape);
    expect(escape.stopped).toBe(true);
  });

  test('the release is caught at the window in the capture phase, and both listeners are removed after it', () => {
    const add = jest.spyOn(win, 'addEventListener');
    const remove = jest.spyOn(win, 'removeEventListener');
    swallowEscapeRelease();
    expect(add).toHaveBeenCalledWith('keyup', expect.any(Function), { capture: true });
    win.dispatchEvent(keyup('Escape'));
    const listener = add.mock.calls.find(([type]) => type === 'keyup')![1];
    expect(remove).toHaveBeenCalledWith('keyup', listener, { capture: true });
    const onBlur = add.mock.calls.find(([type]) => type === 'blur')![1];
    expect(remove).toHaveBeenCalledWith('blur', onBlur);
  });

  test('a window blur before the release stops nothing afterwards', () => {
    swallowEscapeRelease();
    win.dispatchEvent(new Event('blur'));
    const escape = keyup('Escape');
    win.dispatchEvent(escape);
    expect(escape.stopped).toBe(false);
  });
});
