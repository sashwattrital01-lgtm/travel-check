import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Verification activity' })).toBeVisible()
})

test('policy, threshold and coverage match the backend', async ({ page, request }) => {
  const stat = page.locator('.stat strong')
  await expect(stat.nth(0)).toHaveText('2,892,103')
  await expect(stat.nth(1)).toHaveText('17,594')
  await page.getByLabel('Policy', { exact: true }).selectOption('speed')
  await expect(stat.nth(1)).toHaveText('2,163')
  await page.getByLabel('Speed threshold', { exact: true }).press('ArrowRight')
  const data = await (await request.get('/api/replay?speed=1000&policy=speed')).json()
  await expect(stat.nth(1)).toHaveText(data.metrics.prompts.toLocaleString('en-US'))
  await page.getByLabel('Cohort').selectOption('unlocated')
  await expect(stat.nth(1)).toHaveText('0')
  await expect(page.getByText('No common routes')).toBeVisible()
  await page.getByRole('button', { name: 'Reset scenario' }).click()
  await expect(stat.nth(1)).toHaveText('17,594')
  await page.locator('.compareRow').filter({ hasText: 'Dual novelty' }).click()
  await expect(stat.nth(1)).toHaveText('5,596')
})

test('dates, zero-label window, CSV and PDF match', async ({ page }) => {
  await page.locator('.tools .control').click()
  await page.getByRole('button', { name: 'Last 7 days' }).click()
  await page.getByLabel('Window start').press('ArrowRight')
  await page.getByRole('button', { name: 'Apply dates' }).click()
  await expect(page.getByText('No labels in this window')).toBeVisible()
  const count = Number((await page.locator('.stat strong').nth(1).innerText()).replaceAll(',', ''))
  for (const label of ['Daily counts', 'Policy brief']) {
    await page.getByRole('button', { name: 'Export' }).click()
    const wait = page.waitForEvent('download')
    await page.getByRole('link', { name: new RegExp(label) }).click()
    const download = await wait
    const contents = await readFile(await download.path())
    if (label === 'Daily counts') {
      const rows = contents.toString().trim().split(/\r?\n/).slice(1)
      expect(rows.length).toBe(6)
      expect(rows[0]).toContain('2021-02-23,adaptive,900,all')
      expect(rows.reduce((n, row) => n + Number(row.split(',')[6]), 0)).toBe(count)
    } else expect(contents.toString('latin1', 0, 4)).toBe('%PDF')
  }
})

test('map, drilldown, evidence, explanation and light theme', async ({ page }) => {
  const details = page.locator('.routeName')
  const original = await details.innerText()
  await page.getByRole('button', { name: 'Next route' }).click()
  await expect(details).not.toHaveText(original)
  await page.getByRole('link', { name: 'Explore routes' }).click()
  await expect(page.locator('.list button')).toHaveCount(15)
  await page.locator('.list button').nth(3).click()
  await expect(details).toContainText('Sandnes')
  await page.getByRole('link', { name: 'Evidence' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(4)
  await page.getByRole('button', { name: 'How it works' }).click()
  await expect(page.getByRole('dialog')).toContainText('Wilson')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Light mode' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Dark mode' })).toBeVisible()
  await expect(page.getByText('What the model learned')).toBeVisible()
})

test('keyboard accessible tooltip and weekly totals', async ({ page }) => {
  const chart = page.getByRole('slider', { name: 'Explore prompts over time' })
  await chart.focus()
  await chart.press('ArrowRight')
  await expect(page.getByRole('status')).toContainText('Nov 4')
  await page.getByRole('button', { name: 'Weekly' }).click()
  await chart.focus()
  await expect(page.getByRole('status')).toContainText('Nov 3 – Nov 9')
  await expect(page.locator('.chart .dot')).toHaveCount(3)
})

test('service errors hide stale metrics and recover', async ({ page }) => {
  await page.route('**/api/replay?*', (route) => route.abort(), { times: 1 })
  await page.getByLabel('Cohort').selectOption('country')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export' })).toBeDisabled()
  await expect(page.locator('.stat')).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.stat strong').first()).toHaveText('15,537')
})

test('controls, navigation and date panel fit the viewport', async ({ page }) => {
  for (const width of [320, 390, 768, 915, 1152, 1440]) {
    await page.setViewportSize({ width, height: 870 })
    await page.locator('.tools .control').click()
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(page.locator('.dates')).toHaveCount(0)
  }
})
