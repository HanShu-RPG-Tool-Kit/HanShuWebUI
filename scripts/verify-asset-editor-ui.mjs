import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { harness } from './collaboration-harness.mjs'
import { loginProject, projectMenu } from './project-ui-helpers.mjs'

const h = await harness(true)
let browser
try {
  const owner = await h.login(h.credential, 'asset setup')
  const account = await h.api(owner.token, '/api/subjects', 'POST', { name: 'Editor', kind: 'human', role: 'editor' })
  await h.commit(owner.token, [
    ...Object.keys(h.fixtures)
      .filter(path => /^(src|meta|assets)\//.test(path))
      .map(path => ({ op: 'remove', path })),
    { path: 'assets/a.txt', content: 'originalA' },
    { path: 'assets/b.txt', content: 'originalB' },
    { path: 'assets/target/keep.txt', content: 'keep' },
  ])
  await h.release(owner.token)
  browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined })
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
  await loginProject(page, h.base, account.credential, 'asset editor')
  const pane = page.locator('.app-workspace-pane.active')
  const manager = pane.locator('.asset-manager')
  const lines = pane.locator('.asset-preview-editor .view-lines')
  const disk = name => readFile(join(h.root, 'assets', name), 'utf8')

  async function open(name, expected) {
    await manager.locator('.asset-manager-entry button[title="assets/' + name + '"]').click()
    await lines.getByText(expected, { exact: true }).waitFor({ timeout: 5000 })
  }
  async function edit(value) {
    await lines.locator('.view-line').first().click()
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(value)
    await lines.getByText(value, { exact: true }).waitFor()
  }
  async function save(action) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith('/api/files/commit') && r.request().method() === 'POST', { timeout: 8000 }),
      action(),
    ])
    return response.json()
  }

  let previous = 'originalA'
  for (const tab of ['视听效果', '游戏性', '剧本']) {
    await page.getByRole('tab', { name: tab, exact: true }).click()
    if (!await manager.isVisible()) {
      await page.getByRole('navigation', { name: '主菜单' }).getByRole('button', { name: '查看', exact: true }).click()
      await page.getByRole('menuitemcheckbox', { name: '资产管理器', exact: true }).click()
    }
    const draft = 'draft' + tab
    await open('b.txt', 'originalB')
    await open('a.txt', previous)
    await edit(draft)
    await open('b.txt', 'originalB')
    assert.equal(await disk('a.txt'), previous)
    if (tab === '游戏性') {
      await manager.locator('[data-asset-path="assets/a.txt"]').dragTo(manager.locator('.asset-manager-entry[data-asset-path="assets/target"]'))
      await page.getByRole('dialog').getByText(/还有未保存的修改/).waitFor()
      await page.keyboard.press('Escape')
      await assert.rejects(disk('target/a.txt'), { code: 'ENOENT' })
    }
    await open('a.txt', draft)
    await lines.locator('.view-line').first().click()
    assert.equal((await save(() => page.keyboard.press('Control+s'))).status, 'committed')
    assert.equal(await disk('a.txt'), draft)
    assert.equal(await disk('b.txt'), 'originalB')
    previous = draft
    console.log('PASS', tab, '切换文本资产时保留各自草稿并保存到原文件')
  }

  await edit('menuSave')
  await open('b.txt', 'originalB')
  assert.equal((await save(() => projectMenu(page, '保存'))).status, 'committed')
  assert.equal(await disk('a.txt'), 'menuSave')
  assert.equal(await disk('b.txt'), 'originalB')

  // 趁远端修改还没显示出来时在本地输入
  await page.getByRole('tab', { name: '游戏性', exact: true }).click()
  await open('a.txt', 'menuSave')
  const refreshing = url => url.pathname === '/api/files/content' && url.searchParams.get('path') === 'assets/a.txt'
  await page.route(refreshing, async route => {
    const response = await route.fetch()
    await edit('local')
    await route.fulfill({ response })
  }, { times: 1 })
  await h.commit(owner.token, [
    { path: 'assets/a.txt', content: 'otherAuthor' },
    { path: 'assets/refresh.txt', content: 'ready' },
  ])
  await h.release(owner.token)
  await manager.locator('[data-asset-path="assets/refresh.txt"]').waitFor({ timeout: 10000 })
  await open('b.txt', 'originalB')
  await open('a.txt', 'local')
  const conflict = await save(() => projectMenu(page, '保存'))
  assert.equal(conflict.error?.code, 'conflict')
  assert.equal(await disk('a.txt'), 'otherAuthor')
  await lines.getByText('local', { exact: true }).waitFor()
  console.log('PASS 远端刷新时输入的草稿不会覆盖其他作者的内容')
} finally {
  await browser?.close()
  await h.stop()
}
