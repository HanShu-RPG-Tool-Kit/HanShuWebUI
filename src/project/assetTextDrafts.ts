import type { EditTransactions } from './editTransactions'

type Draft = {
  assetId: string
  text: string
  error: string | null
  save: (text: string) => void | Promise<void>
}

// 草稿跟着工程走  关掉页签也能找回没保存的内容
export class AssetTextDrafts {
  private readonly drafts = new Map<string, Draft>()
  private readonly listeners = new Set<() => void>()
  private readonly transactions: EditTransactions

  constructor(transactions: EditTransactions) {
    this.transactions = transactions
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  paths() {
    return [...this.drafts.keys()]
  }

  has(path: string) {
    return this.drafts.has(path)
  }

  get(path: string, assetId: string) {
    const draft = this.drafts.get(path)
    return draft?.assetId === assetId ? draft : undefined
  }

  set(path: string, draft: Draft | undefined) {
    const previousSize = this.drafts.size
    if (draft) this.drafts.set(path, draft)
    else if (!this.drafts.delete(path)) return
    if (previousSize !== this.drafts.size) this.transactions.setEditorDirty('asset-preview', this.paths())
    for (const listener of this.listeners) listener()
  }

  async flush() {
    const pending = [...this.drafts]
    for (const [path, draft] of pending) {
      if (draft.error) throw new Error(path + ' JSON 语法错误 ' + draft.error)
    }
    for (const [path, draft] of pending) {
      if (this.drafts.get(path) !== draft) continue
      await draft.save(draft.text)
      // 等待缓存写入时用户可能又改了这个文件
      if (this.drafts.get(path) === draft) this.set(path, undefined)
    }
  }
}
