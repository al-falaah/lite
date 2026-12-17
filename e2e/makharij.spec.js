// Makhārij Explorer: visual parity against e2e/makharij-reference, plus keys and the enrolment gate.
// Run: npx playwright test   (update references after an approved change: npx playwright test --update-snapshots)
import { test, expect } from '@playwright/test';

// [id, letter, second picture]. Order = the explorer's list (keys 1–7 reach the first seven).
const LETTERS = [
  ['dad', 'ض', 'pal'], ['dal', 'د', 'pal'], ['qaf', 'ق', 'pal'], ['fa', 'ف', 'front'], ['ba', 'ب', 'front'],
  ['mim', 'م', 'front'], ['waw', 'و', 'front'],
  ['hamza', 'ء', 'glottis'], ['ha', 'ه', 'glottis'], ['ayn', 'ع', null], ['hha', 'ح', null], ['ghayn', 'غ', null], ['kha', 'خ', null],
  ['kaf', 'ك', 'pal'], ['jim', 'ج', 'pal'], ['shin', 'ش', 'pal'], ['ya', 'ي', 'pal'],
  ['lam', 'ل', 'pal'], ['nun', 'ن', 'pal'], ['ra', 'ر', 'pal'], ['tah', 'ط', 'pal'], ['ta', 'ت', 'pal'],
  ['sad', 'ص', null], ['sin', 'س', null], ['zay', 'ز', null], ['zah', 'ظ', 'pal'], ['dhal', 'ذ', 'pal'], ['tha', 'ث', 'pal'],
  ['alif', 'ا', 'glottis'], ['madd-waw', 'و, madd', 'glottis'], ['madd-ya', 'ي, madd', 'glottis'],
  ['ra-light', 'ر, light', 'pal'], // added last so the earlier reference names keep their numbers
];

// Fail on console errors, except Vercel analytics, which only exists on Vercel.
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/_vercel\/insights/.test(m.text() + (m.location()?.url || ''))) errors.push(m.text());
  });
  return errors;
}

async function openExplorer(page, { hold = true } = {}) {
  await page.goto('/e2e/makharij');
  await page.locator('[data-testid=side-view] svg path').first().waitFor({ state: 'attached' }); // drawn
  await page.evaluate(() => document.fonts.ready);
  if (hold) {
    await page.locator('summary[aria-label=Settings]').click();
    await page.getByLabel('Stop at the makhraj').check();
    await page.locator('summary[aria-label=Settings]').click();
    await page.locator('summary[aria-label=Settings]').blur(); // keep the keyboard focus ring out of the pictures
  }
  await page.mouse.move(0, 0);
}

test.describe('drawings match the references', () => {
  LETTERS.forEach(([id, letter, second], i) => {
    test(`${i + 1} ${id}`, async ({ page }) => {
      const errors = watchErrors(page);
      await openExplorer(page);
      // A click plays the letter; with "Stop at the makhraj" on it waits there, so release it to see the rest pose.
      await page.locator('aside').getByRole('button', { name: 'Letter ' + letter, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Release' })).toBeVisible();
      await page.keyboard.press('Space');
      await expect(page.getByRole('status')).toHaveText('Press Play to repeat.');
      await page.mouse.move(0, 0);
      const n = String(i + 1).padStart(2, '0');
      const side = page.locator('[data-testid=side-view] svg');
      const other = page.locator(`[data-testid=second-view] svg:visible`);

      await expect(side).toHaveScreenshot(`${n}-${id}-side-rest.png`);
      if (second) await expect(other).toHaveScreenshot(`${n}-${id}-${second}-rest.png`);
      else await expect(page.locator('[data-testid=second-view]')).toBeHidden();

      await page.keyboard.press('Space');
      await expect(page.getByRole('button', { name: 'Release' })).toBeVisible();
      await expect(side).toHaveScreenshot(`${n}-${id}-side-contact.png`);
      if (second) await expect(other).toHaveScreenshot(`${n}-${id}-${second}-contact.png`);
      await expect(page).toHaveScreenshot(`${n}-${id}-whole-page-contact.png`);

      expect(errors).toEqual([]);
    });
  });
});

test('keys: space plays, L toggles labels, ↑ ↓ move between letters, 1–4 pick an area', async ({ page }) => {
  const errors = watchErrors(page);
  await openExplorer(page);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Release' })).toBeVisible();
  await page.keyboard.press('l');
  await expect(page.getByLabel('Show labels')).not.toBeChecked();
  await page.keyboard.press('L');
  await expect(page.getByLabel('Show labels')).toBeChecked();
  const pressed = (name) => expect(page.locator('aside').getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await pressed('Letter ا'); // the page opens on the first letter in the sidebar
  await page.keyboard.press('ArrowUp'); // already first: stays
  await pressed('Letter ا');
  await page.keyboard.press('ArrowDown');
  await pressed('Letter و, madd');
  await page.keyboard.press('3');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await pressed('Letter غ');
  await page.keyboard.press('1');
  await pressed('Letter ا');
  await page.keyboard.press('2');
  await pressed('Letter ء');
  await page.keyboard.press('3');
  await pressed('Letter ق');
  await page.keyboard.press('4');
  await pressed('Letter ف');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible(); // changing letter returns to rest
  expect(errors).toEqual([]);
});

test('logged-out visitors are sent to sign in, then back', async ({ page }) => {
  await page.goto('/student/makharij');
  await expect(page).toHaveURL(/\/login\?next=%2Fstudent%2Fmakharij$/);
});

test('recordings page lists every letter, grouped like the explorer', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/e2e/makharij-recordings');
  await expect(page.getByRole('heading', { name: 'Recordings', level: 1 })).toBeVisible();
  await expect(page.getByText('0 of 32')).toBeVisible();
  await expect(page.locator('main li')).toHaveCount(32);
  await expect(page.getByRole('heading', { name: /Side edges/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the recordings page is for staff: logged-out visitors are sent to sign in', async ({ page }) => {
  await page.goto('/student/makharij/recordings');
  await expect(page).toHaveURL(/\/login/);
});
