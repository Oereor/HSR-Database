import { expect, test } from '@playwright/test';

test('renders native Markdown markers and keeps wide content within the prose area', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/markdown-prose');
  const prose = page.locator('.markdown-prose');
  await expect(prose.getByRole('heading')).toHaveCount(7);
  const headingSizes = await prose
    .locator('h1, h2, h3, h4, h5, h6')
    .evaluateAll((headings) =>
      headings.slice(0, 6).map((heading) => Number.parseFloat(getComputedStyle(heading).fontSize))
    );
  expect(headingSizes).toEqual([...new Set(headingSizes)].sort((a, b) => b - a));

  const ordered = prose.locator('ol');
  await expect(ordered).toHaveAttribute('start', '3');
  await expect(ordered).toHaveCSS('list-style-type', 'decimal');
  await expect(prose.locator('ol > li > ul')).toHaveCSS('list-style-type', 'disc');
  await expect(prose.locator('ul ul').first()).toHaveCSS('list-style-type', 'circle');
  await expect(prose.locator('ul ul ul')).toHaveCSS('list-style-type', 'square');
  await expect(page.getByRole('list', { name: 'Ordinary interface list' })).toHaveCSS(
    'list-style-type',
    'none'
  );
  for (const tag of ['strong', 'em', 'a', 'blockquote', 'hr', 'p code'])
    await expect(prose.locator(tag)).toBeVisible();
  await expect(prose.getByRole('table').getByRole('columnheader')).toHaveCount(5);
  for (const selector of ['pre', '.markdown-table-scroll']) {
    const overflow = await prose.locator(selector).evaluate((element) => ({
      scrollable: getComputedStyle(element).overflowX === 'auto',
      hasOverflow: element.scrollWidth > element.clientWidth
    }));
    expect(overflow).toEqual({ scrollable: true, hasOverflow: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
