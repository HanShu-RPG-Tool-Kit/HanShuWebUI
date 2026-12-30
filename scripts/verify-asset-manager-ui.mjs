import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import JSZip from 'jszip'
import { harness } from './collaboration-harness.mjs'
import { loginProject, projectMenu } from './project-ui-helpers.mjs'
const h = await harness(true)
let browser
try {
 const owner = await h.login(h.credential, 'asset benchmark')
 const editor = await h.api(owner.token, '/api/subjects', 'POST', {name:'Asset editor',kind:'human',role:'editor'})
 await h.commit(owner.token, [
  {path:'assets/source/probe.ogg',content:'ogg benchmark bytes'},
  {path:'assets/target/keep.txt',content:'keep'},
  {path:'assets/move.txt',content:'move'},
  {path:'assets/copy.txt',content:'copy'},
 ])
 await h.release(owner.token)
 browser = await chromium.launch({headless:true, channel:process.platform === 'win32' ? 'msedge' : undefined})
 console.log('Asset manager:', browser.version(), process.platform)
 const page = await browser.newPage({viewport:{width:1600,height:1000}})
 await loginProject(page, h.base, editor.credential, 'assets')
 const pane = page.locator('.app-workspace-pane.active')
 const manager = pane.locator('.asset-manager')
 async function showManager(tab) {
  await page.getByRole('tab', {name:tab, exact:true}).click()
  if (!await manager.isVisible()) {
   await page.getByRole('navigation',{name:'主菜单'}).getByRole('button',{name:'查看',exact:true}).click()
   await page.getByRole('menuitemcheckbox',{name:'资产管理器',exact:true}).click()
  }
  await manager.waitFor()
 }
 await showManager('剧本')
 const open = async path => { await manager.locator(`.asset-manager-folder-row button[title="${path}"]`).click() }
 const row = path => manager.locator(`.asset-manager-entry[data-asset-path="${path}"]`)
 const menu = async (locator, label) => { await locator.click({button:'right'}); await page.getByRole('menuitem',{name:label,exact:true}).click() }
 await open('assets/source')
 await row('assets/source/probe.ogg').waitFor()
 await menu(row('assets/source/probe.ogg'), '复制')
 await open('assets/target')
 await manager.getByRole('button',{name:'粘贴',exact:true}).click()
 await row('assets/target/probe.ogg').waitFor()
 assert.equal(await readFile(join(h.root,'assets/target/probe.ogg'),'utf8'), 'ogg benchmark bytes')
 // Same-name copy must preserve the original.
 await manager.getByRole('button',{name:'粘贴',exact:true}).click()
 await row('assets/target/probe (1).ogg').waitFor()
 await menu(row('assets/target/probe (1).ogg'), '剪切')
 await open('assets/source')
 await manager.getByRole('button',{name:'粘贴',exact:true}).click()
 await row('assets/source/probe (1).ogg').waitFor()
 await assert.rejects(readFile(join(h.root,'assets/target/probe (1).ogg')))
 // 在资产管理器里用快捷键复制粘贴
 await row('assets/source/probe.ogg').click()
 await manager.focus()
 await page.keyboard.press('Control+c')
 await open('assets/target')
 await manager.focus()
 await page.keyboard.press('Control+v')
 await row('assets/target/probe (1).ogg').waitFor()
 assert.equal(await readFile(join(h.root,'assets/target/probe (1).ogg'),'utf8'), 'ogg benchmark bytes')
 await open('assets/source')
 // Browser download preserves bytes/name.
 const downloadEvent = page.waitForEvent('download')
 await menu(row('assets/source/probe.ogg'), '下载')
 const download = await downloadEvent
 assert.equal(download.suggestedFilename(), 'probe.ogg')
 assert.equal(await readFile(await download.path(),'utf8'), 'ogg benchmark bytes')
 // External file paste must import actual bytes through S.
 await manager.evaluate(element => {
  const clipboardData = new DataTransfer(); clipboardData.items.add(new File(['pasted bytes'],'external.txt',{type:'text/plain'}));
  element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 })
 await row('assets/source/external.txt').waitFor()
 assert.equal(await readFile(join(h.root,'assets/source/external.txt'),'utf8'), 'pasted bytes')
 // Folder copy, preserving relative paths.
 await open('assets')
 await menu(row('assets/source'), '复制')
 await open('assets/target')
 await manager.getByRole('button',{name:'粘贴',exact:true}).click()
 await row('assets/target/source').waitFor()
 assert.equal(await readFile(join(h.root,'assets/target/source/probe.ogg'),'utf8'), 'ogg benchmark bytes')
 await menu(row('assets/target/source'), '剪切')
 await open('assets')
 await manager.getByRole('button',{name:'粘贴',exact:true}).click()
 await row('assets/source (1)').waitFor()
 assert.equal(await readFile(join(h.root,'assets/source (1)/probe.ogg'),'utf8'), 'ogg benchmark bytes')
 await assert.rejects(readFile(join(h.root,'assets/target/source/probe.ogg')))
 console.log('PASS asset copy/cut/collision/folder/download/paste with real S persistence')

 // 右边列表里的子文件夹和左边目录树指向同一个目录
 const target = row('assets/target').getByRole('button')
 async function drop(action) {
  const [response] = await Promise.all([
   page.waitForResponse(r => r.url().endsWith('/api/files/commit') && r.request().method() === 'POST', {timeout:5000}),
   action(),
  ])
  assert.equal((await response.json()).status, 'committed')
 }
 await drop(() => row('assets/move.txt').dragTo(target))
 await row('assets/move.txt').waitFor({state:'detached'})
 assert.equal(await readFile(join(h.root,'assets/target/move.txt'),'utf8'), 'move')
 await assert.rejects(readFile(join(h.root,'assets/move.txt')), {code:'ENOENT'})
 await page.keyboard.down('Control')
 try {
  await drop(() => row('assets/copy.txt').dragTo(target))
 } finally {
  await page.keyboard.up('Control')
 }
 assert.equal(await readFile(join(h.root,'assets/copy.txt'),'utf8'), 'copy')
 assert.equal(await readFile(join(h.root,'assets/target/copy.txt'),'utf8'), 'copy')
 await drop(() => target.evaluate(element => {
  const dataTransfer = new DataTransfer()
  dataTransfer.items.add(new File(['import'], 'dropped.txt', {type:'text/plain'}))
  element.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer}))
 }))
 assert.equal(await readFile(join(h.root,'assets/target/dropped.txt'),'utf8'), 'import')
 await assert.rejects(readFile(join(h.root,'assets/dropped.txt')), {code:'ENOENT'})
 console.log('PASS 移动复制和外部文件导入都落到选中的子目录')

 // 直接下载工程包来核对压缩包里的文件
 await page.evaluate(() => { window.showSaveFilePicker = undefined })
 for (const tab of ['游戏性', '视听效果']) {
  await showManager(tab)
  await open('assets')
  const names = [1, 2, 3].map(i => tab + i + '.txt')
  const chooser = page.waitForEvent('filechooser')
  await menu(manager.locator('.asset-manager-folder-row button[title="assets"]'), '导入到这里')
  await (await chooser).setFiles(names.map(name => ({name, mimeType:'text/plain', buffer:Buffer.from(name)})))
  await row('assets/' + names[2]).waitFor()
  const download = page.waitForEvent('download')
  await projectMenu(page, '导出工程包')
  const archive = await download
  const zip = await JSZip.loadAsync(await readFile(await archive.path()))
  for (const name of names) {
   const path = 'assets/' + name
   assert.equal(await readFile(join(h.root, path), 'utf8'), name)
   assert.equal(await row(path).isVisible(), true, tab + ' 列表缺少 ' + name)
   const entry = zip.file('统一工程验收/' + path)
   assert.ok(entry, tab + ' 工程包缺少 ' + name)
   assert.equal(await entry.async('string'), name)
  }
  await page.locator('.collab-orb[title^="所有修改已保存"]').waitFor({state:'attached', timeout:5000})
  console.log('PASS', tab, '批量导入后列表和工程包都包含全部文件')
 }
} finally { await browser?.close(); await h.stop() }
