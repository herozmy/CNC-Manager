import { WORK_OFFSETS } from './polar-drilling'

export const facingDefaults = {
  mode: 'rectangle', axis: 'X', x: '0', y: '0', endX: '', endY: '', length: '', width: '',
  origin: 'bottom-left', diameter: '', percent: '60', clearance: '3', bottom: '', depth: '', safe: '30',
  offset: 'G54', program: '1000', tool: '1', rpm: '', feed: '', plunge: '', coolant: true, useSubprogram: false,
}
export type FacingInput = typeof facingDefaults
export const facingOrigins = [
  ['top-left', '左上角', 0, 1], ['top-center', '碰 Y＋侧，X 分中', 0.5, 1], ['top-right', '右上角', 1, 1],
  ['middle-left', '碰 X−侧，Y 分中', 0, 0.5], ['center', '毛坯中心', 0.5, 0.5], ['middle-right', '碰 X＋侧，Y 分中', 1, 0.5],
  ['bottom-left', '左下角', 0, 0], ['bottom-center', '碰 Y−侧，X 分中', 0.5, 0], ['bottom-right', '右下角', 1, 0],
] as const
type Point = { x: number; y: number }
const limit = 99999999
const mm = (n: number) => String(n / 1000) + (n % 1000 === 0 ? '.' : '')
const xy = (p: Point) => `X${mm(p.x)} Y${mm(p.y)}`

// Distances are integer micrometres. The first cutter center is on the stock edge.
function facingPasses(span: number, diameter: number, percent: number) {
  const step = Math.floor(diameter * percent / 100000)
  if (![span, diameter, percent].every(Number.isSafeInteger) || span <= 0 || diameter <= 0 || percent > 100000 || step < 1) return null
  const lanes = 1 + Math.ceil(Math.max(0, span - diameter / 2) / step)
  return { lanes, step }
}

