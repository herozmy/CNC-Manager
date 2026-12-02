import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Field } from '../components/ui/Field'

const shapes = { circle: '圆形', rectangle: '方形', irregular: '任意形' } as const
type Shape = keyof typeof shapes
const offsets = { inside: -1, outside: 1, center: 0 } as const
type Position = keyof typeof offsets
const selectClass = 'h-12 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus:outline-2 focus:outline-accent'
const angleFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4, useGrouping: false })
const lengthFormat = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 10 })

function dimensionError(value: string) {
  const input = value.trim()
  if (input && (!/^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) || !Number.isFinite(Number(input)) || Number(input) <= 0)) {
    return '请输入大于 0 的有效尺寸。'
  }
}

function RampCalculator({ shape }: { shape: Shape }) {
  const [toolInput, setTool] = useState('')
  const [lengthInput, setLength] = useState('')
  const [depthInput, setDepth] = useState('')
  const [widthInput, setWidth] = useState('')
  const [position, setPosition] = useState<Position>('center')
  const isRectangle = shape === 'rectangle'
  const isIrregular = shape === 'irregular'
  const isCircle = shape === 'circle'
  const lengthLabel = isRectangle ? '工件长度' : isCircle ? '工件直径' : '整圈曲线长度'
  const tool = Number(toolInput)
  const length = Number(lengthInput)
  const depth = Number(depthInput)
  const width = Number(widthInput)
  let widthError = dimensionError(widthInput)
  const toolError = dimensionError(toolInput)
  const depthError = dimensionError(depthInput)
  let lengthError = dimensionError(lengthInput)
  const offset = offsets[position]
  const diameter = offset === 0 ? length : length + offset * tool
  const curveOffset = offset === 0 ? 0 : offset * Math.PI * tool
  let xyLength = length + curveOffset
  if (isCircle) xyLength = Math.PI * diameter
  else if (isRectangle) {
    xyLength = position === 'inside' ? 2 * ((length - tool) + (width - tool)) : 2 * (length + width) + curveOffset
  }

  const sizesReady = tool > 0 && length > 0 && (!isRectangle || width > 0)
  if (sizesReady && !toolError && !lengthError && !widthError) {
    if (position === 'inside' && isRectangle) {
      if (length <= tool) lengthError = '内部加工时，工件长度必须大于刀具直径。'
      if (width <= tool) widthError = '内部加工时，工件宽度必须大于刀具直径。'
    } else if (position === 'inside' && isCircle && diameter <= 0) {
      lengthError = '内部加工时，工件直径必须大于刀具直径。'
    } else if (xyLength <= 0) {
      lengthError = '内部偏置时，整圈曲线长度必须大于 π × 刀具直径。'
    }
    if (!lengthError && !widthError && !Number.isFinite(xyLength)) {
      lengthError = '刀心路径长度超出可计算范围。'
    }
  }
  const hasError = Boolean(toolError || lengthError || depthError || widthError)
  const ready = sizesReady && depth > 0 && !hasError
  const angle = Math.atan2(depth, xyLength) * (180 / Math.PI)

  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="刀具直径（mm）" inputMode="decimal" autoComplete="off" value={toolInput} onChange={e => setTool(e.target.value)} error={toolError} />
      <Field label={`${lengthLabel}（mm）`} inputMode="decimal" autoComplete="off" value={lengthInput} onChange={e => setLength(e.target.value)} error={lengthError}
        hint={isIrregular ? '填 UG/NX 测得的闭合曲线 XY 投影长度，计入曲线和圆弧。' : undefined} />
      {isRectangle && <Field label="工件宽度（mm）" inputMode="decimal" autoComplete="off" value={widthInput} onChange={e => setWidth(e.target.value)} error={widthError} />}
      <Field label="每圈下刀量（mm）" inputMode="decimal" autoComplete="off" value={depthInput} onChange={e => setDepth(e.target.value)} error={depthError} />
    </div>
    <div className="space-y-1.5">
      <label htmlFor="ramp-position" className="block text-sm font-medium text-body">刀具位置</label>
      <select id="ramp-position" className={selectClass} value={position} onChange={e => setPosition(e.target.value as Position)}>
        <option value="inside">内部</option>
        <option value="outside">外部</option>
        <option value="center">中心 · 沿输入曲线</option>
      </select>
    </div>
    <div aria-live="polite" aria-atomic="true" className="rounded-lg border border-line bg-inset p-4">
      {ready ? <dl className="grid gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-muted">斜进刀角度 · Ramp Angle</dt><dd className="mt-1 text-2xl font-semibold text-accent tabular-nums" aria-label="计算角度">{angle < 0.0001 ? '<0.0001' : angleFormat.format(angle)}°</dd></div>
        {isCircle && <div><dt className="text-sm text-muted">刀心轨迹直径</dt><dd className="mt-1 text-lg font-semibold tabular-nums break-all" aria-label="刀心轨迹直径">{formatLength(diameter)} mm</dd></div>}
        <div>
          <dt className="text-sm text-muted">每圈 XY 长度</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums break-all" aria-label="每圈 XY 长度">{formatLength(xyLength)} mm</dd>
        </div>
      </dl> : <p className="text-sm text-muted">{hasError ? '请修正标出的尺寸。' : '填完尺寸后显示角度。'}</p>}
    </div>
    {isCircle && <p className="text-sm leading-6 text-muted">内部、外部和中心的刀心直径分别为工件直径减刀径、加刀径和原直径。</p>}
    {isRectangle && <p className="text-sm leading-6 text-muted">方形按矩形长宽计算。内部按长宽各减一个刀径，外部按四角圆弧转接加 π × 刀径，中心沿原轮廓。</p>}
    {isIrregular && <p className="text-sm leading-6 text-muted">内部和外部分别用工件曲线长度减去或加上 π × 刀具直径来估算刀心周长。转角、偏置干涉或刀路修剪会改变实际周长。已有 UG/NX 刀心轨迹时，选择中心并输入实测刀心周长。</p>}
  </>
}

