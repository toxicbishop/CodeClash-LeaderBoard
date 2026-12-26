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

  // A rejected password must not reset a read-only selection to the lab admin role.
  const role = page.getByLabel('Role', { exact: true });
  const initialPassword = page.getByLabel('Initial password');
  await page.getByLabel('Full name').fill('Test Staff');
  await page.getByLabel('Email address').fill('staff@fixture.invalid');
  await role.selectOption('HOD');
  await initialPassword.fill('lowercaseonly');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'uppercase' })).toBeVisible();
  await expect(role).toHaveValue('HOD');
  await expect(page.getByLabel('Full name')).toHaveValue('Test Staff');
  await expect(initialPassword).toHaveValue('');
});
