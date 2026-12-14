'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient, SupabaseClient } from '@supabase/supabase-js'

// ---------------------------------------------------------------------------
// In-memory storage — keeps session out of localStorage/sessionStorage while
// still allowing the SDK to read back values it wrote (unlike a no-op adapter).
// ---------------------------------------------------------------------------
const memStore = new Map<string, string>()
const inMemoryStorage = {
  getItem:    (key: string) => memStore.get(key) ?? null,
  setItem:    (key: string, value: string) => { memStore.set(key, value) },
  removeItem: (key: string) => { memStore.delete(key) },
}

function makeRecoveryClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        storageKey:         'fieldsite_pw_recovery',
        storage:            inMemoryStorage,
        persistSession:     false,
        autoRefreshToken:   false,
        detectSessionInUrl: false,
      },
    }
  )
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type Phase =
  | 'loading'
  | 'ready'
  | 'verifying'
  | 'entry'
  | 'submitting'
  | 'success'
  | 'success_revoke_failed'
  | 'invalid'
  | 'no_token'


function Spinner() {
  return (
    <svg
      width="20" height="20" viewBox="0 0 20 20" fill="none"
      style={{ animation: 'spin 0.8s linear infinite' }}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" strokeDasharray="40" strokeDashoffset="10" strokeLinecap="round" opacity="0.3" />
      <path d="M10 2a8 8 0 018 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function ResetPasswordForm() {
  // Parse the fragment exactly once during initialization. useState lazy
  // initializer runs once per real mount; React Strict Mode preserves state
  // across its simulated remount, so the hash is captured before replaceState
  // clears it and remains available on the second effect invocation.
  const [tokenHash] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const params = new URLSearchParams(window.location.hash.substring(1))
    const th   = params.get('token_hash')
    const type = params.get('type')
    return (th && type === 'recovery') ? th : ''
  })

  const [phase, setPhase]         = useState<Phase>('loading')
  const [password, setPassword]   = useState('')
  const [confirm, setConfirm]     = useState('')
  const [errorMsg, setErrorMsg]   = useState<string | null>(null)
  const [showPw, setShowPw]       = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const isVerifying  = useRef(false)
  const isSubmitting = useRef(false)
  const clientRef    = useRef<SupabaseClient | null>(null)

  // -------------------------------------------------------------------------
  // Mount: clear URL fragment, initialise recovery client, set initial phase
  // -------------------------------------------------------------------------
  useEffect(() => {
    // Strip credentials from URL — idempotent, safe to call on each Strict
    // Mode remount.
    window.history.replaceState({}, '', '/reset-password')

    clientRef.current = tokenHash ? makeRecoveryClient() : null
    setPhase(tokenHash ? 'ready' : 'no_token')

    // Cleanup: revoke session before discarding in-memory credentials so
    // signOut can use the stored access token for the network call.
    return () => {
      clientRef.current?.auth.signOut({ scope: 'local' }).catch(() => {})
      memStore.clear()
    }
  }, [tokenHash])

  // -------------------------------------------------------------------------
  // Step 1: verify the token_hash → establish in-memory session
  // -------------------------------------------------------------------------
  async function handleVerify() {
    if (isVerifying.current) return
    isVerifying.current = true
    setPhase('verifying')
    setErrorMsg(null)

    const client = clientRef.current!
    const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })

    if (error) {
      isVerifying.current = false
      setErrorMsg(error.message)
      setPhase('invalid')
    } else {
      isVerifying.current = false
      setPhase('entry')
    }
  }

  // -------------------------------------------------------------------------
  // Step 2: update the password, then globally revoke all sessions
  // -------------------------------------------------------------------------
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSubmitting.current) return

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setErrorMsg('Passwords do not match.')
      return
    }

    isSubmitting.current = true
    setPhase('submitting')
    setErrorMsg(null)

    const client = clientRef.current!
    const { error } = await client.auth.updateUser({ password })

    if (error) {
      isSubmitting.current = false
      setErrorMsg(error.message)
      setPhase('entry')
      return
    }

    // Revoke all sessions globally. Capture both returned SDK errors and thrown
    // exceptions so the success message accurately reflects revocation status.
    // Local credentials are discarded regardless of revocation outcome.
    // Clear password fields from state before async revocation so plaintext
    // is not retained any longer than necessary.
    setPassword('')
    setConfirm('')

    let revocationOk = false
    try {
      const { error: revokeError } = await client.auth.signOut({ scope: 'global' })
      revocationOk = !revokeError
    } catch {
      revocationOk = false
    } finally {
      memStore.clear()
      clientRef.current = null
    }

    isSubmitting.current = false
    setPhase(revocationOk ? 'success' : 'success_revoke_failed')
  }

  // -------------------------------------------------------------------------
  // Shared layout wrapper
  // -------------------------------------------------------------------------
  const card: React.CSSProperties = {
    minHeight:       '100svh',
    display:         'flex',
    flexDirection:   'column',
    alignItems:      'center',
    justifyContent:  'center',
    background:      'var(--bg-primary)',
    padding:         '2rem 1rem',
  }
  const panel: React.CSSProperties = {
    width:        '100%',
    maxWidth:     420,
    background:   'var(--bg-surface)',
    border:       '1px solid var(--border)',
    borderRadius: 16,
    padding:      '2.5rem 2rem',
    display:      'flex',
    flexDirection: 'column',
    gap:          '1.5rem',
  }
  const heading: React.CSSProperties = {
    fontSize:     22,
    fontWeight:   700,
    color:        'var(--text-primary)',
    margin:       0,
    letterSpacing: '-0.01em',
  }
  const sub: React.CSSProperties = {
    fontSize:   14,
    color:      'var(--text-secondary)',
    margin:     0,
    lineHeight: 1.6,
  }
  const btn: React.CSSProperties = {
    width:        '100%',
    padding:      '12px 0',
    borderRadius: 8,
    border:       'none',
    background:   '#52a87c',
    color:        '#fff',
    fontSize:     14,
    fontWeight:   600,
    cursor:       'pointer',
    display:      'flex',
    alignItems:   'center',
    justifyContent: 'center',
    gap:          8,
    letterSpacing: '0.03em',
  }
  const btnDisabled: React.CSSProperties = { ...btn, opacity: 0.5, cursor: 'not-allowed' }
  const inputStyle: React.CSSProperties = {
    width:        '100%',
    padding:      '10px 12px',
    borderRadius: 8,
    border:       '1px solid var(--border)',
    background:   'var(--bg-panel)',
    color:        'var(--text-primary)',
    fontSize:     14,
    outline:      'none',
    boxSizing:    'border-box',
  }
  const label: React.CSSProperties = {
    fontSize:   12,
    fontWeight: 600,
    color:      'var(--text-secondary)',
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
  }
  const errorStyle: React.CSSProperties = {
    fontSize:     13,
    color:        '#e07070',
    background:   'rgba(224,112,112,0.08)',
    border:       '1px solid rgba(224,112,112,0.2)',
    borderRadius: 8,
    padding:      '10px 12px',
    margin:       0,
  }

  function Brand() {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 0, color: '#fdfcf8' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/windsock2.png" alt="" width={68} height={68} style={{ objectFit: 'contain' }} />
        <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#fdfcf8' }}>
          Fieldsite
        </span>
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // Render phases
  // -------------------------------------------------------------------------

  if (phase === 'loading') {
    return (
      <div style={card}>
        <div style={{ color: 'var(--text-secondary)' }}><Spinner /></div>
      </div>
    )
  }

  if (phase === 'no_token') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Link not valid</h1>
            <p style={sub}>
              This reset link is missing required parameters. Please request a new password reset from the app.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'ready') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Reset your password</h1>
            <p style={sub}>
              Click below to verify your reset link, then choose a new password.
            </p>
          </div>
          <button style={btn} onClick={handleVerify}>
            Verify link
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'verifying') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Verifying…</h1>
            <p style={sub}>Checking your reset link.</p>
          </div>
          <button style={btnDisabled} disabled>
            <Spinner /> Verifying
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'invalid') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Link expired or invalid</h1>
            <p style={sub}>
              This reset link has expired or already been used. Please request a new one from the app.
            </p>
          </div>
          {errorMsg && <p style={errorStyle}>{errorMsg}</p>}
        </div>
      </div>
    )
  }

  if (phase === 'entry' || phase === 'submitting') {
    const busy = phase === 'submitting'
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Choose a new password</h1>
            <p style={sub}>Must be at least 8 characters.</p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={label}>New password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setErrorMsg(null) }}
                  autoComplete="new-password"
                  style={{ ...inputStyle, paddingRight: 44 }}
                  disabled={busy}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 2 }}
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? (
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M17 10s-3 5-7 5-7-5-7-5 3-5 7-5 7 5 7 5z" /><circle cx="10" cy="10" r="2" />
                      <line x1="3" y1="3" x2="17" y2="17" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M17 10s-3 5-7 5-7-5-7-5 3-5 7-5 7 5 7 5z" /><circle cx="10" cy="10" r="2" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={label}>Confirm password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showConfirm ? 'text' : 'password'}
                  value={confirm}
                  onChange={e => { setConfirm(e.target.value); setErrorMsg(null) }}
                  autoComplete="new-password"
                  style={{ ...inputStyle, paddingRight: 44 }}
                  disabled={busy}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(v => !v)}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 2 }}
                  tabIndex={-1}
                  aria-label={showConfirm ? 'Hide password' : 'Show password'}
                >
                  {showConfirm ? (
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M17 10s-3 5-7 5-7-5-7-5 3-5 7-5 7 5 7 5z" /><circle cx="10" cy="10" r="2" />
                      <line x1="3" y1="3" x2="17" y2="17" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M17 10s-3 5-7 5-7-5-7-5 3-5 7-5 7 5 7 5z" /><circle cx="10" cy="10" r="2" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {errorMsg && <p style={errorStyle}>{errorMsg}</p>}

            <button type="submit" style={busy ? btnDisabled : btn} disabled={busy}>
              {busy ? <><Spinner /> Updating…</> : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (phase === 'success') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Password updated</h1>
            <p style={sub}>
              Your password has been changed and all active sessions have been signed out. Open the Fieldsite app and sign in with your new password.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (phase === 'success_revoke_failed') {
    return (
      <div style={card}>
        <div style={panel}>
          <Brand />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1 style={heading}>Password updated</h1>
            <p style={sub}>
              Your password has been changed. Open the Fieldsite app and sign in with your new password.
            </p>
            <p style={sub}>
              Other active sessions may remain signed in. Sign out of other devices from within the app to revoke access.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return null
}
