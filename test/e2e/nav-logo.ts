import type { Locator, Page } from '@playwright/test';

/** The navbar logo image that is shown: VitePress renders one per color mode and hides the other. */
export const navLogo = (page: Page): Locator => page.locator('.VPNavBarTitle > a.title img.logo:visible');

/**
 * The painted logo's box on the page. The logo file holds clear space around its shapes, so the image's box is
 * larger than the logo: this maps the shapes' bounds in the served file onto the image's box.
 */
export const navLogoArtBox = (page: Page): Promise<{ x: number; y: number; width: number; height: number }> =>
  navLogo(page).evaluate(async (img: HTMLImageElement) => {
    const file = await (await fetch(img.src)).text();
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;visibility:hidden;width:0;height:0;overflow:hidden';
    // Only the shapes are measured, so the file's own style sheet stays out of the page.
    host.innerHTML = file.replace(/<\?xml[^>]*\?>/, '').replace(/<defs>[\s\S]*?<\/defs>/, '');
    document.body.append(host);
    const svg = host.querySelector('svg')!;
    const view = svg.viewBox.baseVal;
    const shapes = [...svg.querySelectorAll('path')].map((path) => path.getBBox());
    host.remove();
    const left = Math.min(...shapes.map((shape) => shape.x));
    const top = Math.min(...shapes.map((shape) => shape.y));
    const right = Math.max(...shapes.map((shape) => shape.x + shape.width));
    const bottom = Math.max(...shapes.map((shape) => shape.y + shape.height));
    const box = img.getBoundingClientRect();
    const scaleX = box.width / view.width;
    const scaleY = box.height / view.height;
    return {
      x: box.x + (left - view.x) * scaleX,
      y: box.y + (top - view.y) * scaleY,
      width: (right - left) * scaleX,
      height: (bottom - top) * scaleY,
    };
  });
