// Keeps big lists (products) in IndexedDB, with a copy in memory so reads stay instant.
const DB = 'dl_big'
const TABLE = 'kv'
const cache = {}
let db = null

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(TABLE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function readKey(key) {
  return new Promise(resolve => {
    const r = db.transaction(TABLE).objectStore(TABLE).get(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => resolve(undefined)
  })
}

// Call once before the app starts. Moves any old localStorage copy across, then removes it.
export async function initBigStore(keys) {
  try { db = await open() } catch { db = null }
  for (const key of keys) {
    let value
    if (db) value = await readKey(key)
    if (value === undefined) {
      try { value = localStorage.getItem(key) } catch { value = null }
      if (value !== null && value !== undefined && db) {
        const ok = await writeKey(key, value)
        if (ok) { try { localStorage.removeItem(key) } catch {} }
      }
    }
    cache[key] = value === undefined ? null : value
  }
}

function writeKey(key, value) {
  return new Promise(resolve => {
    if (!db) return resolve(false)
    try {
      const tx = db.transaction(TABLE, 'readwrite')
      tx.objectStore(TABLE).put(value, key)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch { resolve(false) }
  })
}

function warn() {
  window.dispatchEvent(new CustomEvent('dl-storage-error'))
}

export function getBig(key) {
  return cache[key] === undefined ? null : cache[key]
}

export function setBig(key, value) {
  cache[key] = value
  if (!db) {
    try { localStorage.setItem(key, value) } catch { warn() }
    return
  }
  writeKey(key, value).then(ok => { if (!ok) warn() })
}

export function removeBig(key) {
  cache[key] = null
  if (db) {
    try { db.transaction(TABLE, 'readwrite').objectStore(TABLE).delete(key) } catch {}
  }
  try { localStorage.removeItem(key) } catch {}
}

// Same shape as localStorage, so the sync engine can use it unchanged.
export const bigAwareStorage = (bigKeys) => ({
  getItem: k => (bigKeys.includes(k) ? getBig(k) : localStorage.getItem(k)),
  setItem: (k, v) => (bigKeys.includes(k) ? setBig(k, v) : localStorage.setItem(k, v)),
  removeItem: k => (bigKeys.includes(k) ? removeBig(k) : localStorage.removeItem(k))
})
