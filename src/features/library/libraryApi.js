import { supabase } from '../../lib/supabase.js'

const QUEUE = 'dl_library_queue'
const SEEN = ['Already in the library.', 'Already waiting for review.']

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE)) || [] } catch { return [] }
}
function writeQueue(q) {
  try { localStorage.setItem(QUEUE, JSON.stringify(q.slice(-20))) } catch {}
}

// Only the product's identity is shared. Prices, costs and stock never leave this phone.
function toArgs(item) {
  return {
    p_name: item.name,
    p_brand: item.brand || '',
    p_category: item.category || '',
    p_barcode: item.barcode || '',
    p_base_unit: item.baseUnit || 'piece',
    p_units: (item.units || []).map(u => ({ name: u.name, size: u.size })),
    p_thumb: item.thumb,
    p_sig: item.sig || null,
    p_confirmed: true
  }
}

async function send(item) {
  const { error } = await supabase.rpc('library_submit', toArgs(item))
  if (!error) return 'sent'
  if (SEEN.includes(error.message)) return 'duplicate'
  if (/fetch|network|failed/i.test(error.message || '')) return 'offline'
  return 'rejected'
}

// Returns: sent, duplicate, queued, rejected or off
export async function shareToLibrary(item) {
  if (!supabase || !item.thumb) return 'off'
  if (!navigator.onLine) {
    writeQueue([...readQueue(), item])
    return 'queued'
  }
  const r = await send(item)
  if (r === 'offline') {
    writeQueue([...readQueue(), item])
    return 'queued'
  }
  return r
}

// Sends anything saved while the phone was offline.
export async function flushLibraryQueue() {
  if (!supabase || !navigator.onLine) return
  const q = readQueue()
  if (!q.length) return
  const left = []
  for (const item of q) {
    const r = await send(item)
    if (r === 'offline') left.push(item)
  }
  writeQueue(left)
}

// Suggestions while adding a product. A scanned barcode is checked first.
export async function searchLibrary({ q, barcode }) {
  if (!supabase || !navigator.onLine) return []
  const { data, error } = await supabase.rpc('library_search', { p_q: q || '', p_barcode: barcode || '' })
  return error || !Array.isArray(data) ? [] : data
}
