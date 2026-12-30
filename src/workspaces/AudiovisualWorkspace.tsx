import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from 'react'
import { StatusBarSlots } from '../chrome'
import { AssetPreview } from '../AssetPreview'
import { assetFileName } from '../assets/paths'
import { ExplorerIcon, fileIconKind } from '../explorerIcons'
import {
  allocateNewFileBase,
  findNewFileType,
  newFileName,
  validateNewFileBase,
} from '../newFileTypes'
import { notify } from '../activity'
import { ServiceError } from '../collab/protocol'
import {
  commitOrganization,
  organizationEdits,
  placeSource,
  relocatedExplorer,
  withExplorer,
} from '../explorerShell'
import { emptyOrganization } from '../project/explorerOrganization'
import { FilePresenceBar } from '../project/FilePresenceBar'
import { setBoundProject } from '../project/bindingBus'
import { saveProjectToDirectory } from '../project/projectFs'
import { createProjectFileBridge } from '../project/projectFileBridge'
import {
  registerWorkspaceFileBridge,
  type WorkspaceFileBridge,
} from '../project/projectHost'
import { activateBuiltinPlugins, pluginLoader } from '../app/pluginLoader'
import type { PanelContribution, PanelHostProps } from '../plugin-sdk'
import { loadLocale } from '../storage'
import {
  getProjectSession,
  setProjectSession,
  useProjectSession,
} from '../project/projectSession'
import { alertDialog, confirmDialog } from '../ui/dialogs'
import { useViewFlags } from '../ui/viewFlags'
import { EditorDock, resetEditorDock } from '../ui/EditorDock'
import { PanelDock, resetPanelDock, type DockPanelSpec } from '../ui/PanelDock'
import {
  createScript,
  findAsset,
  saveWorkspace,
  sourcePathOf,
  type SourceFile,
  type Workspace,
} from '../workspace'
import { AssetManagerPanel } from './assetManager/AssetManagerPanel'
import { createAssetActions } from './assetManager/assetActions'
import { assetPageKey, parseAssetPageKey } from './assetManager/assetPage'
import { audiovisualViewFlags } from './audiovisual/viewFlags'
import { AudiovisualExplorer } from './audiovisual/AudiovisualExplorer'
import { audiovisualSources } from './audiovisual/explorerCategories'
import { BossbarDesignView } from './audiovisual/bossbar/editor/BossbarDesignView'
import { createBossbar, parseBossbar, stringifyBossbar } from './audiovisual/bossbar'
import './AudiovisualWorkspace.css'

const DOCK_KEY = 'hanshu.audiovisualDock.v1'
const EDITOR_DOCK_KEY = 'hanshu.audiovisualEditorDock.v1'
const UI_KEY = 'hanshu.audiovisualUi.v1'
const BOSSBAR_EXT = '.bossbar'
const AGENT_OPEN_KEY = 'hanshu.agentOpen.audiovisual'

function loadAgentOpen(): boolean {
  try {
    return localStorage.getItem(AGENT_OPEN_KEY) === 'true'
  } catch {
    return false
  }
}

function saveAgentOpen(open: boolean) {
  try {
    localStorage.setItem(AGENT_OPEN_KEY, String(open))
  } catch {
    /* 无痕模式只保留内存 */
  }
}

type UiState = {
  openKeys: string[]
  activeKey: string | null
  pinnedKeys: string[]
}

function loadUi(): UiState {
  try {
    const raw = localStorage.getItem(UI_KEY)
    if (!raw) return { openKeys: [], activeKey: null, pinnedKeys: [] }
    const parsed = JSON.parse(raw) as Partial<UiState>
    return {
      openKeys: Array.isArray(parsed.openKeys) ? parsed.openKeys.filter((item): item is string => typeof item === 'string') : [],
      activeKey: typeof parsed.activeKey === 'string' ? parsed.activeKey : null,
      pinnedKeys: Array.isArray(parsed.pinnedKeys) ? parsed.pinnedKeys.filter((item): item is string => typeof item === 'string') : [],
    }
  } catch {
    return { openKeys: [], activeKey: null, pinnedKeys: [] }
  }
}

function saveUi(state: UiState) {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(state))
  } catch {
    /* 无痕模式只保留内存 */
  }
}

function isBossbar(file: SourceFile) {
  return file.name.toLowerCase().endsWith(BOSSBAR_EXT)
}

