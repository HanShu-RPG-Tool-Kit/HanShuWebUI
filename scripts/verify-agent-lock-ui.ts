/** SSR 冒烟：锁状态驱动资产管理器的删除按钮与 AssetPreview 的只读提示。 */
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AssetManagerPanel } from '../src/workspaces/assetManager/AssetManagerPanel'
import { AssetPreview } from '../src/AssetPreview'
import type { Project } from '../src/workspace'

const LANG = 'assets/序章.lang'
const EN = 'assets/序章-en.lang'
const project = {
  id: 'p1',
  name: 'P',
  collapsed: false,
  assetsCollapsed: false,
  scripts: [],
  assetFolders: [],
  assets: [
    { id: 'a1', path: LANG, mime: 'application/json', size: 10, updatedAt: 0 },
    { id: 'a2', path: EN, mime: 'application/json', size: 10, updatedAt: 0 },
  ],
} as unknown as Project

const noop = () => {}
const html = renderToStaticMarkup(
  createElement(AssetManagerPanel, {
    project,
    isLocked: (path) => path === LANG,
    onTransfer: async () => {},
    onOpenAsset: noop,
    onDeleteAsset: noop,
    onNewAssetFolder: noop,
    onDeleteAssetFolder: noop,
    onImportAssets: noop,
    onDropIntoFolder: noop,
    dock: {},
  }),
)
assert.match(html, /title="Agent 正在使用，请等解锁后再试" disabled=""/, '锁定资产禁止删除')
assert.match(html, /title="删除资产">/, '其他资产仍可删除')

const preview = renderToStaticMarkup(
  createElement(AssetPreview, {
    packageId: 'p1',
    asset: { id: 'a1', path: LANG, mime: 'application/json', size: 10, updatedAt: 0 },
    onSaveText: noop,
    readOnly: true,
  }),
)
assert.ok(preview.includes('只读：Agent 使用中'), '锁期间显示只读说明')
assert.ok(!preview.includes('asset-preview-save'), '锁期间不显示保存入口')

console.log('通过：资产管理器按文件锁禁用删除，AssetPreview 显示只读提示')
