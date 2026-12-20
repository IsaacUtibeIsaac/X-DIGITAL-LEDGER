// Remembers who last signed in on this phone and the role the database confirmed for them,
// so the app can still open when there is no network. Kept apart from the dl_ data, so backups
// don't carry it.
const ID_KEY = 'dlx_identity'
const MEMBER_KEY = 'dlx_member'

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

export function saveIdentity(session) {
  if (session && session.user) write(ID_KEY, { id: session.user.id, email: session.user.email || '' })
}

export function loadIdentity() {
  return read(ID_KEY)
}

export function saveMember(userId, member) {
  write(MEMBER_KEY, { userId, member })
}

export function loadMember(userId) {
  const c = read(MEMBER_KEY)
  return c && c.userId === userId ? c.member : null
}

// Called on sign-out, so the next person on this phone starts clean
export function clearIdentity() {
  try {
    localStorage.removeItem(ID_KEY)
    localStorage.removeItem(MEMBER_KEY)
  } catch {}
}
