import { useSessionActivity } from './auth/useSessionActivity'
import { useQueryClient } from '@tanstack/react-query'
import { lazy, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { QueryKey } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ApiError, FORBIDDEN_EVENT, UNAUTHORIZED_EVENT } from './api/client'
import { authorizationKey, clearBusinessCache, SESSION_KEY, setSession, useSession } from './auth/session'
import type { Session } from './auth/session'
import { ErrorState, Spinner } from './components/ui/State'
import { api } from './api'
import AppShell from './layout/AppShell'
import AuthPage from './pages/AuthPage'
import DrawingPage from './pages/DrawingPage'
import MePage from './pages/MePage'
import AccountPage from './pages/AccountPage'
import MachinesPage from './pages/MachinesPage'
import MachinePage from './pages/MachinePage'
import NewDrawingPage from './pages/NewDrawingPage'
import OverviewPage from './pages/OverviewPage'
import { ThemeProvider } from './layout/ThemeProvider'

const ProgramPage = lazy(() => import('./pages/ProgramPage'))
const AuditPage = lazy(() => import('./pages/AuditPage'))
const BackupPage = lazy(() => import('./pages/BackupPage'))
const GCodePage = lazy(() => import('./pages/GCodePage'))
const FacingPage = lazy(() => import('./pages/FacingPage'))
const DrillingPage = lazy(() => import('./pages/DrillingPage'))
const PolarDrillingPage = lazy(() => import('./pages/PolarDrillingPage'))
const ArrayDrillingPage = lazy(() => import('./pages/ArrayDrillingPage'))
const TappingPage = lazy(() => import('./pages/TappingPage'))
const RampAnglePage = lazy(() => import('./pages/RampAnglePage'))
const ToolsPage = lazy(() => import('./pages/ToolsPage'))
const PreparationPage = lazy(() => import('./pages/PreparationPage'))
const DrawingPreparationPage = lazy(() => import('./pages/PreparationPage').then(module => ({ default: module.DrawingPreparationPage })))

export default function App() {
  return <ThemeProvider><Application /></ThemeProvider>
}

