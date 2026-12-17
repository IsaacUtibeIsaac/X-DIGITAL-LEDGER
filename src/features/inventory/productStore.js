import { newId } from '../../lib/newId.js'
import { getBig, setBig } from '../../lib/bigStore.js'
const KEY = 'dl_products'
const ADJ_KEY = 'dl_adjustments'
const MAX_PHOTOS = 3

// Who made the change (the owner acting as manager shows as "Name (Owner as Manager)")
function who() {
  try { return localStorage.getItem('dl_cashier_name') || '' } catch { return '' }
}

// Today as YYYY-MM-DD on this phone's clock
function localDate(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

// Every stock change, move and item edit is recorded here. The owner reads it under Security.
function logChange(entry) {
  try {
    localStorage.setItem(ADJ_KEY, JSON.stringify([
      { id: newId(), by: who(), date: new Date().toISOString(), ...entry },
      ...loadAdjustments()
    ]))
  } catch {}
}

function normalise(p) {
  if (p.units) return { unitCost: 0, category: '', reorderLevel: 0, ...p }
  return {
    ...p,
    brand: p.brand || '',
    baseUnit: 'piece',
    unitCost: 0,
    category: '',
    reorderLevel: 0,
    units: [{ name: 'piece', size: 1, price: p.price || 0 }]
  }
}

export function loadProducts() {
  try {
    return (JSON.parse(getBig(KEY)) || []).map(normalise)
  } catch {
    return []
  }
}

function save(list) {
  setBig(KEY, JSON.stringify(list))
}

export function addProduct(f) {
  const units = [{
    name: f.baseUnit.trim() || 'piece',
    size: 1,
    price: Number(f.basePrice) || 0
  }]
  if (f.bigName.trim() && Number(f.bigSize) > 1) {
    units.push({
      name: f.bigName.trim(),
      size: Number(f.bigSize),
      price: Number(f.bigPrice) || 0
    })
  }
  const stockUnit = units.find(u => u.name === f.stockUnit) || units[0]
  const item = {
    id: newId(),
    name: f.name.trim(),
    brand: f.brand.trim(),
    category: (f.category || '').trim(),
    barcode: f.barcode.trim(),
    baseUnit: units[0].name,
    units,
    quantity: (Number(f.quantity) || 0) * stockUnit.size,
    reorderLevel: (Number(f.reorder) || 0) * stockUnit.size,
    unitCost: (Number(f.cost) || 0) / stockUnit.size,
    expiry: f.expiry || '',
    imgSigs: Array.isArray(f.imgSigs) ? f.imgSigs.slice(-MAX_PHOTOS) : [],
    createdAt: new Date().toISOString()
  }
  const next = [item, ...loadProducts()]
  save(next)
  return next
}

export function inventoryValue(list) {
  return list.reduce((sum, p) => sum + p.quantity * p.unitCost, 0)
}

export function lowStock(list) {
  return list.filter(p => p.reorderLevel > 0 && p.quantity <= p.reorderLevel)
}

export function describeQty(p, qty) {
  const big = [...p.units].sort((a, b) => b.size - a.size)[0]
  if (big.size <= 1) return `${qty} ${p.baseUnit}`
  const whole = Math.floor(qty / big.size)
  const rest = qty % big.size
  return `${whole} ${big.name} + ${rest} ${p.baseUnit}`
}

export function describeStock(p) {
  return describeQty(p, p.quantity)
}

// Stock is split between the shelf and the store room. Sales and adjustments change the
// total, and the shelf takes the change first. Only moves change the store room amount.
export function stockSplit(p) {
  const store = Math.min(Math.max(Number(p.storeQty) || 0, 0), p.quantity)
  return { shelf: p.quantity - store, store }
}

// ---------- Discounts ----------
// A discount is a percentage off every unit of an item, with an optional last day.
// It is saved on the item, so it syncs to the cashier's price list like any other change.

// The discount that applies today, or null
export function activeDiscount(p) {
  const d = p && p.discount
  if (!d || !(Number(d.pct) > 0)) return null
  if (d.until && localDate() > d.until) return null
  return d
}

// The price the cashier charges for one unit of an item
export function effectivePrice(p, unit) {
  const d = activeDiscount(p)
  if (!d) return unit.price
  return Math.max(0, Math.round(unit.price * (1 - d.pct / 100)))
}

// d: { pct, until, reason }
export function setDiscount(id, d) {
  const list = loadProducts()
  const p = list.find(x => x.id === id)
  if (!p) return list
  const pct = Math.min(90, Math.max(1, Math.round(Number(d.pct) || 0)))
  const discount = {
    pct,
    until: d.until || '',
    reason: (d.reason || '').trim(),
    by: who(),
    at: new Date().toISOString()
  }
  const next = list.map(x => (x.id === id ? { ...x, discount } : x))
  save(next)
  logChange({
    itemId: id, itemName: p.name, change: 0, unit: p.baseUnit,
    reason: 'Discount set',
    note: `${pct}% off${discount.until ? ' until ' + discount.until : ''}${discount.reason ? ' · ' + discount.reason : ''}`
  })
  return next
}

export function endDiscount(id) {
  const list = loadProducts()
  const p = list.find(x => x.id === id)
  if (!p || !p.discount) return list
  const { discount, ...rest } = p
  const next = list.map(x => (x.id === id ? rest : x))
  save(next)
  logChange({
    itemId: id, itemName: p.name, change: 0, unit: p.baseUnit,
    reason: 'Discount ended', note: `${discount.pct}% off ended`
  })
  return next
}

export function searchProducts(list, text) {
  const t = text.trim().toLowerCase()
  if (!t) return list
  return list.filter(p =>
    p.name.toLowerCase().includes(t) ||
    p.brand.toLowerCase().includes(t) ||
    (p.category || '').toLowerCase().includes(t) ||
    p.barcode.includes(t)
  )
}

export function changeQuantities(changes) {
  const list = loadProducts().map(p => {
    const c = changes.find(x => x.id === p.id)
    if (!c) return p
    return { ...p, quantity: Math.max(0, p.quantity + c.baseQty) }
  })
  save(list)
  return list
}

export function loadAdjustments() {
  try {
    return JSON.parse(localStorage.getItem(ADJ_KEY)) || []
  } catch {
    return []
  }
}

export function updateProduct(id, c) {
  const before = loadProducts().find(p => p.id === id)
  const next = loadProducts().map(p => {
    if (p.id !== id) return p
    return {
      ...p,
      name: c.name.trim() || p.name,
      brand: c.brand.trim(),
      category: (c.category || '').trim(),
      barcode: c.barcode.trim(),
      expiry: c.expiry || '',
      reorderLevel: Number(c.reorderLevel) || 0,
      unitCost: Number(c.unitCost) || 0,
      units: p.units.map((u, i) => ({ ...u, price: Number(c.prices[i]) || 0 }))
    }
  })
  save(next)
  if (before) {
    const notes = []
    const after = next.find(p => p.id === id)
    if (after.name !== before.name) notes.push(`name ${before.name} to ${after.name}`)
    if (after.brand !== before.brand) notes.push('brand changed')
    if (after.barcode !== before.barcode) notes.push('barcode changed')
    before.units.forEach((u, i) => {
      if (after.units[i].price !== u.price) {
        notes.push(`${u.name} price ₦${u.price} to ₦${after.units[i].price}`)
      }
    })
    if (Math.round(after.unitCost * 100) !== Math.round(before.unitCost * 100)) {
      notes.push(`cost ₦${Math.round(before.unitCost * 100) / 100} to ₦${Math.round(after.unitCost * 100) / 100}`)
    }
    if (after.reorderLevel !== before.reorderLevel) notes.push('reorder level changed')
    if (after.expiry !== before.expiry) notes.push('expiry changed')
    if (notes.length) {
      logChange({
        itemId: id, itemName: before.name, change: 0, unit: before.baseUnit,
        reason: 'Item edited', note: notes.join('; ')
      })
    }
  }
  return next
}

export function adjustQuantity(id, a) {
  const list = loadProducts()
  const p = list.find(x => x.id === id)
  if (!p) return list
  const unit = p.units.find(u => u.name === a.unitName) || p.units[0]
  const requested = (Number(a.change) || 0) * unit.size
  if (!requested) return list
  const newQty = Math.max(0, p.quantity + requested)
  const actual = newQty - p.quantity
  let unitCost = p.unitCost
  if (a.reason === 'Purchase' && actual > 0 && Number(a.cost) > 0) {
    const addCost = Number(a.cost) / unit.size
    unitCost = (p.quantity * p.unitCost + actual * addCost) / newQty
  }
  const next = list.map(x => (x.id === id ? { ...x, quantity: newQty, unitCost } : x))
  save(next)
  logChange({
    itemId: id, itemName: p.name,
    change: actual, unit: p.baseUnit, reason: a.reason,
    note: a.note || ''
  })
  return next
}

// Move stock between the shelf and the store room. The total does not change.
// m: { direction: 'toStore' | 'toShelf', unitName, qty, note }
export function moveStock(id, m) {
  const list = loadProducts()
  const p = list.find(x => x.id === id)
  if (!p) return list
  const unit = p.units.find(u => u.name === m.unitName) || p.units[0]
  const q = (Number(m.qty) || 0) * unit.size
  if (q <= 0) return list
  const { shelf, store } = stockSplit(p)
  const toStore = m.direction !== 'toShelf'
  if (toStore && q > shelf) return list
  if (!toStore && q > store) return list
  const next = list.map(x => (x.id === id ? { ...x, storeQty: toStore ? store + q : store - q } : x))
  save(next)
  logChange({
    itemId: id, itemName: p.name, change: 0, moved: q, unit: p.baseUnit,
    reason: toStore ? 'Moved to store room' : 'Moved to shelf',
    note: m.note || ''
  })
  return next
}

// ImageMatch: up to 3 front-of-pack photos per item, saved as number lists (not pictures)
export function addImageSignature(id, sig) {
  const next = loadProducts().map(x =>
    x.id === id ? { ...x, imgSigs: [...(x.imgSigs || []), sig].slice(-MAX_PHOTOS) } : x
  )
  save(next)
  return next
}

export function clearImageSignatures(id) {
  const next = loadProducts().map(x => (x.id === id ? { ...x, imgSigs: [] } : x))
  save(next)
  return next
}

// Adds many products at once from the import screen. Saves a single time.
export function importProducts(forms) {
  const made = forms.map(f => {
    const units = [{ name: f.baseUnit.trim() || 'piece', size: 1, price: Number(f.basePrice) || 0 }]
    if (String(f.bigName).trim() && Number(f.bigSize) > 1) {
      units.push({ name: String(f.bigName).trim(), size: Number(f.bigSize), price: Number(f.bigPrice) || 0 })
    }
    const stockUnit = units.find(u => u.name === f.stockUnit) || units[0]
    return {
      id: newId(),
      name: f.name.trim(),
      brand: (f.brand || '').trim(),
      category: (f.category || '').trim(),
      barcode: (f.barcode || '').trim(),
      baseUnit: units[0].name,
      units,
      quantity: (Number(f.quantity) || 0) * stockUnit.size,
      reorderLevel: (Number(f.reorder) || 0) * stockUnit.size,
      unitCost: (Number(f.cost) || 0) / stockUnit.size,
      expiry: f.expiry || '',
      imgSigs: [],
      createdAt: new Date().toISOString()
    }
  })
  const next = [...made, ...loadProducts()]
  save(next)
  logChange({
    itemId: '', itemName: 'Spreadsheet import', change: 0, unit: '',
    reason: 'Bulk import', note: made.length + ' products added'
  })
  return next
}
