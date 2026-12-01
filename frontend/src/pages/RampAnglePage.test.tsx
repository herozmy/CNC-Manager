import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import App from '../App'
import { mockApi, renderApp, user } from '../test-utils'
import RampAnglePage from './RampAnglePage'

const mode = () => screen.getByLabelText('进刀方式')
const angle = () => screen.queryByLabelText('计算角度')
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

test('直线按槽内可用长度扣除刀径并拒绝过短行程', () => {
  renderApp(<RampAnglePage />)
  expect(mode()).toHaveValue('linear')
  fill('槽内可用长度（mm）', '50')
  fill('每刀下刀量（mm）', '2')
  expect(angle()).not.toBeInTheDocument()
  fill('刀具直径（mm）', '10')
  expect(angle()).toHaveTextContent('2.8624°')
  expect(screen.getByLabelText('刀心 XY 长度')).toHaveTextContent('40 mm')
  fill('刀具直径（mm）', '50')
  expect(angle()).not.toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('槽内可用长度必须大于刀具直径')
})

test('矩形和圆形整圈按刀径偏置计算，异形使用实测整圈刀心周长', () => {
  renderApp(<RampAnglePage />)
  fill('进刀方式', 'contour')
  fill('刀具直径（mm）', '10')
  fill('工件长度（mm）', '40')
  fill('工件宽度（mm）', '20')
  fill('每圈下刀量（mm）', '2')
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent('151.4159265 mm')
  expect(angle()).toHaveTextContent('0.7568°')
  fill('外轮廓形状', 'circle')
  expect(angle()).not.toBeInTheDocument()
  fill('刀具直径（mm）', '10')
  fill('工件外径（mm）', '20')
  fill('每圈下刀量（mm）', '2')
  expect(angle()).toHaveTextContent('1.2157°')
  expect(screen.queryByLabelText('进刀范围')).not.toBeInTheDocument()
  fill('外轮廓形状', 'irregular')
  fill('刀具直径（mm）', '10')
  fill('整圈刀心 XY 周长（mm）', '100')
  fill('每圈下刀量（mm）', '2')
  expect(angle()).toHaveTextContent('1.1458°')
  fill('刀具直径（mm）', '12')
  expect(angle()).toHaveTextContent('1.1458°')
  fill('每圈下刀量（mm）', '0.000001')
  expect(angle()).toHaveTextContent('<0.0001°')
})

test.each([
  ['bore', '孔径（mm）', '10 mm', '31.41592654 mm', '3.6426°'],
  ['outer', '工件外径（mm）', '30 mm', '94.24777961 mm', '1.2157°'],
])('螺旋 %s 以刀心轨迹周长计算每圈坡度', (value, label, diameter, length, expected) => {
  renderApp(<RampAnglePage />)
  fill('进刀方式', value)
  fill('刀具直径（mm）', '10')
  fill(label, '20')
  fill('每圈下刀量（mm）', '2')
  expect(angle()).toHaveTextContent(expected)
  expect(screen.getByLabelText('刀心轨迹直径')).toHaveTextContent(diameter)
  expect(screen.getByLabelText('每圈 XY 长度')).toHaveTextContent(length)
})

test('无效尺寸或孔径过小清除结果，修正后恢复', () => {
  renderApp(<RampAnglePage />)
  fill('进刀方式', 'bore')
  fill('刀具直径（mm）', '10')
  fill('每圈下刀量（mm）', '2')
  for (const invalid of ['0', '-1', 'Infinity', '9'.repeat(310), '10', '9', '']) {
    fill('孔径（mm）', '20')
    expect(angle()).toBeInTheDocument()
    fill('孔径（mm）', invalid)
    expect(angle()).not.toBeInTheDocument()
    expect(screen.getByLabelText('孔径（mm）')).toHaveAttribute('aria-invalid', String(invalid !== ''))
    if (invalid === '9' || invalid === '10') expect(screen.getByRole('alert')).toHaveTextContent('孔径必须大于刀具直径')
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
