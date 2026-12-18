import { expect, type Locator, type Page } from '@playwright/test';

/** The gear in the top bar. */
export function settingsGear(page: Page): Locator {
  return page.getByRole('button', { name: 'Settings', exact: true });
}

/** The site Settings panel: a popover from 960px and a bottom sheet below it. */
export function settingsPanel(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Settings', exact: true });
}

/** One group of the panel (Site theme, Code theme, Layout or Language), by its legend. */
export function settingsGroup(page: Page, name: string): Locator {
  return settingsPanel(page).getByRole('radiogroup', { name });
}

/** Open the panel from the gear and wait until it shows. */
export async function openSettings(page: Page): Promise<void> {
  const gear = settingsGear(page);
  if ((await gear.getAttribute('aria-expanded')) !== 'true') await gear.click();
  await expect(settingsPanel(page)).toBeVisible();
}

/** Choose a value by pressing its segment. */
export async function choose(group: Locator, label: string): Promise<void> {
  await radio(group, label).click();
}

/** The radio of a value, to assert that it is the chosen one. */
export function radio(group: Locator, label: string): Locator {
  return group.getByRole('radio', { name: label, exact: true });
}