function formatLength(value: number) {
  return value < 0.001 || value >= 1e9 ? value.toExponential(4) : lengthFormat.format(value)
}

export default function RampAnglePage() {
  const [shape, setShape] = useState<Shape>('circle')

  return <main className="page-width min-w-0 space-y-5 px-4 pt-4 pb-8 md:px-6">
    <header className="flex items-center gap-3">
      <Link to="/tools" aria-label="返回加工助手" title="返回加工助手" className="flex size-12 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-5" aria-hidden /></Link>
      <div><p className="text-xs font-medium text-muted">加工助手</p><h1 className="mt-1 text-xl font-semibold">斜进刀角度</h1></div>
    </header>
    <section aria-labelledby="ramp-form-heading" className="panel min-w-0 space-y-5 p-4 md:p-5">
      <h2 id="ramp-form-heading" className="text-base font-semibold">进刀参数</h2>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-body">轮廓形状</legend>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(shapes).map(([value, label]) => <label key={value} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-md border border-line-strong px-2 text-sm text-ink has-checked:border-accent has-checked:bg-accent-soft">
            <input type="radio" name="ramp-shape" value={value} checked={shape === value} onChange={() => setShape(value as Shape)} />
            {label}
          </label>)}
        </div>
      </fieldset>
      <RampCalculator key={shape} shape={shape} />
    </section>
    <details className="panel p-4 text-sm leading-6 text-muted">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-body">计算公式与参考</summary>
      <div className="space-y-2 pt-2">
        <p>以 XY 平面为基准，角度 = atan2(Z 下降量, 刀心 XY 路径长度) × 180 / π。</p>
        <p>结果可用于填写或核对 UG/NX 的 Ramp Angle。刀具允许的最大斜进刀角度以刀具资料为准。</p>
        <p><a className="inline-flex min-h-11 items-center text-accent underline" href="https://blogs.sw.siemens.com/nx-manufacturing/nx-for-manufacturing-enhanced-mold-and-die-machining-in-nx-cam-12-0-2/" target="_blank" rel="noreferrer">Siemens NX CAM 螺旋进刀说明</a></p>
      </div>
    </details>
  </main>
}
