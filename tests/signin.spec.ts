import { expect, test } from '@playwright/test';

test('competition administrators can sign in and reach their dashboard', async ({ page }) => {
  const email = process.env.COMPETITION_ADMIN_EMAIL;
  const password = process.env.COMPETITION_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set the test administrator credentials before running this test.');

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Unauthorized' })).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL('/login');
  await page.getByLabel(/username|email address/i).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/admin');
  await expect(page.getByRole('heading', { name: 'Competition Overview' })).toBeVisible();

  await page.getByRole('link', { name: 'Create competition', exact: true }).click();
  await expect(page).toHaveURL('/admin/competitions/new');
  await expect(page.getByLabel('Competition Name', { exact: true })).toBeEditable();

  await page.goto('/login');
  await expect(page).toHaveURL('/admin');
  await page.getByRole('link', { name: 'Add staff account', exact: true }).click();
  await expect(page).toHaveURL('/admin/users/new');
  await expect(page.getByLabel('Role', { exact: true })).toHaveValue('MASTER_LAB_ADMIN');
  await expect(page.getByRole('option', { name: 'HOD (read-only)' })).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Principal (read-only)' })).toHaveCount(1);
});
