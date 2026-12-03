// Installed only by the iPhone app, including when it displays a server-hosted UI.
(() => {
  const style = document.createElement('style')
  style.textContent = `
    @media (max-width: 767px) {
      nav[aria-label="主导航"] { padding-top: 0; padding-bottom: env(safe-area-inset-bottom); }
      nav[aria-label="主导航"] > a { min-height: 48px; }
      div:has(> #page-content) { padding-bottom: calc(48px + env(safe-area-inset-bottom)); }
    }
    .cnc-switch-card { display:flex; align-items:center; gap:12px; padding:14px 16px; }
    .cnc-switch-card strong, .cnc-switch-card small { display:block; }
    .cnc-switch-card small { color:var(--ui-subtle); margin-top:3px; }
    .cnc-switch-card .arrow { margin-left:auto; }
    .cnc-switch-link { display:block; text-align:center; padding:12px; color:var(--ui-accent); }
  `
  document.head.append(style)
  let lastColor
  function syncStatusBar() {
    const bridge = window.webkit?.messageHandlers?.statusBar
    if (!bridge) return
    const root = getComputedStyle(document.documentElement)
    const header = document.querySelector('#page-content')?.previousElementSibling
    const headerColor = header && getComputedStyle(header).backgroundColor
    const rgb = headerColor?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
    const surface = root.getPropertyValue('--ui-surface').trim()
    const fallback = document.querySelector('form input[type="password"]')
      ? document.querySelector('meta[name="theme-color"]')?.content
      : surface
    const hex = rgb ? rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')
      : fallback?.replace(/^#/, '')
    if (!/^[0-9a-f]{6}$/i.test(hex) || hex === lastColor) return
    lastColor = hex
    bridge.postMessage(parseInt(hex, 16))
  }
  new MutationObserver(syncStatusBar).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme', 'class', 'style']
  })
  function update() {
    syncStatusBar()
    const grid = location.pathname === '/me'
      && document.querySelector('section[aria-labelledby="management-heading"] .grid')
    const fallback = !grid && !document.querySelector('nav[aria-label="主导航"]')
      && (document.querySelector('form input[type="password"]')?.closest('form')
        || document.querySelector('[role="alert"]'))
    const host = grid || fallback
    const current = document.getElementById('cnc-ios-switch')
    if (host && current?.parentElement === host) return
    current?.remove()
    if (!host) return
    const link = document.createElement('a')
    link.id = 'cnc-ios-switch'
    link.href = 'cncmanager://switch'
    link.className = grid ? 'panel cnc-switch-card' : 'cnc-switch-link'
    if (grid) {
      link.innerHTML = '<span aria-hidden="true">⇄</span><span><strong>切换连接</strong><small>当前连接 · __CNC_MODE__</small></span><span class="arrow" aria-hidden="true">›</span>'
      host.prepend(link)
    } else {
      link.textContent = '切换连接'
      host.append(link)
    }
  }
  new MutationObserver(update).observe(document.body, {childList:true, subtree:true})
  update()
})()
