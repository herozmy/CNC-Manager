import { Wrench } from 'lucide-react'
import type { Operation } from '../api/types'

export default function ProgramSetup({ operation: op, material }: { operation: Operation; material: string }) {
  return <section aria-label="工序与装夹" className="panel space-y-3 p-4">
    <h2 className="flex items-center gap-2 text-sm font-semibold"><Wrench className="size-4 text-action" aria-hidden />工序与装夹</h2>
    <div className="grid gap-3 border-t border-line pt-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 text-sm xl:grid-cols-4">
        <div><dt className="text-xs text-muted">工序</dt><dd className="font-semibold">{op.opNo}# {op.opName}</dd></div>
        <div><dt className="text-xs text-muted">材料</dt><dd>{material || '未填写'}</dd></div>
        <div><dt className="text-xs text-muted">装夹</dt><dd>{op.fixture || '未填写'}</dd></div>
        <div><dt className="text-xs text-muted">分中</dt><dd className="text-warning">{op.centeringMethod || '未填写'}</dd></div>
      </dl>
      <dl className="grid grid-cols-3 gap-2 border-t border-line pt-3 font-mono text-sm tabular-nums lg:border-t-0 lg:border-l lg:pt-0 lg:pl-3">
        {([['X', op.xCoordinate], ['Y', op.yCoordinate], ['Z', op.zHeight]] as const).map(([axis, value]) => <div key={axis} className="min-w-0">
          <dt className="text-xs text-muted">{axis} (mm)</dt><dd className="mt-1 break-all font-semibold">{value ?? '未填写'}</dd>
        </div>)}
      </dl>
    </div>
  </section>
}
