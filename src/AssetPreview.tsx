import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Editor from '@monaco-editor/react'
import { getProjectSession, useProjectSession } from './project/projectSession'
import type { ProjectClient } from './project/serviceClient'
import type { AssetFile } from './workspace'
import { editorLanguageForFile, findAsset } from './workspace'
import {
  assetFileName,
  isAudioAsset,
  isImageAsset,
  isJsonAsset,
  isTextAsset,
} from './assets/paths'
import { getAssetBlob } from './assets/idb'
import { HANSHU_THEME_ID, registerHanshuLanguage } from './monaco/hanshuLanguage'

type AssetPreviewProps = {
  packageId: string
  asset: AssetFile
  /**
   * 文本/JSON 资产（`.lang`、`.voice`）的保存回调。
   * 提供后文本资产用**可写** JSON 编辑器打开；不提供则只读呈现。
   */
  onSaveText?: (content: string) => void | Promise<void>
  /**
   * 只读：仍用 Monaco 呈现文本资产（可看语法高亮、可滚动），但不可编辑、不显示保存入口。
   * 用于 Agent 持锁期间（文档 D2：锁只对被锁的文件生效）。
   */
  readOnly?: boolean
}

/** 只读呈现时尽量格式化；解析失败就原样显示（损坏的 lang 也要能看见） */
function formatJsonText(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

/** JSON 资产的语法错误信息；合法或不要求校验时返回 null */
function jsonErrorOf(raw: string, enabled: boolean): string | null {
  if (!enabled) return null
  try {
    JSON.parse(raw)
    return null
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

const noSubscription = () => () => {}

export function AssetPreview(props: AssetPreviewProps) {
  const client = useProjectSession().binding?.handle.client
  // 切换资产时不能沿用上个文件的正文和撤销记录
  const key = JSON.stringify([client?.snapshot.session.id, props.packageId, props.asset.id, props.asset.path])
  return <AssetContent key={key} {...props} client={client} />
}

function AssetContent({
  client,
  packageId,
  asset,
  onSaveText,
  readOnly = false,
}: AssetPreviewProps & { client?: ProjectClient }) {
  const [url, setUrl] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const drafts = client?.assetTextDrafts
  const draft = useSyncExternalStore(
    drafts?.subscribe ?? noSubscription,
    () => drafts?.get(asset.path, asset.id),
    () => undefined,
  )
  const [error, setError] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)
  const json = isJsonAsset(asset.path, asset.mime)
  const texty = isTextAsset(asset.path, asset.mime)
  /** 文本资产有保存入口时用 Monaco；被 Agent 锁住时 Monaco 只读 */
  const showEditor = texty && onSaveText != null
  const editable = showEditor && !readOnly && !!client && client.snapshot.role !== 'viewer'

  useEffect(() => {
    let cancelled = false
    setError(null)
    setUrl(null)
    setText(null)

    void (async () => {
      try {
        const blob = await getAssetBlob(packageId, asset.path)
        if (cancelled) return
        if (!blob) {
          setError('找不到资产数据（可能已被清除）')
          return
        }
        // 文本资产直接把内容读出来（音频/图片仍走 object URL）
        if (isTextAsset(asset.path, asset.mime)) {
          const raw = await blob.text()
          if (cancelled) return
          setText(raw)
        }
        const next = URL.createObjectURL(blob)
        if (urlRef.current) URL.revokeObjectURL(urlRef.current)
        urlRef.current = next
        setUrl(next)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err))
        }
      }
    })()

    return () => {
      cancelled = true
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
  }, [packageId, asset.id, asset.path, asset.mime, asset.updatedAt])

  const name = assetFileName(asset.path)
  const audio = isAudioAsset(asset.path, asset.mime)
  const image = isImageAsset(asset.path, asset.mime)
  const current = draft?.text ?? text ?? ''
  const syntaxError = draft?.error

  const editText = (next: string | undefined) => {
    if (!editable || !client || !onSaveText) return
    const value = next ?? ''
    client.assetTextDrafts.set(asset.path, value === text ? undefined : {
      assetId: asset.id,
      text: value,
      error: jsonErrorOf(value, json),
      save: content => {
        const live = getProjectSession()
        if (live.binding?.handle.client !== client || findAsset(live.workspace, asset.id)?.asset.path !== asset.path) {
          throw new Error('工程或资产已切换  原草稿未写入')
        }
        return onSaveText(content)
      },
    })
  }

  return (
    <div className="asset-preview">
      {error && <p className="asset-preview-error">{error}</p>}
      {!error && !url && <p className="asset-preview-loading">加载中…</p>}
      {url && audio && (
        <audio className="asset-preview-audio" controls src={url} />
      )}
      {url && image && (
        <img className="asset-preview-image" src={url} alt={name} />
      )}
      {url && syntaxError && (
        <p className="asset-preview-error">JSON 语法错误：{syntaxError}</p>
      )}
      {readOnly && showEditor && (
        <p role="status" title="Agent 正在使用该语言文件；锁释放后自动恢复编辑">
          只读：Agent 使用中
        </p>
      )}
      {url && !audio && !image && showEditor && (
        <div className="asset-preview-editor">
          <Editor
            height="100%"
            language={editorLanguageForFile(asset.path)}
            theme={HANSHU_THEME_ID}
            beforeMount={registerHanshuLanguage}
            value={current}
            onChange={editText}
            options={{
              readOnly: !editable,
              minimap: { enabled: false },
              fontSize: 13,
              scrollBeyondLastLine: false,
              tabSize: 2,
              automaticLayout: true,
              wordWrap: 'on',
            }}
          />
        </div>
      )}
      {url && !audio && !image && !showEditor && texty && (
        <pre className="asset-preview-text">
          {json ? formatJsonText(text ?? '') : text ?? ''}
        </pre>
      )}
      {url && !audio && !image && !texty && (
        <p className="asset-preview-hint">
          已存入包内资产。此类型暂无预览，导出工程包时会原样带上。
        </p>
      )}
    </div>
  )
}