function Application() {
  const qc = useQueryClient()
  const session = useSession()
  const idleWarning = useSessionActivity(session.data?.state === 'in' ? session.data.user.id : undefined)
  const expiredPreparation = useRef<{ account: string; username: string; drafts: [QueryKey, unknown][] } | null>(null)
  const location = useLocation()
  const [checking, setChecking] = useState(false)
  const [denied, setDenied] = useState<{ locationKey: string; authorization: string } | null>(null)

  // 任何接口返回 401（会话过期）都回到登录页
  useEffect(() => {
    const onUnauthorized = () => {
      const current = qc.getQueryData<Session>(SESSION_KEY)
      const drafts = qc.getQueriesData<{ dirty?: boolean }>({ queryKey: ['preparation-draft'] })
        .filter(([, draft]) => draft?.dirty)
      if (current?.state === 'in' && drafts.length) {
        expiredPreparation.current = { account: authorizationKey(current), username: current.user.username, drafts }
      }
      setDenied(null)
      setSession(qc, expiredPreparation.current
        ? { state: 'out', notice: '登录已失效。请在此标签页重新登录原账号以恢复加工准备单。', username: expiredPreparation.current.username }
        : { state: 'out' })
    }
    let refreshing = false
    const onForbidden = () => {
      if (refreshing) return
      refreshing = true
      const previous = authorizationKey(qc.getQueryData<Session>(SESSION_KEY))
      clearBusinessCache(qc)
      setChecking(true)
      void api.me().then((user) => {
        const next: Session = { state: 'in', user }
        // An unchanged identity cannot fix a persistent denial. Wait for an
        // explicit retry/navigation instead of remounting the rejected query.
        setDenied(authorizationKey(next) === previous ? { locationKey: location.key, authorization: previous } : null)
        setSession(qc, next)
      }).catch((err: unknown) => {
        if ((err instanceof Error || err instanceof DOMException) && err.name === 'AbortError') return
        setSession(qc, { state: 'out', notice: '权限已改变，请重新登录或联系管理员。' })
      }).finally(() => {
        refreshing = false; setChecking(false)
      })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    window.addEventListener(FORBIDDEN_EVENT, onForbidden)
    return () => { window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized); window.removeEventListener(FORBIDDEN_EVENT, onForbidden) }
  }, [qc, location.key])

  useLayoutEffect(() => {
    if (session.data?.state === 'setup') expiredPreparation.current = null
    if (session.data?.state !== 'in' || !expiredPreparation.current) return
    const { account, username, drafts } = expiredPreparation.current
    expiredPreparation.current = null
    if (account !== authorizationKey(session.data) || username !== session.data.user.username) return
    qc.setQueryDefaults(['preparation-draft'], { gcTime: Infinity })
    for (const [key, draft] of drafts) qc.setQueryData(key, draft)
  }, [qc, session.data])

  // Inline tool drafts survive internal navigation; warn before losing the login's in-memory drafts.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const hasDirtyDraft = ['version-tools-draft', 'preparation-draft'].some(prefix =>
        qc.getQueriesData<{ dirty: boolean }>({ queryKey: [prefix] }).some(([, draft]) => draft?.dirty))
      if (!hasDirtyDraft && !expiredPreparation.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [qc])

  if (checking || session.isPending) return <Spinner />
  // A failed background check must not unmount forms with unsaved input.
  // Explicit authorization failures still use the normal sign-out/denial path.
  const temporarySessionError = session.isError && session.data?.state === 'in' && (
    session.error instanceof TypeError || (session.error instanceof ApiError && session.error.status >= 500)
  )
  if (session.isError && !temporarySessionError) return <ErrorState message="无法连接服务器" onRetry={() => session.refetch()} />
  if (!session.data) return <Spinner />
  if (session.data.state !== 'in') return <AuthPage setup={session.data.state === 'setup'} notice={session.data.state === 'out' ? session.data.notice : undefined} initialUsername={session.data.state === 'out' ? session.data.username : undefined} />
  if (denied?.locationKey === location.key && denied.authorization === authorizationKey(session.data)) return (
    <Routes><Route element={<AppShell />}><Route path="*" element={<ErrorState message="没有此操作的权限，请联系管理员。" onRetry={() => setDenied(null)} />} /></Route></Routes>
  )

  return (
    <>
    {temporarySessionError && <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 bg-warning-soft px-4 py-2 text-sm text-warning">
      <p>连接暂时中断，未提交内容仍保留在当前页面。请恢复网络后重试。</p>
      <button type="button" className="min-h-12 shrink-0 underline disabled:opacity-50" disabled={session.isFetching} onClick={() => void session.refetch()}>重新连接</button>
    </div>}
    {idleWarning && qc.getQueriesData<{ dirty?: boolean }>({ queryKey: ['preparation-draft'] }).some(([, draft]) => draft?.dirty) &&
      <p role="status" className="bg-warning-soft px-4 py-2 text-center text-sm text-warning">
        已闲置约 25 分钟。默认会话闲置 30 分钟后到期，请打印或另存加工准备单。
      </p>}
    <Routes key={authorizationKey(session.data)}>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        <Route path="drawings/new" element={<NewDrawingPage />} />
        <Route path="drawings/:id" element={<DrawingPage />} />
        <Route path="drawings/:id/preparation" element={<DrawingPreparationPage />} />
        <Route path="drawings/:id/programs/:programId" element={<ProgramPage />} />
        <Route path="tools" element={<ToolsPage />} />
        <Route path="tools/preparation" element={<PreparationPage />} />
        <Route path="tools/gcode" element={<GCodePage />} />
        <Route path="tools/gcode/facing" element={<FacingPage />} />
        <Route path="tools/gcode/drilling" element={<DrillingPage />} />
        <Route path="tools/gcode/line-drilling" element={<ArrayDrillingPage key="line" kind="line" />} />
        <Route path="tools/gcode/grid-drilling" element={<ArrayDrillingPage key="grid" kind="grid" />} />
        <Route path="tools/gcode/polar-drilling" element={<PolarDrillingPage />} />
        <Route path="tools/tapping" element={<TappingPage />} />
        <Route path="tools/ramp-angle" element={<RampAnglePage />} />
        <Route path="machines" element={<MachinesPage />} />
        <Route path="machines/:id" element={<MachinePage />} />
        <Route path="me" element={<MePage />} />
        <Route path="me/account" element={<AccountPage />} />
        <Route path="me/backup" element={<BackupPage />} />
        <Route path="admin" element={<Navigate to="/me/account" replace />} />
        <Route path="admin/audit" element={<AuditPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </>
  )
}
