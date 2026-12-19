import { useState } from 'react'
import { supabase } from '../lib/supabase.js'

// Sign in, or create the account you were invited with. Having an account is not enough:
// access only opens after Winfieldtec has invited that email and the invite code is entered.
export default function Login() {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  async function submit() {
    setError('')
    setNote('')
    if (!email.trim() || !password) { setError('Enter your email and password.'); return }
    if (mode === 'signup' && password.length < 8) { setError('Use a password of at least 8 characters.'); return }
    setBusy(true)
    if (mode === 'signin') {
      const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (e) setError(e.message)
    } else {
      // The confirmation email must lead back to this app, not to Digital Ledger.
      const { data, error: e } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: window.location.origin }
      })
      if (e) setError(e.message)
      else if (!data.session) setNote('Account created. Check your email to confirm it, then sign in and enter your invite code.')
    }
    setBusy(false)
  }

  return (
    <div className="screen auth-card">
      <h2>XDL-Management</h2>
      <p>Winfieldtec staff only.</p>
      <div className="auth-tabs">
        <button type="button" className={mode === 'signin' ? 'tab on' : 'tab'} onClick={() => setMode('signin')}>Sign in</button>
        <button type="button" className={mode === 'signup' ? 'tab on' : 'tab'} onClick={() => setMode('signup')}>I have an invite</button>
      </div>
      {mode === 'signup' && <p className="rai-lock">Use the same email address your invite was sent to.</p>}
      <input type="email" autoComplete="email" placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} />
      <input
        type="password"
        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        placeholder="Password"
        value={password}
        onChange={e => setPassword(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') submit() }}
      />
      {error && <p className="auth-error">{error}</p>}
      {note && <p className="auth-note">{note}</p>}
      <button type="button" className="big" onClick={submit} disabled={busy}>
        {busy ? 'Please wait...' : mode === 'signin' ? 'Sign in' : 'Create account'}
      </button>
    </div>
  )
}
