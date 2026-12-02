import { useState } from 'react'
import { Sheet } from './ui/Sheet'
import { Ellipsis, ChevronRight, Layers, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Drawing } from '../api/types'
import { relativeTime } from '../lib/format'

interface Props {
  items: Drawing[]
  overviewSearch: string
  mode: 'grid' | 'table'
  onEdit?: (drawing: Drawing) => void
  onDelete?: (drawing: Drawing) => void
}

function Actions({ drawing, onEdit, onDelete }: { drawing: Drawing } & Pick<Props, 'onEdit' | 'onDelete'>) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" aria-label={`更多操作 ${drawing.drawingNo}`} aria-haspopup="dialog" onClick={() => setOpen(true)} className="inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-hover focus-visible:outline-accent"><Ellipsis size={20} /></button>
    <Sheet open={open} title={drawing.drawingNo} onClose={() => setOpen(false)}>
    <div className="grid gap-2">
    {onEdit && <button type="button" onClick={() => { setOpen(false); onEdit(drawing) }} aria-label={`编辑图纸 ${drawing.drawingNo}`} title="编辑图纸" className="flex min-h-11 flex-row items-center justify-center gap-0.5 rounded-md px-2 text-xs whitespace-nowrap text-body hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"><Pencil className="size-4 shrink-0" aria-hidden /><span>编辑</span></button>}
    {onDelete && <button type="button" onClick={() => { setOpen(false); onDelete(drawing) }} aria-label={`删除图纸 ${drawing.drawingNo}`} title="删除图纸" className="flex min-h-11 flex-row items-center justify-center gap-0.5 rounded-md px-2 text-xs whitespace-nowrap text-danger hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-accent"><Trash2 className="size-4 shrink-0" aria-hidden /><span>删除</span></button>}
    </div>
    </Sheet>
  </>
}

export default function DrawingCatalog({ items, mode, overviewSearch, onEdit, onDelete }: Props) {
  if (mode === 'table') return <div className="max-w-full rounded-lg border border-line bg-surface">
    <table aria-label="图纸台账表" className="w-full table-fixed border-collapse lg:table-auto text-left text-sm">
      <thead className="border-b border-line bg-inset text-xs text-muted"><tr><th className="px-2 py-3 lg:px-4">图纸号</th><th className="px-2 py-3 lg:px-4">类型 / 材料</th><th className="hidden px-4 py-3 lg:table-cell">所属账号</th><th className="hidden px-4 py-3 text-right lg:table-cell">工序数</th><th className="w-12 px-1 py-3 text-right lg:w-auto lg:px-4">程序数</th><th className="hidden px-4 py-3 lg:table-cell">最近更新</th>{(onEdit || onDelete) && <th className="w-12 px-1 py-3 text-center lg:w-auto lg:px-4 lg:text-left">操作</th>}</tr></thead>
      <tbody className="divide-y divide-line">{items.map(d => <tr key={d.id} className="ledger-row">
        <td className="px-2 py-2 lg:px-4"><Link to={`/drawings/${d.id}`} state={{ overviewSearch }} className="inline-flex min-h-12 items-center break-all font-mono text-sm lg:text-base font-semibold text-ink hover:underline">{d.drawingNo}</Link></td>
        <td className="break-words px-2 py-3 lg:px-4"><p>{d.name || '未分类'}</p><p className="mt-1 text-xs text-muted">{d.material || '未填写材料'}</p></td>
        <td className="hidden px-4 py-3 text-muted lg:table-cell">{d.ownerName || '待分配'}</td>
        <td className="hidden px-4 py-3 text-right font-mono tabular-nums lg:table-cell">{d.operationCount}</td>
        <td className="px-1 py-3 text-right font-mono tabular-nums lg:px-4">{d.programCount}</td>
        <td className="hidden px-4 py-3 text-xs text-muted lg:table-cell">{relativeTime(d.updatedAt)}</td>
        {(onEdit || onDelete) && <td className="px-0.5 py-2 lg:px-2"><div className="flex gap-1"><Actions drawing={d} onEdit={onEdit} onDelete={onDelete} /></div></td>}
      </tr>)}</tbody>
    </table>
  </div>

  return <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">{items.map(d => <li key={d.id} className="min-w-0">
    <article className="relative flex h-full flex-col rounded-xl border border-line bg-surface hover:border-line-strong">
      <Link to={`/drawings/${d.id}`} state={{ overviewSearch }} className="min-w-0 flex-1 rounded-xl p-4 focus-visible:outline-2 focus-visible:outline-accent active:bg-hover">
        <div className="flex flex-wrap items-center gap-2 pr-10"><p className="min-w-0 break-all font-mono text-sm font-semibold text-accent">{d.drawingNo}</p>{d.drawingVersion && <span className="rounded border border-line bg-inset px-1.5 font-mono text-xs text-muted">{d.drawingVersion}</span>}</div>
        <p className="mt-2 break-words text-base font-semibold">类型：{d.name || '未分类'}</p>
        {d.ownerName && <p className="mt-2 text-xs text-muted">所属账号：{d.ownerName}</p>}
        {(d.material || d.customer) && <p className="mt-1 break-words text-sm text-muted">{[d.material, d.customer].filter(Boolean).join(' · ')}</p>}
        {d.remark && <p className="mt-3 line-clamp-2 rounded-md border border-line bg-inset px-3 py-2 text-xs text-body">{d.remark}</p>}
        <p className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3 text-xs text-muted"><Layers className="size-4 shrink-0" aria-hidden />{d.operationCount} 道工序 · {d.programCount} 个程序<span className="ml-auto">{relativeTime(d.updatedAt)}</span><ChevronRight className="size-4 text-accent" aria-hidden /></p>
      </Link>
      {(onEdit || onDelete) && <div className="absolute right-1 top-1"><Actions drawing={d} onEdit={onEdit} onDelete={onDelete} /></div>}
    </article>
  </li>)}</ul>
}
