import { useAccess } from '../auth/permissions'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, Code2, Download, Pencil, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { ApiError } from '../api/client'
import type { UploadResult, Version } from '../api/types'
import DeleteSheet from '../components/DeleteSheet'
import NCEditorSheet from '../components/NCEditorSheet'
import UploadSheet from '../components/UploadSheet'
import ProgramSheet from '../components/ProgramSheet'
import ProgramSetup from '../components/ProgramSetup'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import VersionDiffPanel from '../components/VersionDiffPanel'
import VersionToolTable from '../components/VersionToolTable'
import { Button } from '../components/ui/Button'
import { ConfirmSheet } from '../components/ui/Sheet'
import { EmptyState, ErrorState, Spinner } from '../components/ui/State'
import { formatBytes, relativeTime } from '../lib/format'
import { VersionBadge } from './DrawingPage'

function VersionDetails({ v, onActivate }: { v: Version; onActivate: () => void }) {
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
      <div className="mt-3 grid gap-2">
        {!v.isCurrent && access.can('edit') && (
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
  const { id, programId } = useParams()
  return <ProgramDetails key={`${id}/${programId}`} drawingId={Number(id)} programId={Number(programId)} />
}

function ProgramDetails({ drawingId, programId }: { drawingId: number; programId: number }) {
  const access = useAccess()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const valid = [drawingId, programId].every((n) => Number.isInteger(n) && n > 0)
  const qc = useQueryClient()

  const drawing = useQuery({ queryKey: ['drawing', drawingId], queryFn: () => api.drawingDetail(drawingId), enabled: valid && access.can('read'), retry: false })
  const versions = useQuery({ queryKey: ['versions', programId], queryFn: () => api.listVersions(programId), enabled: valid && access.can('read'), retry: false })

  const fileInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [uploaded, setUploaded] = useState<UploadResult | null>(null)
  const [viewVersion, setViewVersion] = useState<Version | null>(null)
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
  const viewing = selected ?? current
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

          <div className="mb-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,auto)] lg:items-center lg:before:col-span-2 lg:before:col-start-1 lg:before:row-start-1 lg:before:self-stretch lg:before:rounded-lg lg:before:border lg:before:border-line lg:before:bg-surface lg:before:content-['']">
            <header className="panel min-w-0 space-y-2 p-3 lg:relative lg:col-start-1 lg:row-start-1 lg:border-0 lg:bg-transparent lg:p-4">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <h1 className="min-w-0 break-all font-mono text-xl font-bold sm:text-2xl">{program.programNo}</h1>
                {op.programs.length > 1 && <label className="relative inline-flex min-h-12 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm font-semibold hover:bg-inset focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
                  <span>切换程序</span><ChevronDown className="size-4" aria-hidden />
                  <select aria-label="切换程序" className="absolute inset-0 w-full cursor-pointer opacity-0" value={program.id} onChange={(event) => navigate(`/drawings/${drawingId}/programs/${event.target.value}`)}>
                    {op.programs.map(item => <option key={item.id} value={item.id}>{item.programNo}{item.id === program.id ? ' · 当前' : ''}</option>)}
                  </select>
                </label>}
                <div className="flex gap-1">
                  {access.can('edit') && <Button variant="ghost" aria-label="编辑程序信息" title="编辑程序信息" className="px-3" onClick={() => setEditing(true)}><Pencil className="size-4" aria-hidden /></Button>}
                  {access.can('delete') && <Button variant="ghost" aria-label="删除程序" title="删除程序" className="px-3 text-danger" onClick={() => setDeleting(true)}><Trash2 className="size-4" aria-hidden /></Button>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span>机台：{program.machineId ? <Link className="text-accent underline" to={`/machines/${program.machineId}`}>{[program.machineCode, program.machineName].filter(Boolean).join(' · ') || `机台 #${program.machineId}`}</Link> : '未关联'}</span>
                <span className="inline-flex items-center gap-1">当前版本 <VersionBadge no={current?.versionNo ?? null} /></span>
                {viewing && <span className="rounded-md bg-accent-soft px-2 py-1 font-medium text-accent">正在查看 V{viewing.versionNo}</span>}
              </div>
              {(program.programName || program.controller) && <p className="text-sm text-muted">{[program.programName, program.controller].filter(Boolean).join(' · ')}</p>}
              {program.remark && <p className="text-sm text-body">{program.remark}</p>}
            </header>

            <div className="lg:col-span-2 lg:row-start-2">
              <ProgramSetup operation={op} material={drawing.data?.material ?? ''} />
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:relative lg:col-start-2 lg:row-start-1 lg:max-w-xl lg:justify-end lg:py-3 lg:pr-4">
              {viewing && <Button aria-label={viewing.isCurrent && access.can('edit') ? '查看 / 编辑当前版本' : undefined} onClick={() => setViewVersion(viewing)}>
                <Code2 className="size-4" aria-hidden />{access.can('edit') ? '查看 / 编辑 NC' : '查看 NC'} · V{viewing.versionNo}
              </Button>}
              {viewing && access.can('download') && <a href={api.downloadUrl(viewing.id)} download aria-label={viewing.isCurrent ? '下载当前版本' : `下载 V${viewing.versionNo}`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm font-semibold hover:bg-hover">
                <Download className="size-4" aria-hidden />下载 V{viewing.versionNo}
              </a>}
              {current && viewing?.id !== current.id && access.can('edit') && <Button variant="ghost" aria-label="查看 / 编辑当前版本" onClick={() => setViewVersion(current)}>编辑当前 V{current.versionNo}</Button>}
              {current && viewing?.id !== current.id && access.can('download') && <a href={api.downloadUrl(current.id)} download aria-label="下载当前版本" className="inline-flex min-h-12 items-center rounded-md px-3 text-sm text-accent hover:bg-hover">下载当前 V{current.versionNo}</a>}
              {access.can('edit') && <Button variant="secondary" onClick={() => fileInput.current?.click()}>
                <Upload className="size-4" aria-hidden />上传新版本
              </Button>}
              {!viewing && <p className="text-sm text-muted">还没有 NC 文件</p>}
              <input ref={fileInput} type="file" hidden aria-label="选择 NC 文件" onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) setFile(f)
                e.target.value = ''
              }} />
            </div>
          </div>

          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
            <aside className="min-w-0 space-y-4">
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
                    {versions.data.map(v => <button key={v.id} type="button" aria-label={`浏览 V${v.versionNo}`} aria-pressed={viewing?.id === v.id} onClick={() => setSelection({ programId, versionId: v.id })} className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-md border px-3 text-sm ${(viewing?.id === v.id) ? 'border-action bg-warning-soft' : 'border-line bg-inset hover:bg-hover'}`}>
                      <span className="font-mono font-semibold">V{v.versionNo}</span><span className={`text-xs ${v.isCurrent ? 'text-success' : 'text-muted'}`}>{v.isCurrent ? '有效' : '归档'} · {relativeTime(v.createdAt)}</span>
                    </button>)}
                  </div>
                </div>
              )}
              {selected && <VersionDetails v={selected} onActivate={() => { switchVersion.reset(); setActivate(selected) }} />}
            </aside>
            {viewing && <div className="min-w-0 space-y-4">
              <VersionToolTable version={viewing} />
              {versions.data.length > 1 && <section aria-label="版本对比" className="panel space-y-3 p-4">
                <h2 className="text-sm font-semibold">版本对比</h2>
                <VersionDiffPanel key={viewing.id} programId={programId} versionId={viewing.id} />
              </section>}
            </div>}
          </div>
        </>
      )}

      {editing && program && <ProgramSheet key={program.id} drawingId={drawingId} operationId={program.operationId} ownerUserId={drawing.data?.ownerUserId} program={program} onClose={() => setEditing(false)} onSaved={() => setSaved('程序信息已保存')} />}
      {deleting && program && <DeleteSheet title="删除程序" message={`将删除程序「${program.programNo}」及其全部 ${versions.data?.length ?? 0} 个版本，无法恢复。`} remove={() => api.deleteProgram(programId)} onDeleted={() => {
        for (const v of versions.data ?? []) qc.removeQueries({ queryKey: ['version-tools-draft', v.id], exact: true })
        navigate(`/drawings/${drawingId}`, { replace: true })
      }} onClose={() => setDeleting(false)} />}
      {viewVersion && <NCEditorSheet key={viewVersion.id} versionId={viewVersion.id} programNo={program?.programNo} drawingId={drawingId} programId={programId} onClose={() => setViewVersion(null)} onSaved={(result) => {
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