function withScripts(workspace: Workspace, scripts: SourceFile[]): Workspace {
  const pkg = workspace.packages[0]
  if (!pkg) return workspace
  return {
    ...workspace,
    packages: [{ ...pkg, scripts }],
  }
}

function replaceScript(workspace: Workspace, id: string, patch: Partial<SourceFile>): Workspace {
  const pkg = workspace.packages[0]
  if (!pkg) return workspace
  return withScripts(
    workspace,
    pkg.scripts.map((script) => (script.id === id ? { ...script, ...patch, updatedAt: Date.now() } : script)),
  )
}

export type AudiovisualWorkspaceHandle = {
  handleMenuAction: (item: string) => void
}

export function AudiovisualWorkspace({
  active,
  workspaceRef,
}: {
  active: boolean
  workspaceRef?: Ref<AudiovisualWorkspaceHandle>
}) {
  const session = useProjectSession()
  const client = session.binding?.handle.client
  const projectBound = Boolean(session.binding)
  /** 新建 / 改名 / 删除要可写连接；正文草稿允许本机先改（与剧本源码编辑一致）。 */
  const structureReadOnly = !client?.writable
  const viewerOnly = client?.snapshot.role === 'viewer'
  const [ui, setUi] = useState(loadUi)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(busy)
  busyRef.current = busy
  const [agentOpen, setAgentOpen] = useState(loadAgentOpen)
  const [agentRunning, setAgentRunning] = useState(false)
  const [agentLockedPaths, setAgentLockedPaths] = useState<readonly string[]>([])
  const [pluginPanels, setPluginPanels] = useState<PanelContribution[]>([])
  const localeRef = useRef(loadLocale())
  const activeAgentPathRef = useRef<string | null>(null)
  const projectHostBridgeRef = useRef<WorkspaceFileBridge | null>(null)
  const structuralPendingRef = useRef(false)
  const saveAttemptRef = useRef(0)
  const tabsHydratedRef = useRef(false)

  const files = useMemo(
    () => (session.workspace.packages[0]?.scripts ?? []).filter(isBossbar),
    [session.workspace],
  )
  const explorerFiles = useMemo(
    () => audiovisualSources(session.workspace.packages[0]?.scripts ?? []),
    [session.workspace],
  )
  const fileById = useMemo(() => new Map(files.map((file) => [file.id, file])), [files])

  useEffect(() => {
    const hydrated = session.workspace.packages.length > 0
    if (!hydrated && !tabsHydratedRef.current) return
    if (hydrated) tabsHydratedRef.current = true
    const known = new Set(files.map((file) => file.id))
    setUi((previous) => {
      const openKeys = previous.openKeys.filter((key) => known.has(key))
      const pinnedKeys = previous.pinnedKeys.filter((key) => openKeys.includes(key))
      const activeKey =
        previous.activeKey && openKeys.includes(previous.activeKey)
          ? previous.activeKey
          : (openKeys[0] ?? null)
      const next = { openKeys, activeKey, pinnedKeys }
      if (
        next.openKeys.join('\0') === previous.openKeys.join('\0') &&
        next.activeKey === previous.activeKey &&
        next.pinnedKeys.join('\0') === previous.pinnedKeys.join('\0')
      ) {
        return previous
      }
      saveUi(next)
      return next
    })
  }, [files, session.workspace.packages.length])

  const updateUi = useCallback((change: UiState | ((previous: UiState) => UiState)) => {
    setUi((previous) => {
      const next = typeof change === 'function' ? change(previous) : change
      saveUi(next)
      return next
    })
  }, [])

  const openFile = useCallback(
    (id: string) => {
      const live = getProjectSession()
      if (live.workspace.activeAssetId) {
        setProjectSession({ workspace: { ...live.workspace, activeAssetId: null } })
      }
      updateUi((previous) => ({
        ...previous,
        openKeys: previous.openKeys.includes(id) ? previous.openKeys : [...previous.openKeys, id],
        activeKey: id,
      }))
    },
    [updateUi],
  )

  const closePages = useCallback(
    (ids: string[], nextActiveId?: string) => {
      const closing = new Set(ids)
      updateUi((previous) => {
        const openKeys = previous.openKeys.filter((key) => !closing.has(key))
        const pinnedKeys = previous.pinnedKeys.filter((key) => openKeys.includes(key))
        const activeKey =
          nextActiveId && openKeys.includes(nextActiveId)
            ? nextActiveId
            : previous.activeKey && openKeys.includes(previous.activeKey)
              ? previous.activeKey
              : (openKeys[0] ?? null)
        return { openKeys, activeKey, pinnedKeys }
      })
    },
    [updateUi],
  )

  const changeSource = useCallback(
    (id: string, content: string) => {
      if (viewerOnly || structuralPendingRef.current) return
      const live = getProjectSession()
      if (live.binding?.handle.client !== client || live.binding?.handle.client.snapshot.role === 'viewer') return
      const current = live.workspace.packages[0]?.scripts.find((script) => script.id === id)
      if (!current || current.detached || current.content === content) return
      setProjectSession({ workspace: replaceScript(live.workspace, id, { content }) })
    },
    [client, viewerOnly],
  )

  const createBossbarFile = useCallback((folderKey: string | null = null) => {
    if (structureReadOnly) return
    const type = findNewFileType('bossbar')
    if (!type) return
    const live = getProjectSession()
    const pkg = live.workspace.packages[0]
    if (!pkg) {
      notify('请先打开工程', { kind: 'error' })
      return
    }
    const occupied = (base: string) =>
      pkg.scripts.some(
        (script) => script.name.toLowerCase() === newFileName(type, base).toLowerCase(),
      )
    const base = allocateNewFileBase(type, occupied)
    const error = validateNewFileBase(type, base)
    if (error) {
      notify(error, { kind: 'error' })
      return
    }
    const name = newFileName(type, base)
    const script = createScript(name, stringifyBossbar(createBossbar(base)))
    setProjectSession({
      workspace: {
        ...withScripts(live.workspace, [...pkg.scripts, script]),
        activeScriptId: script.id,
      },
    })
    openFile(script.id)
    // 未保存的新文件也可先登记归属；其他窗口在源文件提交前只看到空文件夹
    if (folderKey) {
      void commitOrganization(placeSource(pkg.explorer ?? emptyOrganization(), sourcePathOf(script), folderKey)).catch(
        (error) => notify('文件夹归属未提交', { kind: 'error', detail: String(error) }),
      )
    }
  }, [openFile, structureReadOnly])

  const renameFile = useCallback(
    (id: string, base: string): string | null => {
      if (structureReadOnly) return '只读工程'
      const type = findNewFileType('bossbar')
      if (!type) return '缺少类型注册'
      const baseError = validateNewFileBase(type, base)
      if (baseError) return baseError
      const live = getProjectSession()
      const binding = live.binding
      const pkg = live.workspace.packages[0]
      const current = pkg?.scripts.find((script) => script.id === id)
      if (!pkg || !current) return '文件不存在'
      const nextName = newFileName(type, base)
      if (nextName.toLowerCase() === current.name.toLowerCase()) return null
      if (
        pkg.scripts.some(
          (script) =>
            script.id !== id && script.name.toLowerCase() === nextName.toLowerCase(),
        )
      ) {
        return `「${nextName}」已经存在`
      }
      const command = { path: sourcePathOf(current), destination: sourcePathOf({ name: nextName }) }
      const relocated = relocatedExplorer(live.workspace, [command])
      const onServer = Boolean(binding?.handle.client.entry(sourcePathOf(current)))
      if (!onServer || !binding) {
        setProjectSession({ workspace: replaceScript(live.workspace, id, { name: nextName }) })
        if (relocated && binding) {
          void commitOrganization(relocated).catch((error) =>
            notify('文件夹归属未提交', { kind: 'error', detail: String(error) }),
          )
        }
        return null
      }
      try {
        parseBossbar(current.content)
      } catch (error) {
        return `改名前须修正源码：${error instanceof Error ? error.message : String(error)}`
      }
      structuralPendingRef.current = true
      setBusy(true)
      void binding.handle.client
        .sourceCommands([{ ...command, content: current.content }], organizationEdits(relocated))
        .then(() => {
          if (getProjectSession().binding?.handle.client !== binding.handle.client) return
          const renamed = replaceScript(getProjectSession().workspace, id, { name: nextName })
          const placed = relocatedExplorer(renamed, [command])
          setProjectSession({ workspace: placed ? withExplorer(renamed, placed) : renamed })
        })
        .catch((error) => {
          notify(
            error instanceof ServiceError && error.code === 'commit_uncertain'
              ? '改名结果待确认'
              : '改名未提交',
            { kind: 'error', detail: String(error) },
          )
        })
        .finally(() => {
          structuralPendingRef.current = false
          setBusy(false)
        })
      return null
    },
    [structureReadOnly],
  )

  const deleteFiles = useCallback(
    (ids: string[]) => {
      if (structureReadOnly) return
      const live = getProjectSession()
      const binding = live.binding
      const targets = (live.workspace.packages[0]?.scripts ?? []).filter((script) => ids.includes(script.id))
      if (!targets.length) return
      void confirmDialog({
        title: '删除视听资源',
        message:
          targets.length === 1
            ? `删除「${targets[0]!.name}」？此操作提交后不可从本窗口撤销。`
            : `删除 ${targets.length} 个资源？此操作提交后不可从本窗口撤销。`,
        confirmLabel: '删除',
        danger: true,
      }).then((ok) => {
        if (!ok) return
        const removed = new Set(targets.map((script) => script.id))
        const commands = targets.map((script) => ({ path: sourcePathOf(script), destination: null }))
        const removeLocal = () => {
          const latest = getProjectSession()
          const pkg = latest.workspace.packages[0]
          if (!pkg) return
          const remaining = withScripts(latest.workspace, pkg.scripts.filter((script) => !removed.has(script.id)))
          const placed = relocatedExplorer(remaining, commands)
          setProjectSession({ workspace: placed ? withExplorer(remaining, placed) : remaining })
          closePages([...removed])
        }
        const serverCommands = binding
          ? commands.filter((command) => binding.handle.client.entry(command.path))
          : []
        if (!binding || !serverCommands.length) {
          const relocated = relocatedExplorer(live.workspace, commands)
          removeLocal()
          if (relocated && binding) {
            void commitOrganization(relocated).catch((error) =>
              notify('文件夹归属未提交', { kind: 'error', detail: String(error) }),
            )
          }
          return
        }
        structuralPendingRef.current = true
        setBusy(true)
        void binding.handle.client
          .sourceCommands(serverCommands, organizationEdits(relocatedExplorer(live.workspace, commands)))
          .then(() => {
            if (getProjectSession().binding?.handle.client !== binding.handle.client) return
            removeLocal()
          })
          .catch((error) => {
            notify(
              error instanceof ServiceError && error.code === 'commit_uncertain'
                ? '删除结果待确认'
                : '删除未提交',
              { kind: 'error', detail: String(error) },
            )
          })
          .finally(() => {
            structuralPendingRef.current = false
            setBusy(false)
          })
      })
    },
    [closePages, structureReadOnly],
  )

  const saveDraft = useCallback(async () => {
    if (agentRunning) {
      void alertDialog('Agent 正在运行，暂时不能保存。等这一轮结束（或点停止）再保存。')
      return
    }
    const live = getProjectSession()
    if (!live.binding) {
      notify('请先打开工程', { kind: 'error' })
      return
    }
    setBusy(true)
    const saveClient = live.binding.handle.client
    const attempt = ++saveAttemptRef.current
    try {
      saveWorkspace(live.workspace)
      const saved = await saveProjectToDirectory(live.binding, live.workspace)
      if (getProjectSession().binding?.handle.client !== saveClient) return
      setProjectSession({ binding: saved })
      setBoundProject(saved)
      projectHostBridgeRef.current?.notifySaved()
      notify('已保存到工程', { kind: 'success' })
    } catch (error) {
      notify('保存失败', {
        kind: 'error',
        detail: error instanceof Error ? error.message : String(error),
      })
    } finally {
      if (attempt === saveAttemptRef.current) setBusy(false)
    }
  }, [agentRunning])

  useImperativeHandle(
    workspaceRef,
    () => ({
      handleMenuAction(item) {
        if (item === 'agent-panel') {
          setAgentOpen((previous) => {
            const next = !previous
            saveAgentOpen(next)
            return next
          })
          return
        }
        if (item === 'save') {
          void saveDraft()
          return
        }
        if (item === 'asset-manager-panel') {
          audiovisualViewFlags.toggle('assetManager')
          return
        }
        if (item === 'editor-layout') {
          void confirmDialog({
            title: '编辑器布局',
            message: '恢复默认停靠布局？当前拖过的栏目位置会丢掉。',
            confirmLabel: '恢复',
          }).then((ok) => {
            if (ok) {
              resetPanelDock(DOCK_KEY)
              resetEditorDock(EDITOR_DOCK_KEY)
            }
          })
        }
      },
    }),
    [saveDraft],
  )

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveDraft()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, saveDraft])

  const view = useViewFlags(audiovisualViewFlags)
  /** assets/ 的写操作与剧本共用同一个能力模块（见 workspaces/assetManager）。 */
  const assetActions = createAssetActions({
    workspaceRef: { get current() { return getProjectSession().workspace } },
    projectRef: { get current() { return getProjectSession().binding } },
    commitWorkspace: (next) => setProjectSession({ workspace: next }),
  })
  const [openAssetIds, setOpenAssetIds] = useState<string[]>([])
  useEffect(() => {
    const activeId = session.workspace.activeAssetId
    if (!activeId || !findAsset(session.workspace, activeId)) return
    setOpenAssetIds((previous) => (previous.includes(activeId) ? previous : [...previous, activeId]))
  }, [session.workspace])
  useEffect(() => {
    setOpenAssetIds((previous) => {
      const next = previous.filter((id) => findAsset(session.workspace, id))
      return next.length === previous.length ? previous : next
    })
  }, [session.workspace])
  const openAssetPage = (assetId: string) => {
    assetActions.openAsset(assetId)
    setOpenAssetIds((previous) => (previous.includes(assetId) ? previous : [...previous, assetId]))
  }
  const clearActiveAsset = () => {
    const live = getProjectSession()
    if (!live.workspace.activeAssetId) return
    setProjectSession({ workspace: { ...live.workspace, activeAssetId: null } })
  }
  const project = session.workspace.packages[0] ?? null
  const activeFile = ui.activeKey ? fileById.get(ui.activeKey) ?? null : null
  const activeAssetHit = session.workspace.activeAssetId
    ? findAsset(session.workspace, session.workspace.activeAssetId)
    : null
  const presencePath = active && client
    ? activeAssetHit
      ? activeAssetHit.asset.path
      : activeFile && !activeFile.detached
        ? sourcePathOf(activeFile)
        : null
    : null

  activeAgentPathRef.current =
    activeFile && !activeFile.detached ? sourcePathOf(activeFile) : null
  const agentScope = session.binding?.manifest.id ?? project?.id ?? 'local'
  /** 平台文件通道：视听工作区只需向 Agent 暴露工程文本文件。 */
  const avFileBridge = useMemo(
    () =>
      createProjectFileBridge({
        workspaceId: 'audiovisual',
        getLocale: () => localeRef.current,
        isSaveBusy: () => busyRef.current,
        getActivePath: () => activeAgentPathRef.current,
        setReadOnlyPaths: (paths) => setAgentLockedPaths(paths),
        setRunActive: (active) => setAgentRunning(active),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  projectHostBridgeRef.current = avFileBridge
  useEffect(
    () => registerWorkspaceFileBridge(avFileBridge, agentScope),
    [avFileBridge, agentScope],
  )

  // 插件面板：工作区只从 loader 取贡献点，面板自己管理运行时（项目级单例）。
  useEffect(() => {
    const update = () => setPluginPanels(pluginLoader.panelsFor('audiovisual'))
    update()
    const unsubscribe = pluginLoader.subscribe(update)
    void activateBuiltinPlugins().then(update).catch((error) => {
      console.warn('[hanshu] 插件激活失败', error)
    })
    return unsubscribe
  }, [])

  const dockPanels: DockPanelSpec[] = [
    {
      id: 'explorer',
      title: '资源管理器',
      defaultPlacement: 'left',
      defaultSize: 280,
      minSize: 180,
      render: (dock) => (
        <AudiovisualExplorer
          files={explorerFiles}
          organization={projectBound ? (project?.explorer ?? emptyOrganization()) : null}
          activeId={ui.activeKey}
          readOnly={structureReadOnly || !projectBound}
          onOpen={openFile}
          onCreate={(category, folderKey) => {
            if (category === 'bossbar') createBossbarFile(folderKey)
          }}
          onRename={renameFile}
          onDelete={deleteFiles}
          onOrganize={(next, label) => {
            void commitOrganization(next).catch((error) =>
              notify(
                error instanceof ServiceError && error.code === 'commit_uncertain' ? `${label}结果待确认` : `${label}未提交`,
                { kind: 'error', detail: String(error) },
              ),
            )
          }}
          dock={dock}
        />
      ),
    },
    ...pluginPanels.map((panel): DockPanelSpec => {
      const Panel = panel.component as ComponentType<
        PanelHostProps & {
          contextLabel?: string
          onRunningChange?: (running: boolean) => void
        }
      >
      const isAgent = panel.id === 'agent'
      return {
        id: panel.id,
        title: panel.title,
        visible: isAgent ? agentOpen : (panel.defaultOpen ?? true),
        defaultPlacement: panel.placement ?? 'left',
        defaultSize: panel.defaultSize ?? 360,
        minSize: panel.minSize ?? 220,
        maxSize: panel.maxSize,
        render: (dock) => (
          <Panel
            open={isAgent ? agentOpen : true}
            onClose={() => {
              if (isAgent) {
                setAgentOpen(false)
                saveAgentOpen(false)
              }
            }}
            contextLabel={activeFile?.name ?? '视听效果'}
            placement={dock.placement}
            onTitlePointerDown={dock.onTitlePointerDown}
            onRedock={dock.onRedock}
          />
        ),
      }
    }),
    {
      id: 'asset-manager',
      title: '资产管理器',
      visible: view.assetManager,
      defaultPlacement: 'bottom',
      defaultSize: 260,
      minSize: 160,
      render: (dock) =>
        project ? (
          <AssetManagerPanel
            onTransfer={assetActions.transfer}
            project={project}
            activeAssetId={session.workspace.activeAssetId}
            onOpenAsset={openAssetPage}
            onDeleteAsset={assetActions.deleteAsset}
            onNewAssetFolder={assetActions.newFolder}
            onDeleteAssetFolder={assetActions.deleteFolder}
            onImportAssets={(packageId, files, targetDir) => {
              void assetActions.importAssets(packageId, files, targetDir)
            }}
            onDropIntoFolder={(_pkgId, dir, source) => {
              if (source.kind === 'asset') assetActions.moveAsset(source.assetId, _pkgId, dir)
            }}
            dock={dock}
          />
        ) : (
          <div className="asset-manager-empty">请先打开工程</div>
        ),
    },
  ]

  const filePages = ui.openKeys.flatMap((id) => {
    const file = fileById.get(id)
    if (!file) return []
    return [
      {
        id: file.id,
        title: file.name,
        tooltip: sourcePathOf(file),
        icon: (
          <span className="editor-dock-file-icon">
            <ExplorerIcon kind="bossbar" />
          </span>
        ),
      },
    ]
  })
  const assetPages = openAssetIds.flatMap((assetId) => {
    const hit = findAsset(session.workspace, assetId)
    if (!hit) return []
    return [
      {
        id: assetPageKey(assetId),
        title: assetFileName(hit.asset.path),
        tooltip: hit.asset.path,
        icon: (
          <span className="editor-dock-file-icon">
            <ExplorerIcon kind={fileIconKind(hit.asset.path)} />
          </span>
        ),
      },
    ]
  })
  const editorPages = [...filePages, ...assetPages]
  const activeEditorId =
    session.workspace.activeAssetId && openAssetIds.includes(session.workspace.activeAssetId)
      ? assetPageKey(session.workspace.activeAssetId)
      : ui.activeKey

  return (
    <section className="audiovisual-workspace" aria-label="视听效果工作区">
      <PanelDock storageKey={DOCK_KEY} panels={dockPanels}>
        <main className="av-main">
          {presencePath && (
            <FilePresenceBar
              key={`${client!.snapshot.session.id}:${presencePath}`}
              client={client!}
              path={presencePath}
              mode="optimistic"
              label={
                activeAssetHit
                  ? assetFileName(activeAssetHit.asset.path)
                  : activeFile?.name
              }
            />
          )}
          {editorPages.length ? (
            <EditorDock
              storageKey={EDITOR_DOCK_KEY}
              pages={editorPages}
              activeId={activeEditorId}
              onActivate={(id) => {
                const assetId = parseAssetPageKey(id)
                if (assetId) {
                  openAssetPage(assetId)
                  return
                }
                openFile(id)
              }}
              onClose={(id) => {
                const assetId = parseAssetPageKey(id)
                if (assetId) {
                  setOpenAssetIds((previous) => previous.filter((item) => item !== assetId))
                  if (session.workspace.activeAssetId === assetId) clearActiveAsset()
                  return
                }
                closePages([id])
              }}
              onCloseMany={(ids, nextActiveId) => {
                const assetIds = ids.flatMap((id) => {
                  const assetId = parseAssetPageKey(id)
                  return assetId ? [assetId] : []
                })
                const fileIds = ids.filter((id) => !parseAssetPageKey(id))
                if (assetIds.length) {
                  setOpenAssetIds((previous) => previous.filter((item) => !assetIds.includes(item)))
                  if (session.workspace.activeAssetId && assetIds.includes(session.workspace.activeAssetId)) {
                    clearActiveAsset()
                  }
                }
                if (fileIds.length) {
                  closePages(
                    fileIds,
                    nextActiveId && !parseAssetPageKey(nextActiveId) ? nextActiveId : undefined,
                  )
                }
                if (nextActiveId) {
                  const nextAssetId = parseAssetPageKey(nextActiveId)
                  if (nextAssetId) openAssetPage(nextAssetId)
                }
              }}
              enableTabMenu
              initialPinnedIds={ui.pinnedKeys}
              onPinnedChange={(ids) =>
                updateUi((previous) => ({
                  ...previous,
                  pinnedKeys: ids.filter((id) => previous.openKeys.includes(id)),
                }))
              }
              renderPage={(id) => {
                const assetId = parseAssetPageKey(id)
                if (assetId) {
                  const hit = findAsset(session.workspace, assetId)
                  if (!hit) return null
                  return (
                    <div
                      className="av-editor-pane asset-mode"
                      onPointerDownCapture={() => {
                        if (session.workspace.activeAssetId !== assetId) openAssetPage(assetId)
                      }}
                    >
                      <AssetPreview
                        packageId={hit.pkg.id}
                        asset={hit.asset}
                        onSaveText={(content) => assetActions.saveTextAsset(assetId, content)}
                      />
                    </div>
                  )
                }
                const file = fileById.get(id)
                if (!file) return null
                const agentLocked = agentLockedPaths.includes(sourcePathOf(file))
                return (
                  <div
                    className="av-editor-pane"
                    onPointerDownCapture={() => {
                      if (file.id !== ui.activeKey) openFile(file.id)
                    }}
                  >
                    {file.detached && (
                      <p className="av-banner" role="status">
                        资源已从工程移除，草稿仅保留在本机；普通保存不会重新创建它。
                      </p>
                    )}
                    <div className="av-design-host">
                        <BossbarDesignView
                          key={`${project?.id ?? 'unbound'}:${file.id}`}
                          fileId={file.id}
                          fileName={file.name}
                          content={file.content}
                          readOnly={viewerOnly || Boolean(file.detached) || agentLocked}
                          projectId={project?.id ?? 'unbound'}
                          active={active && ui.activeKey === file.id}
                          onChange={(content) => {
                            if (!viewerOnly && !file.detached && !agentLocked) changeSource(file.id, content)
                          }}
                        />
                      </div>
                  </div>
                )
              }}
            />
          ) : (
            <div className="av-empty">
              <span className="av-empty-icon">▣</span>
              <h2>视听效果</h2>
              <p>从左侧打开或新建血条。</p>
            </div>
          )}
        </main>
      </PanelDock>
      <StatusBarSlots
        active={active}
        left={
          <span>
            {!projectBound
              ? '需要工程目录'
              : busy
                ? '正在保存…'
                : viewerOnly
                  ? '只读成员'
                  : structureReadOnly
                    ? '离线草稿 · 恢复连接后可保存'
                    : 'Ctrl+S 保存到工程目录'}
          </span>
        }
        right={
          <>
            <span
              className={agentOpen ? 'agent-status-toggle status-on' : 'agent-status-toggle'}
              role="button"
              tabIndex={0}
              title="开关 Agent 面板"
              onClick={() => {
                setAgentOpen((previous) => {
                  const next = !previous
                  saveAgentOpen(next)
                  return next
                })
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                setAgentOpen((previous) => {
                  const next = !previous
                  saveAgentOpen(next)
                  return next
                })
              }}
            >
              Agent
            </span>
            <span>视听效果 · BOSS血条</span>
          </>
        }
      />
    </section>
  )
}
