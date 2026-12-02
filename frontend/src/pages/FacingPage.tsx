import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Field, TextArea } from '../components/ui/Field'
import { buildFacing, facingDefaults, facingOrigins, type FacingInput } from '../lib/facing'
import { WORK_OFFSETS } from '../lib/polar-drilling'

const selectStyle = 'h-12 w-full rounded-md border border-line-strong bg-surface px-3'
const format = (value: number) => String(value / 1000)

export default function FacingPage() {
  const [input, setInput] = useState(facingDefaults)
  const [notice, setNotice] = useState('')
  const { errors, passes, plan } = buildFacing(input)
  const line = input.mode === 'line'

  function update<K extends keyof FacingInput>(key: K, value: FacingInput[K]) {
    setInput(previous => ({ ...previous, [key]: value }))
    setNotice('')
  }

  function setMode(mode: string) {
    setInput(previous => ({ ...previous, mode, x: mode === 'rectangle' ? '0' : '', y: mode === 'rectangle' ? '0' : '' }))
    setNotice('')
  }

  function field(key: keyof FacingInput, label: string) {
    return <Field key={key} label={label} inputMode="decimal" value={String(input[key])}
      onChange={event => update(key, event.target.value)} error={input[key] ? errors[key] : undefined} />
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setNotice('已复制程序。')
    } catch {
      setNotice('复制失败，请在代码框内手动复制。')
    }
  }

  function download(file: { code: string; filename: string }) {
    try {
      const url = URL.createObjectURL(new Blob([file.code], { type: 'text/plain;charset=us-ascii' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setNotice(`已开始下载 ${file.filename}，请在下载记录确认保存。`)
    } catch {
      setNotice('下载未能启动，请复制代码另存为 NC 文件。')
    }
  }

  return <main className="page-width min-w-0 space-y-5 px-4 py-4 md:px-6">
    <header className="flex items-center gap-3">
      <Link to="/tools/gcode" aria-label="返回 G 代码编程" className="flex size-12 items-center justify-center rounded-lg text-muted"><ArrowLeft size={20} /></Link>
      <h1 className="text-xl font-semibold">快速铣面</h1>
    </header>
    <p className="rounded-lg border border-line bg-inset p-4 text-sm text-muted">FANUC 类加工中心，毫米。以毛坯上表面为 Z0。请按机床核对刀长、进退刀空间和夹具净空，上机前先仿真和空运行。</p>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
      <section className="panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2" aria-label="铣面参数">
        <div className="space-y-1.5"><label htmlFor="facing-mode" className="block">走刀方式</label><select id="facing-mode" className={selectStyle} value={input.mode} onChange={e => setMode(e.target.value)}><option value="line">单刀直走</option><option value="rectangle">矩形多刀</option></select></div>
        {line ? <>{field('x', '刀心起点 X')}{field('y', '刀心起点 Y')}{field('endX', '刀心终点 X')}{field('endY', '刀心终点 Y')}<p className="text-sm text-muted sm:col-span-2">起点和终点请留足刀盘进退刀空间。</p></> : <>
          {field('length', 'X 向长度')}{field('width', 'Y 向宽度')}
          <fieldset className="min-w-0 space-y-2 sm:col-span-2">
            <legend className="font-medium">XY 原点位置</legend>
            <div className="grid grid-cols-3 gap-2">
              {facingOrigins.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={input.origin === id}
                  className="min-h-12 rounded-md border border-line-strong px-1 py-1.5 text-sm aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
                  onClick={() => update('origin', id)}>{label.split('，').map(part => <span className="block" key={part}>{part}</span>)}</button>
              ))}
            </div>
            {errors.origin && <p role="alert" className="text-sm text-danger">{errors.origin}</p>}
            {plan?.bounds && <p className="text-sm">毛坯左下角 X{format(plan.bounds.min.x)} Y{format(plan.bounds.min.y)} mm</p>}
          </fieldset>
          {field('diameter', '刀盘直径')}{field('percent', '步距占刀径（%）')}
          <p className="text-sm sm:col-span-2">首刀刀心贴边。{passes && `设定步距 ${format(passes.step)} mm · 每层 ${passes.lanes} 刀`}</p>
          <div className="space-y-1.5"><label htmlFor="facing-axis" className="block">走刀轴</label><select id="facing-axis" className={selectStyle} value={input.axis} onChange={e => update('axis', e.target.value)}><option value="X">沿 X 往复</option><option value="Y">沿 Y 往复</option></select></div>
          {field('clearance', '进刀安全距离（mm）')}
          <p className="self-end text-sm text-muted">沿走刀方向，刀盘外缘在毛坯两端留出的距离。</p>
        </>}
        {field('bottom', '目标 Z（负值）')}{field('depth', '最大每层切深')}{field('rpm', '主轴转速 S')}{field('feed', '铣削进给（mm/min）')}
        <label className="flex min-h-12 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={input.useSubprogram}
          onChange={e => update('useSubprogram', e.target.checked)} /> 使用子程序（M98）</label>
        <details className="sm:col-span-2"><summary className="cursor-pointer">程序设置 · {input.offset} · T{input.tool} · 安全 Z{input.safe}{errors.plunge && ' · 请设置 Z 向进给'}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><label htmlFor="facing-offset" className="block">工件坐标系</label><select id="facing-offset" className={selectStyle} value={input.offset} onChange={e => update('offset', e.target.value)}>{WORK_OFFSETS.map(offset => <option key={offset}>{offset}</option>)}</select></div>
        {field('plunge', 'Z 向进给（mm/min）')}{field('safe', '安全 Z')}{field('program', '程序号 O')}{field('tool', '刀号 T（H 随 T）')}
        <label><input type="checkbox" checked={input.coolant} onChange={e => update('coolant', e.target.checked)} /> 开启冷却</label>
        </div></details>
      </section>
      <section className="panel min-w-0 space-y-4 p-4">
        <h2 className="font-semibold">NC 程序预览</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!plan} onClick={() => plan && void copy(plan.code)}>复制程序</Button>
          <Button disabled={!plan} onClick={() => plan && download(plan)}>下载 NC</Button>
        </div>
        <TextArea label="程序代码" readOnly rows={14} value={plan?.code ?? ''} placeholder="填写有效参数后生成程序" />
        {notice && <p role="status">{notice}</p>}
        {plan && <FacingPreview plan={plan} />}
        {plan && plan.subprograms.length > 0 && <p className="text-sm text-muted">请载入主程序及下列子程序，核对子程序号和回程最高 Z。</p>}
        {plan?.subprograms.map(file => <section key={file.filename} className="space-y-2 border-t border-line pt-4">
          <h3 className="font-medium">子程序 {file.filename}</h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void copy(file.code)}>复制 {file.filename}</Button>
            <Button onClick={() => download(file)}>下载 {file.filename}</Button>
          </div>
          <TextArea label={`${file.filename} 程序代码`} readOnly rows={10} value={file.code} />
        </section>)}
      </section>
    </div>
  </main>
}

