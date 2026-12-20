import { supabase } from './supabase.js'

function deviceId() {
  try {
    let d = localStorage.getItem('psi_device')
    if (!d) {
      d = crypto.randomUUID()
      localStorage.setItem('psi_device', d)
    }
    return d
  } catch {
    return 'unknown'
  }
}

// Tells PSI that someone signed in on this phone. A failure never disturbs the app.
export function recordSession(app, businessId) {
  if (!supabase) return
  supabase
    .rpc('psi_record_session', { p_app: app, p_device: deviceId(), p_business: businessId || null })
    .then(() => {}, () => {})
}
