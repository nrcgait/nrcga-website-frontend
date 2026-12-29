import type { AdminContext } from '../lib/admin-context'
import { escapeHtml } from '../lib/admin-context'
import {
  canAccessAssets,
  canAccessContentSection,
  canAccessEventsSection,
  canAccessInboxesSection,
  canEditOwnMember,
  canManageMembers,
  canManageNavigation,
  canManageUsers,
  ROLE_LABELS,
} from '../config/roles'
import { formatDeployTime } from '../lib/deploy-info'
import type { UserRole } from '../config/roles'

type NavItem = { href: string; label: string; badge?: number }

function navItems(ctx: AdminContext): NavItem[] {
  const { user, chairCommittees } = ctx
  const items: NavItem[] = [{ href: '/admin', label: 'Dashboard' }]

  if (canManageMembers(user.role) || (user.member_id && canEditOwnMember(user.role))) {
    items.push({
      href:
        user.member_id && !canManageMembers(user.role)
          ? `/admin/members/${user.member_id}/edit`
          : '/admin/members',
      label: canManageMembers(user.role) ? 'Members' : 'My organization',
    })
  }

  if (canManageMembers(user.role)) {
    items.push({ href: '/admin/board-seats', label: 'Board seats' })
    items.push({ href: '/admin/industry-groups', label: 'Industry groups' })
  }

  if (canAccessEventsSection(user.role, chairCommittees)) {
    items.push({ href: '/admin/events', label: 'Events' })
  }

  if (canAccessContentSection(user.role, chairCommittees)) {
    items.push({ href: '/admin/content', label: user.role === 'chair' ? 'Committee content' : 'Content' })
  }

  if (canAccessAssets(user.role)) {
    items.push({ href: '/admin/assets', label: 'Assets' })
  }

  if (canManageUsers(user.role)) {
    items.push({ href: '/admin/users', label: 'Users & roles' })
  }

  if (canManageNavigation(user.role)) {
    items.push({ href: '/admin/navigation', label: 'Navigation' })
  }

  if (canAccessInboxesSection(user.role, ctx.assignedInboxKeys)) {
    items.push({
      href: '/admin/inbox',
      label: 'Inboxes',
      badge: ctx.inboxNewCount > 0 ? ctx.inboxNewCount : undefined,
    })
  }

  items.push({ href: '/admin/profile', label: 'My profile' })

  return items
}

export function AdminShell({
  ctx,
  title,
  activePath,
  children,
  publicSiteOrigin,
}: {
  ctx: AdminContext
  title: string
  activePath: string
  children: unknown
  publicSiteOrigin: string
}) {
  const nav = navItems(ctx)
  const displayName = ctx.user.display_name || ctx.user.email

  return (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{title} — NRCGA Staff Portal</title>
        <link rel="stylesheet" href="/admin.css" />
      </head>
      <body class="admin-body">
        <div class="admin-layout">
          <aside class="admin-sidebar">
            <div class="admin-brand">
              <h1>NRCGA</h1>
              <p>Staff Portal</p>
            </div>
            <div class="admin-user-card">
              <p class="admin-user-name">{escapeHtml(displayName)}</p>
              <span class="admin-user-role">{ROLE_LABELS[ctx.user.role as UserRole]}</span>
            </div>
            <ul class="admin-nav">
              {nav.map((item) => (
                <li>
                  <a href={item.href} class={activePath === item.href ? 'active' : ''}>
                    <span>{item.label}</span>
                    {item.badge != null ? (
                      <span class="admin-nav-badge" aria-label={`${item.badge} new`}>
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
            <div class="admin-sidebar-footer">
              <a href={publicSiteOrigin}>View public site</a>
              <p class="admin-deploy-info">Server last updated: {formatDeployTime()}</p>
              <form method="post" action="/admin/logout" class="admin-logout-form">
                <button type="submit" class="admin-logout-btn">Sign out</button>
              </form>
            </div>
          </aside>
          <main class="admin-main">
            <header class="admin-page-header">
              <p class="admin-page-eyebrow">NRCGA Staff Portal</p>
              <h2>{title}</h2>
            </header>
            <div class="admin-page-body">{children}</div>
          </main>
        </div>
        <script src="/asset-picker.js"></script>
        <script src="/admin-breaking-news.js"></script>
        <script src="/admin-forms.js"></script>
      </body>
    </html>
  )
}

function AuthCard({
  title,
  subtitle,
  error,
  success,
  children,
}: {
  title: string
  subtitle: string
  error?: string
  success?: string
  children: unknown
}) {
  return (
    <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{title} — NRCGA Staff Portal</title>
        <link rel="stylesheet" href="/admin.css" />
      </head>
      <body class="login-wrap">
        <div class="login-card">
          <div class="login-brand-mark">N</div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
          {error ? <div class="error">{escapeHtml(error)}</div> : null}
          {success ? <div class="success">{escapeHtml(success)}</div> : null}
          {children}
        </div>
      </body>
    </html>
  )
}

export function LoginPage({ error, success }: { error?: string; success?: string }) {
  return (
    <AuthCard title="Staff Portal" subtitle="Sign in to manage website content." error={error} success={success}>
      <form method="post" action="/admin/login" class="admin-form">
        <label>Email</label>
        <input type="email" name="email" required autoComplete="email" />
        <label>Password</label>
        <input type="password" name="password" required autoComplete="current-password" />
        <div class="admin-actions">
          <button type="submit" class="btn btn-primary">
            Sign in
          </button>
        </div>
      </form>
      <p class="login-extra">
        <a href="/admin/forgot-password">Forgot password?</a>
      </p>
    </AuthCard>
  )
}

export function ForgotPasswordPage({ error, success }: { error?: string; success?: string }) {
  return (
    <AuthCard
      title="Forgot password"
      subtitle="Enter your staff portal email. If we have an account for it, we will send a reset link."
      error={error}
      success={success}
    >
      <form method="post" action="/admin/forgot-password" class="admin-form">
        <label>Email</label>
        <input type="email" name="email" required autoComplete="email" />
        <div class="admin-actions">
          <button type="submit" class="btn btn-primary">
            Send reset link
          </button>
        </div>
      </form>
      <p class="login-extra">
        <a href="/admin/login">Back to sign in</a>
      </p>
    </AuthCard>
  )
}

export function ResetPasswordPage({
  token,
  error,
  invalid,
}: {
  token?: string
  error?: string
  invalid?: boolean
}) {
  return (
    <AuthCard
      title="Reset password"
      subtitle={invalid ? 'This reset link is invalid or has expired.' : 'Choose a new password for your staff portal account.'}
      error={error}
    >
      {invalid ? (
        <p class="login-extra">
          <a href="/admin/forgot-password">Request a new reset link</a>
        </p>
      ) : (
        <form method="post" action="/admin/reset-password" class="admin-form">
          <input type="hidden" name="token" value={token ?? ''} />
          <label>New password</label>
          <input type="password" name="password" required minlength={8} autoComplete="new-password" />
          <label>Confirm new password</label>
          <input type="password" name="confirm_password" required minlength={8} autoComplete="new-password" />
          <div class="admin-actions">
            <button type="submit" class="btn btn-primary">
              Save new password
            </button>
          </div>
        </form>
      )}
      <p class="login-extra">
        <a href="/admin/login">Back to sign in</a>
      </p>
    </AuthCard>
  )
}
