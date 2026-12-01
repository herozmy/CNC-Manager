import { useAccess } from '../auth/permissions'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, Pencil, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { ApiError } from '../api/client'
import type { UploadResult, Version } from '../api/types'
import DeleteSheet from '../components/DeleteSheet'
import NCEditorSheet from '../components/NCEditorSheet'
import UploadSheet from '../components/UploadSheet'
import ProgramSheet from '../components/ProgramSheet'
import ProgramWorkbench from '../components/ProgramWorkbench'
import ProgramContext from '../components/ProgramContext'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import VersionDiffSheet from '../components/VersionDiffSheet'
import { Button } from '../components/ui/Button'
import { ConfirmSheet } from '../components/ui/Sheet'
import { EmptyState, ErrorState, Spinner } from '../components/ui/State'
import { formatBytes, relativeTime } from '../lib/format'
import { VersionBadge } from './DrawingPage'

function VersionDetails({ v, onActivate, onView, onCompare }: { v: Version; onActivate: () => void; onView: () => void; onCompare?: () => void }) {
  const access = useAccess()
  return (
    <section aria-label={`V${v.versionNo} 版本详情`} className={`rounded-lg border p-4 ${v.isCurrent ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold">V{v.versionNo}</span>
          {v.isCurrent && <span className="rounded-md bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">当前</span>}
        </div>
        <span className="text-xs text-muted">{relativeTime(v.createdAt)}</span>
      </div>
      <p className="mt-1 break-all text-ink">{v.fileName}</p>
      <p className="text-sm text-muted">
        {formatBytes(v.fileSize)} · {v.encoding === 'gbk' ? 'GBK' : 'UTF-8'}
        {v.createdBy && ` · ${v.createdBy}`}
      </p>
      {v.changeNote && <p className="mt-1 text-sm text-body">{v.changeNote}</p>}
      <Button variant="secondary" className="mt-3 w-full" onClick={onView} aria-label={`查看 V${v.versionNo} 内容`}>查看 / 编辑 NC</Button>
      {onCompare && <Button variant="secondary" className="mt-2 w-full" onClick={onCompare}>版本对比</Button>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {access.can('download') && <a
          href={api.downloadUrl(v.id)}
          download
          aria-label={`下载 V${v.versionNo}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface font-semibold active:bg-hover"
        >
          <Download className="size-5" aria-hidden />
          下载
        </a>}
        {v.isCurrent || !access.can('edit') ? (
          <span />
        ) : (
          <Button variant="secondary" onClick={onActivate} aria-label={`将 V${v.versionNo} 设为当前`}>
            设为当前
          </Button>
        )}
      </div>
    </section>
  )
}

