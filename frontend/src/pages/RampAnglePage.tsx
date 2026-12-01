import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Field } from '../components/ui/Field'

const modes = {
  linear: { label: '直线斜进刀', lengthLabel: 'XY 水平距离', depthLabel: '每刀下刀量' },
  bore: { label: '螺旋进刀 · 内孔', lengthLabel: '孔径', depthLabel: '每圈下刀量' },
  outer: { label: '螺旋进刀 · 外圆', lengthLabel: '工件外径', depthLabel: '每圈下刀量' },
  contour: { label: '沿任意外轮廓下刀', lengthLabel: '该段刀心 XY 路径长度', depthLabel: '该段下刀量' },
} as const

type Mode = keyof typeof modes
const angleFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4, useGrouping: false })
const lengthFormat = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 10 })

function dimensionError(value: string) {
  const input = value.trim()
  if (input && (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) || !Number.isFinite(Number(input)) || Number(input) <= 0)) {
    return '请输入大于 0 的有效尺寸。'
  }
}

function RampCalculator({ mode }: { mode: Mode }) {
  const [toolInput, setTool] = useState('')
  const [lengthInput, setLength] = useState('')
  const [depthInput, setDepth] = useState('')
  const { lengthLabel, depthLabel } = modes[mode]
  const isHelix = mode === 'bore' || mode === 'outer'
  const tool = Number(toolInput)
  const length = Number(lengthInput)
  const depth = Number(depthInput)
  const toolError = dimensionError(toolInput)
  const depthError = dimensionError(depthInput)
  let lengthError = dimensionError(lengthInput)
  const diameter = mode === 'bore' ? length - tool : length + tool
  const xyLength = isHelix ? Math.PI * diameter : length

  if (isHelix && !toolError && !lengthError && tool > 0 && length > 0) {
    if (diameter <= 0) lengthError = '孔径必须大于刀具直径。'
    else if (!Number.isFinite(xyLength)) lengthError = '刀心路径长度超出可计算范围。'
  }
  const hasError = Boolean(toolError || lengthError || depthError)
  const ready = !hasError && length > 0 && depth > 0 && (!isHelix || tool > 0)
  const angle = Math.atan2(depth, xyLength) * (180 / Math.PI)

  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      {isHelix && <Field label="刀具直径（mm）" inputMode="decimal" autoComplete="off" value={toolInput} onChange={e => setTool(e.target.value)} error={toolError} />}
      <Field label={`${lengthLabel}（mm）`} inputMode="decimal" autoComplete="off" value={lengthInput} onChange={e => setLength(e.target.value)} error={lengthError}
        hint={mode === 'contour' ? '使用刀心路径在 XY 平面的投影长度，计入实际经过的曲线和圆弧。' : undefined} />
      <Field label={`${depthLabel}（mm）`} inputMode="decimal" autoComplete="off" value={depthInput} onChange={e => setDepth(e.target.value)} error={depthError} />
    </div>
    <div aria-live="polite" aria-atomic="true" className="rounded-lg border border-line bg-inset p-4">
      {ready ? <dl className="grid gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-muted">斜进刀角度 · Ramp Angle</dt><dd className="mt-1 text-2xl font-semibold text-accent tabular-nums" aria-label="计算角度">{angle < 0.0001 ? '<0.0001' : angleFormat.format(angle)}°</dd></div>
        {isHelix && <>
          <div><dt className="text-sm text-muted">刀心轨迹直径</dt><dd className="mt-1 text-lg font-semibold tabular-nums break-all" aria-label="刀心轨迹直径">{formatLength(diameter)} mm</dd></div>
          <div><dt className="text-sm text-muted">每圈 XY 长度</dt><dd className="mt-1 text-lg font-semibold tabular-nums break-all" aria-label="每圈 XY 长度">{formatLength(xyLength)} mm</dd></div>
        </>}
      </dl> : <p className="text-sm text-muted">{hasError ? '请修正标出的尺寸。' : '填完尺寸后显示角度。'}</p>}
    </div>
    {isHelix && <p className="text-sm leading-6 text-muted">按同心、贴边、零留量计算。刀心轨迹直径 = {mode === 'bore' ? '孔径 − 刀具直径' : '工件外径 + 刀具直径'}。每圈 XY 长度 = π × 刀心轨迹直径。</p>}
    {mode === 'contour' && <p className="text-sm leading-6 text-muted">坡度变化时，结果表示整段等效坡度。</p>}
  </>
}

function formatLength(value: number) {
  return value < 0.001 || value >= 1e9 ? value.toExponential(4) : lengthFormat.format(value)
}

export default function RampAnglePage() {
  const [mode, setMode] = useState<Mode>('linear')

  return <main className="page-width min-w-0 space-y-5 px-4 pt-4 pb-8 md:px-6">
    <header className="flex items-center gap-3">
      <Link to="/tools" aria-label="返回加工助手" title="返回加工助手" className="flex size-12 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-5" aria-hidden /></Link>
      <div><p className="text-xs font-medium text-muted">加工助手</p><h1 className="mt-1 text-xl font-semibold">斜进刀角度</h1></div>
    </header>
    <section aria-labelledby="ramp-form-heading" className="panel min-w-0 space-y-5 p-4 md:p-5">
      <h2 id="ramp-form-heading" className="text-base font-semibold">进刀参数</h2>
      <div className="space-y-1.5">
        <label htmlFor="ramp-mode" className="block text-sm font-medium text-body">进刀方式</label>
        <select id="ramp-mode" className="h-12 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus:outline-2 focus:outline-accent" value={mode} onChange={e => setMode(e.target.value as Mode)}>
          {Object.entries(modes).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <RampCalculator key={mode} mode={mode} />
    </section>
    <details className="panel p-4 text-sm leading-6 text-muted">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-body">计算公式与参考</summary>
      <div className="space-y-2 pt-2">
        <p>以 XY 平面为基准，角度 = atan2(Z 下降量, 刀心 XY 路径长度) × 180 / π。</p>
        <p>结果可用于填写或核对 UG/NX 的 Ramp Angle。刀具允许的最大斜进刀角度以刀具资料为准。</p>
        <p><a className="inline-flex min-h-11 items-center text-accent underline" href="https://community.sw.siemens.com/s/article/smooth-engages-and-retracts-for-trimmed-tool-paths" target="_blank" rel="noreferrer">Siemens NX CAM 直线进退刀参数</a></p>
        <p><a className="inline-flex min-h-11 items-center text-accent underline" href="https://blogs.sw.siemens.com/nx-manufacturing/nx-for-manufacturing-enhanced-mold-and-die-machining-in-nx-cam-12-0-2/" target="_blank" rel="noreferrer">Siemens NX CAM 螺旋进刀说明</a></p>
      </div>
    </details>
  </main>
}