export function buildFacing(input: FacingInput) {
  const errors: Partial<Record<keyof FacingInput, string>> = {}
  function read(key: keyof FacingInput, min = -limit, max = limit, integer = false) {
    const raw = String(input[key]).trim()
    const value = integer ? Number(raw) : Math.round(Number(raw) * 1000)
    if (!(integer ? /^\d+$/ : /^[+-]?(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/).test(raw) || value < min || value > max) {
      errors[key] = integer ? `请输入 ${min}～${max} 的整数` : `请输入 ${min / 1000}～${max / 1000}，最多三位小数`
    }
    return value
  }
  const bottom = read('bottom', -limit, -1), depth = read('depth', 1), safe = read('safe', 1)
  const programNo = read('program', 1, 9999, true), tool = read('tool', 1, 9999, true)
  const rpm = read('rpm', 1, 99999, true), feed = read('feed', 1), plunge = read('plunge', 1)
  if (!WORK_OFFSETS.some(offset => offset === input.offset)) errors.offset = '请选择工件坐标系'
  const layers = Math.ceil(-bottom / depth)
  let path: Point[] = [], lanes = 1, actualStep = 0
  let passes: ReturnType<typeof facingPasses> = null
  let overrun = 0
  let bounds: { min: Point; max: Point } | undefined
  if (input.mode === 'line') {
    const x = read('x'), y = read('y')
    const end = { x: read('endX'), y: read('endY') }
    if (x === end.x && y === end.y) errors.endX = '起点和终点不能重合'
    path = [{ x, y }, end]
  } else {
    const length = read('length', 1), width = read('width', 1)
    const origin = facingOrigins.find(([id]) => id === input.origin)
    if (!origin) errors.origin = '请选择 XY 原点位置'
    const diameter = read('diameter', 1), percent = read('percent', 1, 100000), extra = read('clearance', 0)
    const alongX = input.axis === 'X'
    const span = alongX ? width : length
    passes = facingPasses(span, diameter, percent)
    if (!passes && !errors.percent && !errors.diameter && !errors.length && !errors.width) errors.percent = '步距不足 0.001 mm'
    lanes = passes?.lanes ?? 0
    actualStep = lanes > 1 && passes ? passes.step : 0
    if (layers * lanes > 1000) errors.depth = '切削走刀超过 1,000 刀，请调整步距或每层切深'
    if (passes && origin && !Object.keys(errors).length) {
      const x = Math.floor(-length * origin[2]) || 0, y = Math.floor(-width * origin[3]) || 0
      overrun = (lanes - 1) * passes.step + diameter / 2 - span
      bounds = { min: { x, y }, max: { x: x + length, y: y + width } }
      const start = alongX ? bounds.min.x : bounds.min.y
      const end = alongX ? bounds.max.x : bounds.max.y
      const cross = alongX ? y : x
      const low = Math.floor(start - diameter / 2 - extra)
      const high = Math.ceil(end + diameter / 2 + extra)
      const point = (a: number, b: number) => alongX ? { x: a, y: b } : { x: b, y: a }
      for (let i = 0; i < lanes; i++) {
        const b = cross + i * passes.step
        const [from, to] = i % 2 === 0 ? [low, high] : [high, low]
        path.push(point(from, b), point(to, b))
      }
    }
  }
  if (layers * lanes > 1000 && !errors.depth) errors.depth = '切削走刀超过 1,000 刀，请调整每层切深'
  if (path.some(p => Math.abs(p.x) > limit || Math.abs(p.y) > limit)) errors[input.mode === 'line' ? 'x' : 'origin'] = '生成坐标超出 ±99999.999 mm'
  const lift = safe - bottom
  if (input.useSubprogram && lift > limit) errors.safe = '安全 Z 与总切深之和超出坐标范围'
  if (Object.keys(errors).length) return { errors, passes, plan: null }
  const depths = Array.from({ length: layers }, (_, i) => Math.max(bottom, -(i + 1) * depth))
  const programName = (number: number) => 'O' + String(number).padStart(4, '0')
  const nc = (blocks: string[]) => blocks.join('\r\n') + '\r\n'
  const name = programName(programNo)
  const blocks = ['%', name, 'G17 G21 G40 G49 G80 G90 G94', `T${tool} M06`, input.offset,
    'G52 X0. Y0. Z0.', `S${rpm} M03`, `G00 G43 H${tool} Z${mm(input.useSubprogram ? lift : safe)}`]
  if (input.coolant) blocks.push('M08')
  const startXY = `G00 ${xy(path[0])}`
  const laneBlocks = path.slice(1).map((p, i) => `G01 ${xy(p)}${i === 0 ? ` F${mm(feed)}` : ''}`)
  const subprograms: { filename: string; code: string }[] = []
  if (input.useSubprogram) {
    blocks.push(startXY)
    const repeats = Math.floor(-bottom / depth)
    const remainder = -bottom % depth
    let subNo = programNo
    function addSubprogram(cut: number, repeat: number) {
      subNo = subNo % 9999 + 1
      const subName = programName(subNo)
      subprograms.push({ filename: subName + '.nc', code: nc(['%', subName,
        `G91 G01 Z${mm(-lift)} F${mm(plunge)}`, `G91 G01 Z${mm(-cut)} F${mm(plunge)}`,
        'G90', ...laneBlocks, `G91 G00 Z${mm(lift)}`, `G90 ${startXY}`, 'M99', '%']) })
      const count = repeat > 1 ? String(repeat).padStart(3, '0') : ''
      blocks.push(`M98 P${count}${subName.slice(1)}`)
    }
    if (repeats) addSubprogram(depth, repeats)
    if (remainder) addSubprogram(remainder, 1)
  } else {
    for (const z of depths) {
      blocks.push(startXY, `G01 Z${mm(z)} F${mm(plunge)}`, ...laneBlocks, `G00 Z${mm(safe)}`)
    }
  }
  blocks.push('M09', 'M05', 'M30', '%')
  return { errors, passes, plan: { path, bounds, depths, lanes, actualStep, overrun, filename: name + '.nc', code: nc(blocks), subprograms } }
}