/** 程序页：当前版本一键下载、上传新版本、版本历史与回滚。 */
export default function ProgramPage() {
  const access = useAccess()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const params = useParams()
  const drawingId = Number(params.id)
  const programId = Number(params.programId)
  const valid = [drawingId, programId].every((n) => Number.isInteger(n) && n > 0)
  const qc = useQueryClient()

  const drawing = useQuery({ queryKey: ['drawing', drawingId], queryFn: () => api.drawingDetail(drawingId), enabled: valid && access.can('read'), retry: false })
  const versions = useQuery({ queryKey: ['versions', programId], queryFn: () => api.listVersions(programId), enabled: valid && access.can('read'), retry: false })

  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [uploaded, setUploaded] = useState<UploadResult | null>(null)
  const [viewVersion, setViewVersion] = useState<Version | null>(null)
  const [compareVersion, setCompareVersion] = useState<Version | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [activate, setActivate] = useState<Version | null>(null)
  const [selection, setSelection] = useState<{ programId: number; versionId: number } | null>(null)

  const switchVersion = useMutation({
    mutationFn: (v: Version) => api.setCurrentVersion(programId, v.id),
    onSuccess: async (_, v) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['versions', programId] }), qc.invalidateQueries({ queryKey: ['drawing', drawingId] })])
      setSelection({ programId, versionId: v.id })
      setActivate(null)
    },
  })

  const op = drawing.data?.operations.find((o) => o.programs.some((p) => p.id === programId))
  const program = op?.programs.find((p) => p.id === programId)
  const current = versions.data?.find((v) => v.isCurrent)
  const selected = selection?.programId === programId ? versions.data?.find((v) => v.id === selection.versionId) : undefined
  const notFound = [drawing.error, versions.error].some((e) => e instanceof ApiError && e.status === 404) || (drawing.isSuccess && !program)
  if (!access.can('read')) return <main className="p-6"><p>账号不可用，请联系管理员。</p><Link to="/" className="mt-4 inline-block">返回总览</Link></main>

  return (
    <main className="page-width min-w-0 px-4 pt-4 pb-8 md:px-6">
      <div className="mb-3 flex min-w-0 items-center gap-1">
      <Link to={`/drawings/${drawingId}`} aria-label="返回图纸" className="inline-flex size-12 shrink-0 items-center justify-center rounded-md hover:bg-hover">
        <ArrowLeft className="size-6" aria-hidden />
      </Link>
      {program && op && <Breadcrumbs className="mb-0 flex-1" items={[{ label: '总览', to: '/' }, { label: drawing.data?.drawingNo ?? '图纸', to: `/drawings/${drawingId}`, mono: true }, { label: `工序 ${op.opNo}`, to: `/drawings/${drawingId}` }, { label: program.programNo, mono: true }]} />}
      </div>
      {valid && (drawing.isPending || versions.isPending) && !notFound && <Spinner />}
      {(!valid || notFound) && <EmptyState title="程序不存在或已被删除" />}
      {!notFound && (drawing.isError || versions.isError) && <ErrorState message="程序加载失败" onRetry={() => { void drawing.refetch(); void versions.refetch() }} />}

      {program && op && versions.data && (
        <>
          <header className="panel mb-4 p-4">
            <p className="hidden text-sm text-muted sm:block">
              {drawing.data?.drawingNo} · {op.opNo}# {op.opName}
            </p>
            <div className="flex items-center justify-between gap-3">
              <h1 className="min-w-0 break-all font-mono text-xl font-semibold text-accent">{program.programNo}</h1>
              <div className="flex shrink-0 items-center gap-1">
                <VersionBadge no={current?.versionNo ?? null} />
                {access.can('edit') && <Button variant="ghost" aria-label="编辑程序信息" title="编辑程序信息" className="min-w-12 px-3" onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden /><span className="hidden sm:inline">编辑程序信息</span></Button>}
                {access.can('delete') && <Button variant="ghost" aria-label="删除程序" title="删除程序" className="min-w-12 px-3 text-danger" onClick={() => setDeleting(true)}><Trash2 className="size-4" aria-hidden /><span className="hidden sm:inline">删除程序</span></Button>}
              </div>
            </div>
            {(program.programName || program.controller) && <p className="text-muted">{[program.programName, program.controller].filter(Boolean).join(' · ')}</p>}
            <p className="text-sm text-muted">程序机台：{program.machineId ? <Link className="underline text-warning" to={`/machines/${program.machineId}`}>{[program.machineCode, program.machineName].filter(Boolean).join(' · ') || `机台 #${program.machineId}`}</Link> : '未关联机台'}</p>
            {program.remark && <p className="mt-2 border-t border-line pt-2 text-sm text-body">{program.remark}</p>}

          </header>

          {saved && <p role="status" className="mb-4 rounded-md bg-success-soft p-3">{saved}</p>}
          {uploaded && (
            <div role="status" className="mb-4 rounded-md bg-success-soft p-3 text-sm text-success">
              <p className="font-semibold">已上传 V{uploaded.versionNo}</p>
              {uploaded.parse && (
                <p>
                  {uploaded.parse.tools.length > 0
                    ? `识别到 ${uploaded.parse.tools.length} 把刀：${uploaded.parse.tools.map((t) => (t.offsetNo ? `${t.toolNo}/${t.offsetNo}` : t.toolNo)).join('、')}`
                    : '未识别到刀具调用'}
                </p>
              )}
              {uploaded.parse?.warnings.map((w) => (
                <p key={w} className="text-warning">
                  {w}
                </p>
              ))}
            </div>
          )}

          <div className={`mb-6 grid gap-3 ${current ? 'grid-cols-2 sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {current ? (
              <>
                {access.can('download') && <a href={api.downloadUrl(current.id)} download aria-label="下载当前版本" className="inline-flex min-h-14 items-center justify-center gap-2 rounded-md bg-blue-600 px-2 text-sm font-semibold text-white hover:bg-blue-500 active:bg-blue-700">
                  <Download className="size-5" aria-hidden />
                  下载当前 V{current.versionNo}
                </a>}
                <Button variant="secondary" className="min-h-14" aria-label="查看 / 编辑当前版本" onClick={() => setViewVersion(current)}>
                  查看 / 编辑 V{current.versionNo}
                </Button>
              </>
            ) : (
              <p className="flex min-h-14 items-center justify-center rounded-md bg-inset text-muted">还没有 NC 文件</p>
            )}
            {access.can('edit') && <Button variant="secondary" className={`min-h-14 ${current ? 'col-span-2 sm:col-span-1' : ''}`} onClick={() => fileInput.current?.click()}>
              <Upload className="size-5" aria-hidden />
              上传新版本
            </Button>}
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="选择 NC 文件"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) setFile(f)
                e.target.value = '' // 允许再次选择同一个文件
              }}
            />
          </div>

          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(260px,300px)_minmax(0,1fr)]">
          {(selected ?? current) && <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <ProgramWorkbench version={(selected ?? current)!} programId={programId} canCompare={versions.data.length > 1} onEdit={() => setViewVersion((selected ?? current)!)} />
          </div>}
          <aside className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
            <ProgramContext operation={op} material={drawing.data?.material ?? ''} drawingId={drawingId} programId={programId} />
          {versions.data.length === 0 ? (
            <EmptyState title="还没有版本">
              <p className="text-sm text-muted">点击「上传新版本」选择 NC 文件</p>
            </EmptyState>
          ) : (
            <div className="panel min-w-0 space-y-3 p-4">
              <label htmlFor="nc-version" className="block text-sm font-semibold">版本历史</label>
              <select
                id="nc-version"
                aria-label="选择 NC 程序版本"
                className="h-12 w-full min-w-0 rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus:outline-2 focus:outline-accent"
                value={selected?.id ?? ''}
                onChange={(e) => setSelection(e.target.value ? { programId, versionId: Number(e.target.value) } : null)}
              >
                <option value="">选择版本查看详情（共 {versions.data.length} 个）</option>
                {versions.data.map((v) => (
                  <option key={v.id} value={v.id}>V{v.versionNo}{v.isCurrent ? '（当前）' : ''} · {v.fileName}</option>
                ))}
              </select>
              <div className="hidden max-h-64 space-y-2 overflow-y-auto lg:block">
                {versions.data.map(v => <button key={v.id} type="button" aria-label={`浏览 V${v.versionNo}`} aria-pressed={(selected ?? current)?.id === v.id} onClick={() => setSelection({ programId, versionId: v.id })} className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-md border px-3 text-sm ${((selected ?? current)?.id === v.id) ? 'border-accent bg-accent-soft' : 'border-line hover:bg-hover'}`}>
                  <span className="font-mono font-semibold">V{v.versionNo}</span><span className={`text-xs ${v.isCurrent ? 'text-success' : 'text-muted'}`}>{v.isCurrent ? '有效' : '归档'} · {relativeTime(v.createdAt)}</span>
                </button>)}
              </div>
              {selected && <VersionDetails v={selected} onView={() => setViewVersion(selected)} onCompare={versions.data.length > 1 ? () => setCompareVersion(selected) : undefined} onActivate={() => { switchVersion.reset(); setActivate(selected) }} />}
            </div>
          )}
          </aside>
          </div>
        </>
      )}

      {editing && program && <ProgramSheet key={program.id} drawingId={drawingId} operationId={program.operationId} ownerUserId={drawing.data?.ownerUserId} program={program} onClose={() => setEditing(false)} onSaved={() => setSaved('程序信息已保存')} />}
      {deleting && program && <DeleteSheet title="删除程序" message={`将删除程序「${program.programNo}」及其全部 ${versions.data?.length ?? 0} 个版本，无法恢复。`} remove={() => api.deleteProgram(programId)} onDeleted={() => {
        for (const v of versions.data ?? []) qc.removeQueries({ queryKey: ['version-tools-draft', v.id], exact: true })
        navigate(`/drawings/${drawingId}`, { replace: true })
      }} onClose={() => setDeleting(false)} />}
      {compareVersion && <VersionDiffSheet programId={programId} versionId={compareVersion.id} onClose={() => setCompareVersion(null)} />}
      {viewVersion && <NCEditorSheet key={viewVersion.id} versionId={viewVersion.id} drawingId={drawingId} programId={programId} onClose={() => setViewVersion(null)} onSaved={(result) => {
        setSaved(`已保存 V${result.versionNo}${result.warning ? `：${result.warning}` : ''}`)
        setSelection({ programId, versionId: result.id })
        setViewVersion(null)
      }} />}
      {file && (
        <UploadSheet
          drawingId={drawingId}
          programId={programId}
          file={file}
          onClose={() => setFile(null)}
          onDone={(r) => {
            setFile(null)
            setUploaded(r)
            setSelection({ programId, versionId: r.id })
          }}
        />
      )}
      <ConfirmSheet
        open={!!activate}
        title="切换当前版本"
        message={`确定将 V${activate?.versionNo} 设为当前版本吗？机床取用的将是这一版。${switchVersion.isError ? '\n切换失败，请重试。' : ''}`}
        confirmLabel="确认切换"
        busy={switchVersion.isPending}
        onConfirm={() => activate && switchVersion.mutate(activate)}
        onClose={() => setActivate(null)}
      />
    </main>
  )
}