function FacingPreview({ plan }: { plan: NonNullable<ReturnType<typeof buildFacing>['plan']> }) {
  const points = plan.bounds ? [...plan.path, plan.bounds.min, plan.bounds.max, { x: 0, y: 0 }] : plan.path
  const minX = Math.min(...points.map(p => p.x)), minY = Math.min(...points.map(p => p.y))
  const maxX = Math.max(...points.map(p => p.x)), maxY = Math.max(...points.map(p => p.y))
  const scale = 190 / Math.max(maxX - minX, maxY - minY, 1)
  const x = (value: number) => 5 + (value - minX) * scale
  const y = (value: number) => 195 - (value - minY) * scale
  const { bounds } = plan
  const first = plan.path[0], last = plan.path[plan.path.length - 1]
  const pair = (p: typeof first) => `X${format(p.x)} Y${format(p.y)}`
  return <div className="space-y-2 text-sm">
    <h3 className="font-medium">刀心轨迹 · 每层 {plan.lanes} 刀</h3>
    <svg role="img" aria-label="刀心轨迹俯视图" viewBox="0 0 200 200" className="mx-auto w-full max-w-56">
      {bounds && <rect x={x(bounds.min.x)} y={y(bounds.max.y)} width={(bounds.max.x - bounds.min.x) * scale} height={(bounds.max.y - bounds.min.y) * scale} className="fill-inset stroke-muted" />}
      <polyline points={plan.path.map(p => `${x(p.x)},${y(p.y)}`).join(' ')} className="fill-none stroke-accent" />
      <circle cx={x(first.x)} cy={y(first.y)} r="3" className="fill-accent" />
      {bounds && <g transform={`translate(${x(0)} ${y(0)})`} className="stroke-action">
        <circle r="4" className="fill-surface" />
        <path d="M-3 0H3 M0 -3V3" />
      </g>}
    </svg>
    {bounds && <p className="text-muted">圆点为首刀起点，十字为工件原点。</p>}
    {bounds && plan.lanes > 1 && <p>实际步距 {format(plan.actualStep)} mm</p>}
    {bounds && plan.overrun > 0 && <p>末刀刀盘外缘越过对侧边 {format(plan.overrun)} mm</p>}
    <p>首刀起点 {pair(first)} · 末刀终点 {pair(last)}</p>
    <p className="max-h-28 overflow-auto break-words">共 {plan.depths.length} 层 · Z {plan.depths.map(format).join('，')} mm</p>
  </div>
}
