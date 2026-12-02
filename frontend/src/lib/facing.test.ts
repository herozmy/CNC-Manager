import { expect, test } from 'vitest'
import { buildFacing, facingDefaults } from './facing'

const sample = {
  ...facingDefaults, mode: 'line', x: '0', y: '0', endX: '50', endY: '-20',
  bottom: '-1.25', depth: '.5', program: '23', tool: '8', rpm: '1500', feed: '300', plunge: '75',
}
test('generates a diagonal cut at each depth and retracts before repositioning', () => {
  const plan = buildFacing(sample).plan!
  expect(plan.depths).toEqual([-500, -1000, -1250])
  expect(plan.filename).toBe('O0023.nc')
  expect(plan.code).toContain('G01 X50. Y-20. F300.\r\nG00 Z30.\r\nG00 X0. Y0.')
  expect(plan.code).toContain('G01 Z-1.25 F75.')
  expect(plan.code).toMatch(/^[\x20-\x7e\r\n]+$/)
  expect(plan.code.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
})

const rectangle = { ...sample, mode: 'rectangle', length: '80', width: '80',
  diameter: '50', percent: '50', origin: 'center' }

test.each(['X', 'Y'])('starts on the stock edge and keeps the full step along %s', axis => {
  const plan = buildFacing({ ...rectangle, axis }).plan!
  const transverse = axis === 'X' ? 'y' : 'x'
  const longitudinal = axis === 'X' ? 'x' : 'y'
  expect(plan.path.filter((_, i) => i % 2 === 0).map(p => p[transverse])).toEqual([-40000, -15000, 10000, 35000])
  expect(plan.path.slice(0, 4).map(p => p[longitudinal])).toEqual([-68000, 68000, 68000, -68000])
  expect(plan.overrun).toBe(20000)
})

test.each([
  ['top-left', 0, -80000], ['top-center', -40000, -80000], ['top-right', -80000, -80000],
  ['middle-left', 0, -40000], ['center', -40000, -40000], ['middle-right', -80000, -40000],
  ['bottom-left', 0, 0], ['bottom-center', -40000, 0], ['bottom-right', -80000, 0],
])('converts the %s origin to a stock corner', (origin, x, y) => {
  expect(buildFacing({ ...rectangle, origin }).plan?.bounds?.min).toEqual({ x, y })
})

test('preserves stock size when a centered half-width falls between grid positions', () => {
  const plan = buildFacing({ ...rectangle, width: '80.001' }).plan!
  expect(plan.bounds?.min.y).toBe(-40001)
  expect(plan.bounds?.max.y).toBe(40000)
})

test('repeats equal subprogram cuts and safely returns before the remainder pass', () => {
  const plan = buildFacing({ ...rectangle, program: '1000', bottom: '-0.6', depth: '.25', useSubprogram: true }).plan!
  expect(plan.depths).toEqual([-250, -500, -600])
  expect(plan.code).toContain('G00 X-68. Y-40.\r\nM98 P0021001\r\nM98 P1002')
  expect(plan.subprograms.map(file => file.filename)).toEqual(['O1001.nc', 'O1002.nc'])
  let z = 30600
  let previousCut = 0
  const depths = [plan.subprograms[0], plan.subprograms[0], plan.subprograms[1]].map(({ code }) => {
    const shifts = [...code.matchAll(/G91 G0[01] Z(-?[.\d]+)/g)].map(match => Math.round(Number(match[1]) * 1000))
    expect(z + shifts[0]).toBe(previousCut)
    const cut = z + shifts[0] + shifts[1]
    previousCut = cut
    z = cut + shifts[2]
    expect(z).toBeGreaterThanOrEqual(30000)
    expect(code).toContain('G91 G00 Z30.6\r\nG90 G00 X-68. Y-40.\r\nM99')
    return cut
  })
  expect(depths).toEqual(plan.depths)
})

test('exports only the subprograms that are used', () => {
  const make = (bottom: string) => buildFacing({ ...rectangle, program: '1000', bottom, depth: '.25', useSubprogram: true }).plan!
  expect(make('-.1').subprograms.map(file => file.filename)).toEqual(['O1001.nc'])
  expect(make('-.5').code).toContain('M98 P0021001')
  expect(make('-.5').subprograms).toHaveLength(1)
  expect(buildFacing(rectangle).plan?.subprograms).toEqual([])
})

test('rejects invalid distances, coordinates and programs over the pass limit', () => {
  for (const change of [{ endX: '0', endY: '0' }, { bottom: '0' }, { depth: '.0001' }, { depth: '.001' },
    { safe: '0' }, { endX: '100000' }, { offset: 'G60' }]) {
    expect(buildFacing({ ...sample, ...change }).plan).toBeNull()
  }
  expect(buildFacing({ ...sample, mode: 'rectangle', length: '10', width: '10', diameter: '5', percent: '101' }).plan).toBeNull()
})
