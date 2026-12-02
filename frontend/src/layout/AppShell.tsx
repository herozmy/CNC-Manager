import { Suspense } from 'react'
import { Spinner } from '../components/ui/State'
import clsx from 'clsx'
import { Calculator, Factory, FolderKanban, Moon, PanelLeftClose, PanelLeftOpen, Plus, Sun, UserCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAccess } from '../auth/permissions'
import { useTheme } from './theme'
import AccountToolbar from './AccountToolbar'

const items = [
  { to: '/', label: '总览', icon: FolderKanban },
  { to: '/drawings/new', label: '新建图纸', icon: Plus },
  { to: '/tools', label: '加工助手', icon: Calculator },
  { to: '/me', label: '高级管理', icon: UserCircle2 },
] as const

export default function AppShell() {
  const access = useAccess()
  const { pathname } = useLocation()
  const { theme, toggle } = useTheme()
  const [collapsed, setCollapsed] = useState(false)
  const isMachine = pathname.startsWith('/machines')
  const isMine = pathname.startsWith('/me') || pathname.startsWith('/admin')
  const isActive = (to: string) => to === '/me' ? isMine : to === '/tools' ? pathname === '/tools' || pathname.startsWith('/tools/') : to === '/drawings/new' ? pathname === to : pathname === '/' || (pathname.startsWith('/drawings/') && pathname !== '/drawings/new')
  const visibleItems = items.filter(item => item.to !== '/drawings/new' || access.can('create'))

  const desktopItems = [
    { ...items[0], label: '图纸总览' },
    ...(access.can('read') ? [{ to: '/machines', label: '机台台账', icon: Factory }] : []),
    items[2],
    items[3],
  ]
  const workspace = pathname === '/' || /^\/drawings\/[^/]+\/programs\/[^/]+$/.test(pathname)

  return <div className="min-h-dvh bg-canvas text-ink [overflow-wrap:anywhere] md:flex">
    <a href="#page-content" className="sr-only z-50 bg-surface p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">跳到页面内容</a>
    <aside className={clsx('sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-[#232936] bg-[#13161d] text-neutral-200 md:flex', collapsed ? 'w-16' : 'w-56')}>
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-[#232936] px-3">
        <Link to="/" aria-label="CNC-Manager 总览" className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-amber-500 font-mono text-sm font-bold text-neutral-950" aria-hidden>NC</span>
          {!collapsed && <span className="min-w-0"><span className="block truncate text-sm font-semibold text-white">CNC-Manager</span><span className="block text-[10px] tracking-wider text-neutral-400">台账系统</span></span>}
        </Link>
        {!collapsed && <button type="button" onClick={() => setCollapsed(true)} aria-label="收起侧边栏" className="flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-neutral-800"><PanelLeftClose className="size-4" aria-hidden /></button>}
      </div>
      <nav aria-label="桌面导航" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 py-4">
        {!collapsed && <p className="mb-2 px-3 text-xs text-neutral-400">核心台账</p>}
        {desktopItems.map(({ to, label, icon: Icon }) => {
          const active = to === '/machines' ? isMachine : isActive(to)
          return <div key={to} className={to === '/me' ? 'mt-auto border-t border-[#232936] pt-2' : undefined}>
            {!collapsed && to === (access.can('read') ? '/machines' : '/tools') && <p className="mt-5 mb-2 px-3 text-xs text-neutral-400">车间与工具</p>}
            <Link to={to} aria-label={label} title={collapsed ? label : undefined} aria-current={active ? 'page' : undefined} className={clsx('flex min-h-12 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400', collapsed && 'justify-center px-0', active ? 'bg-amber-400/10 text-amber-300 shadow-[inset_3px_0_0_#eab157]' : 'text-neutral-300 hover:bg-neutral-800')}>
              <Icon className="size-5 shrink-0" aria-hidden />{!collapsed && <span>{label}</span>}
            </Link>
          </div>
        })}
      </nav>
      <div className="space-y-1 border-t border-[#232936] p-2">
        <button type="button" onClick={toggle} aria-label={theme === 'dark' ? '切换日间模式' : '切换暗色模式'} title={theme === 'dark' ? '日间模式' : '暗色模式'} className={clsx('flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-sm text-neutral-300 hover:bg-neutral-800', collapsed && 'justify-center px-0')}>
          {theme === 'dark' ? <Sun className="size-5 shrink-0 text-amber-400" aria-hidden /> : <Moon className="size-5 shrink-0 text-sky-400" aria-hidden />}{!collapsed && <span>{theme === 'dark' ? '车间暗色模式' : '日间明亮模式'}</span>}
        </button>
        {collapsed && <button type="button" onClick={() => setCollapsed(false)} aria-label="展开侧边栏" className="flex min-h-12 w-full items-center justify-center rounded-md hover:bg-neutral-800"><PanelLeftOpen className="size-5" aria-hidden /></button>}
      </div>
    </aside>

    <div className={clsx('min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0', workspace && 'workspace-grid')}>
      {!(pathname === '/me/account' && access.admin) && <div className="flex h-14 items-center justify-between gap-2 border-b border-line bg-surface px-4 md:justify-end md:px-6">
        <Link to="/" aria-label="CNC-Manager 总览" className="flex min-w-0 items-center gap-2 text-sm font-semibold md:hidden">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-action font-mono text-xs text-on-action" aria-hidden>NC</span>
          <span className="truncate">CNC-Manager</span>
        </Link>
        <AccountToolbar />
      </div>}
      <div id="page-content" tabIndex={-1} className="min-w-0 outline-none"><Suspense fallback={<Spinner />}><Outlet /></Suspense></div>
    </div>

    <nav aria-label="主导航" className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-line bg-surface/95 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
      {visibleItems.map(({ to, label, icon: Icon }) => <Link key={to} to={to} aria-label={label} aria-current={isActive(to) || (to === '/me' && isMachine) ? 'page' : undefined} className={clsx('relative flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-md text-xs', isActive(to) || (to === '/me' && isMachine) ? 'font-semibold text-action' : 'text-muted')}>
        {(isActive(to) || (to === '/me' && isMachine)) && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-action" />}<Icon className="size-5" aria-hidden /><span>{label}</span>
      </Link>)}
    </nav>
  </div>
}
