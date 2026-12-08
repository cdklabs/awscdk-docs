import {
  ENABLED_LANGUAGES,
  LANGUAGE_TOGGLE_VISIBLE,
} from '../docs/.vitepress/theme/enabled-languages.js';

// The toggle's existence gate is compiled into the bundle, never fetched.
describe('enabled-languages', () => {
  test('pins the enabled languages to the committed config, in canonical order', () => {
    expect(ENABLED_LANGUAGES).toEqual(['ts', 'python', 'java', 'dotnet', 'go']);
    expect(LANGUAGE_TOGGLE_VISIBLE).toBe(true);
  });
});
