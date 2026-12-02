import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import App from '../App'
import { mockApi, renderApp, user } from '../test-utils'
import RampAnglePage from './RampAnglePage'

const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))
const angle = () => screen.queryByLabelText('计算角度')
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

test('入口显示三种轮廓，默认圆形和中心', () => {
  renderApp(<RampAnglePage />)
  expect(screen.getAllByRole('radio')).toHaveLength(3)
  expect(screen.getByRole('radio', { name: '圆形' })).toBeChecked()
  expect(screen.getByRole('radio', { name: '方形' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: '任意形' })).toBeInTheDocument()
  expect(screen.getByLabelText('刀具位置')).toHaveValue('center')
})

test('矩形整圈按刀径偏置计算，异形使用实测整圈刀心周长', () => {
  renderApp(<RampAnglePage />)
  choose('方形')
  fill('刀具直径（mm）', '10')
  fill('工件长度（mm）', '40')
  fill('工件宽度（mm）', '20')
  fill('每圈下刀量（mm）', '2')
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent('120 mm')
  fill('刀具位置', 'inside')
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent('80 mm')
  fill('工件宽度（mm）', '10')
  expect(angle()).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('工件宽度必须大于刀具直径')
  fill('工件宽度（mm）', '20')
  fill('刀具位置', 'outside')
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent('151.4159265 mm')
  expect(angle()).toHaveTextContent('0.7568°')
  expect(screen.queryByLabelText('进刀范围')).not.toBeInTheDocument()
  choose('任意形')
  expect(angle()).not.toBeInTheDocument()
  fill('刀具直径（mm）', '10')
  fill('整圈曲线长度（mm）', '100')
  fill('每圈下刀量（mm）', '2')
  expect(angle()).toHaveTextContent('1.1458°')
  fill('刀具位置', 'inside')
  expect(angle()).toHaveTextContent('1.6703°')
  fill('刀具位置', 'outside')
  expect(angle()).toHaveTextContent('0.8719°')
  fill('刀具位置', 'inside')
  fill('整圈曲线长度（mm）', '30')
  expect(angle()).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('整圈曲线长度必须大于')
  fill('整圈曲线长度（mm）', '100')
  fill('刀具位置', 'center')
  fill('刀具直径（mm）', '12')
  expect(angle()).toHaveTextContent('1.1458°')
  fill('每圈下刀量（mm）', '0.000001')
  expect(angle()).toHaveTextContent('<0.0001°')
})

test.each([
  ['inside', '10 mm', '31.41592654 mm', '3.6426°'],
  ['outside', '30 mm', '94.24777961 mm', '1.2157°'],
  ['center', '20 mm', '62.83185307 mm', '1.8232°'],
])('圆形 %s 以刀心轨迹周长计算每圈坡度', (value, diameter, length, expected) => {
  renderApp(<RampAnglePage />)
  fill('刀具位置', value)
  fill('刀具直径（mm）', '10')
  fill('工件直径（mm）', '20')
  fill('每圈下刀量（mm）', '2')
  expect(angle()).toHaveTextContent(expected)
  expect(screen.getByLabelText('刀心轨迹直径')).toHaveTextContent(diameter)
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent(length)
})

test('无效尺寸或孔径过小清除结果，修正后恢复', () => {
  renderApp(<RampAnglePage />)
  fill('刀具位置', 'inside')
  fill('刀具直径（mm）', '10')
  fill('每圈下刀量（mm）', '2')
  for (const invalid of ['0', '-1', 'Infinity', '9'.repeat(310), '10', '9', '']) {
    fill('工件直径（mm）', '20')
    expect(angle()).toBeInTheDocument()
    fill('工件直径（mm）', invalid)
    expect(angle()).not.toBeInTheDocument()
    expect(screen.getByLabelText('工件直径（mm）')).toHaveAttribute('aria-invalid', String(invalid !== ''))
    if (invalid === '9' || invalid === '10') expect(screen.getByRole('alert')).toHaveTextContent('工件直径必须大于刀具直径')
  }
})

test('登录后从加工助手进入计算页并返回', async () => {
  mockApi(r => {
    if (r.path === '/auth/status') return { body: { setupRequired: false } }
    if (r.path === '/auth/me') return { body: user }
    if (r.path === '/meta') return { body: { version: '2.7.4' } }
  })
  try {
    renderApp(<App />, '/tools')
    const keyboard = userEvent.setup()
    const card = await screen.findByRole('link', { name: /斜进刀角度/ })
    expect(card).toHaveAttribute('href', '/tools/ramp-angle')
    await keyboard.click(card)
    expect(await screen.findByRole('heading', { name: '斜进刀角度' })).toBeInTheDocument()
    await keyboard.click(screen.getByRole('link', { name: '返回加工助手' }))
    expect(await screen.findByRole('heading', { name: '加工助手' })).toBeInTheDocument()
  } finally {
    vi.unstubAllGlobals()
  }
})
