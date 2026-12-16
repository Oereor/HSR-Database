import type { Page } from '@playwright/test';

export function renderedColor(page: Page, expression: string) {
  return page.evaluate((value) => {
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.append(probe);
    const result = getComputedStyle(probe).color;
    probe.remove();
    return result;
  }, expression);
}
