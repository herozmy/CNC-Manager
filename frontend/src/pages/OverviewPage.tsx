import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { FileCode2, FolderKanban, Layers, LayoutGrid, List, Plus, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import type { Drawing } from '../api/types'
import DeleteSheet from '../components/DeleteSheet'
import DrawingEditSheet from '../components/DrawingEditSheet'
import { Button } from '../components/ui/Button'
import { EmptyState, ErrorState, Spinner } from '../components/ui/State'
import DrawingCatalog from '../components/DrawingCatalog'
import { useAccess } from '../auth/permissions'
import { ownerFromParams } from '../lib/ownerFilter'
import { useDebounced } from '../lib/useDebounced'

/** 总览：首页，按最近更新排序的图纸，可按图纸号/类型/材料/程序号搜索。 */
export default function OverviewPage() {
  const access = useAccess()
  const [params, setParams] = useSearchParams()
  const ownerUserId = access.admin ? ownerFromParams(params) : undefined
  const input = params.get('q') ?? ''
  const owner = useQuery({ queryKey: ['admin-users'], queryFn: api.users, retry: false, enabled: ownerUserId !== undefined && ownerUserId !== 0 })
  const ownerName = owner.data?.find(user => user.id === ownerUserId)?.displayName
  function updateFilter(key: 'q' | 'owner', value?: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const [deleting, setDeleting] = useState<Drawing | null>(null)
  const [editing, setEditing] = useState<Drawing | null>(null)
  const [saved, setSaved] = useState(false)
  const [displayMode, setDisplayMode] = useState<'grid' | 'table'>(() => {
    try {
      const saved = localStorage.getItem('cnc-drawing-view')
      if (saved === 'grid' || saved === 'table') return saved
    } catch { /* Storage can be disabled. */ }
    return 'grid'
  })
  function changeDisplayMode(mode: 'grid' | 'table') {
    setDisplayMode(mode)
    try { localStorage.setItem('cnc-drawing-view', mode) } catch { /* Keep the current view. */ }
  }
  const q = useDebounced(input.trim())
  const query = useInfiniteQuery({
    queryKey: ['drawings', q, ownerUserId],
    queryFn: ({ pageParam }) => api.listDrawings(q, pageParam, 20, ownerUserId),
    enabled: access.can('read'),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.size < last.total ? last.page + 1 : undefined),
  })
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  const total = query.data?.pages[0]?.total ?? 0
  if (!access.can('read')) return <main className="p-6"><h1 className="text-2xl font-semibold tracking-tight">图纸台账</h1><p className="mt-4">账号不可用，请联系管理员。</p>{access.can('create') && <Link to="/drawings/new" className="mt-4 inline-block">新建图纸</Link>}</main>

  return (
    <main className="page-width min-w-0 px-4 pt-5 pb-8 md:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">图纸台账</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {query.isSuccess && <p className="text-sm text-muted">{q || ownerUserId !== undefined ? `找到 ${total} 张图纸` : `共 ${total} 张图纸`}</p>}
            {ownerUserId !== undefined && <button type="button" onClick={() => updateFilter('owner')} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md px-2 text-left text-sm text-accent hover:bg-accent-soft" aria-label={`清除所属账号筛选：${ownerUserId === 0 ? '待分配' : ownerName || `账号 ${ownerUserId}`}`}>
              <span className="break-words">所属账号：{ownerUserId === 0 ? '待分配' : ownerName || `账号 ${ownerUserId}`}</span><X className="size-4 shrink-0" aria-hidden />
            </button>}
          </div>
        </div>
        {access.can('create') && <Link to="/drawings/new" className="hidden min-h-12 items-center rounded-md bg-action px-5 text-sm font-semibold text-on-action hover:brightness-110 md:inline-flex">
          <Plus className="mr-2 size-4" aria-hidden />新建图纸
        </Link>}
      </header>

      {query.isSuccess && <section aria-label="图纸统计" className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {[
          { label: '匹配图纸', value: total, Icon: FolderKanban },
          { label: '已列出图纸的工序', value: items.reduce((sum, drawing) => sum + drawing.operationCount, 0), Icon: Layers },
          { label: '已列出图纸的程序', value: items.reduce((sum, drawing) => sum + drawing.programCount, 0), Icon: FileCode2 },
          { label: '已列出且有程序的图纸', value: items.filter(drawing => drawing.programCount > 0).length, Icon: LayoutGrid },
        ].map(({ label, value, Icon }) => <div key={label} className="panel flex items-start justify-between gap-1 p-3 sm:p-4">
          <div><p className="text-xs text-muted">{label}</p><p className="mt-1 font-mono text-xl font-semibold tabular-nums sm:text-2xl">{value}</p></div>
          <span className="rounded-md border border-line bg-inset p-1.5 text-accent sm:p-2"><Icon className="size-4" aria-hidden /></span>
        </div>)}
      </section>}
      <div className="sticky top-0 z-[5] mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface/95 p-2 backdrop-blur">
        <label className="relative block min-w-0 flex-1 basis-64">
          <span className="sr-only">搜索图纸</span>
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-subtle" aria-hidden />
          <input
            type="search"
            value={input}
            onChange={(e) => updateFilter('q', e.target.value)}
            placeholder="图纸号、类型、材料、程序号"
            enterKeyHint="search"
            className="h-12 w-full rounded-md border border-line-strong bg-surface pr-4 pl-12 text-base focus:outline-2 focus:outline-accent"
          />
        </label>
        <div role="group" aria-label="图纸显示方式" className="inline-flex shrink-0 gap-1 rounded-md border border-line bg-surface p-1">
          <button type="button" aria-pressed={displayMode === 'grid'} onClick={() => changeDisplayMode('grid')} className={`flex min-h-11 items-center gap-1.5 rounded px-3 text-sm ${displayMode === 'grid' ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-hover'}`}><LayoutGrid className="size-4" aria-hidden />卡片</button>
          <button type="button" aria-pressed={displayMode === 'table'} onClick={() => changeDisplayMode('table')} className={`flex min-h-11 items-center gap-1.5 rounded px-3 text-sm ${displayMode === 'table' ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-hover'}`}><List className="size-4" aria-hidden />台账表</button>
        </div>
      </div>

      {saved && <p role="status" className="mb-4 rounded-md bg-success-soft p-3 text-sm text-success">图纸已保存</p>}
      {query.isPending && <Spinner />}
      {query.isError && <ErrorState message="图纸加载失败" onRetry={() => query.refetch()} />}
      {query.isSuccess && items.length === 0 && (
        <EmptyState title={q || ownerUserId !== undefined ? '没有找到匹配的图纸' : '还没有图纸'}>
          {!q && ownerUserId === undefined && access.can('create') && (
            <Link to="/drawings/new">
              <Button>新建第一张图纸</Button>
            </Link>
          )}
        </EmptyState>
      )}
      {items.length > 0 && (
        <DrawingCatalog overviewSearch={params.toString()} items={items} mode={displayMode} onEdit={access.can('edit') ? d => { setSaved(false); setEditing(d) } : undefined} onDelete={access.can('delete') ? setDeleting : undefined} />
      )}
      {query.hasNextPage && (
        <div className="mt-4 text-center">
          <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            加载更多
          </Button>
        </div>
      )}
      {editing && <DrawingEditSheet key={editing.id} drawing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setSaved(true) }} />}
      {deleting && (
        <DeleteSheet
          title="删除图纸"
          message={`将删除图纸「${deleting.drawingNo}」及其下的 ${deleting.operationCount} 道工序、${deleting.programCount} 个程序和全部版本，无法恢复。`}
          remove={() => api.deleteDrawing(deleting.id)}
          onDeleted={() => setDeleting(null)}
          onClose={() => setDeleting(null)}
        />
      )}
    </main>
  )
}
