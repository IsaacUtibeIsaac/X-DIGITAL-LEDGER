import { loadProducts, addProduct, adjustQuantity, loadAdjustments, updateProduct } from '../inventory/productStore.js'
import { newId } from '../../lib/newId.js'

const norm = s => String(s || '').trim().toLowerCase()
const clean = v => String(v || '').replace(/[₦,\s]/g, '')

export const blankLine = () => ({ key: newId(), name: '', productId: '', unit: '', qty: '', cost: '', single: '', per: '' })

export function findProduct(list, line) {
  if (line.productId) return list.find(p => p.id === line.productId) || null
  if (!line.name.trim()) return null
  return list.find(p => norm(p.name) === norm(line.name)) || null
}

export function lineProblem(line) {
  if (!line.name.trim()) return 'the item name is missing.'
  if (!(Number(line.qty) > 0)) return 'enter a quantity above zero.'
  if (!(Number(line.cost) > 0)) return 'enter the cost per unit.'
  return ''
}

function splitRow(r) {
  if (r.includes('\t')) return r.split('\t')
  const cells = []
  let cur = ''
  let quoted = false
  for (const ch of r) {
    if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) { cells.push(cur); cur = '' }
    else cur += ch
  }
  cells.push(cur)
  return cells
}

// Columns: name, quantity, cost each, unit (optional). A header row is skipped automatically.
export function parseInvoiceText(text, list) {
  const rows = String(text || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean)
  const lines = []
  let skipped = 0
  for (const row of rows) {
    const [name, qty, cost, unit] = splitRow(row)
    if (!name || !name.trim() || !(Number(clean(qty)) > 0) || !(Number(clean(cost)) > 0)) { skipped += 1; continue }
    const line = { ...blankLine(), name: name.trim(), qty: clean(qty), cost: clean(cost), unit: (unit || '').trim() }
    const p = list.find(x => norm(x.name) === norm(name))
    if (p) {
      line.productId = p.id
      if (!p.units.some(u => u.name === line.unit)) line.unit = p.units[p.units.length - 1].name
    }
    lines.push(line)
  }
  return { lines, skipped }
}

export const invoiceTag = (supplier, number) =>
  `Invoice ${String(number || '').trim() || 'no number'} · ${String(supplier || '').trim() || 'Unknown supplier'}`

// The stock log already records every purchase (and syncs), so invoice history is read from it.
export function invoiceHistory() {
  const groups = new Map()
  loadAdjustments()
    .filter(a => a.reason === 'Purchase' && String(a.note || '').startsWith('Invoice '))
    .forEach(a => {
      const key = String(a.note).split(' · ₦')[0]
      const g = groups.get(key) || { key, date: a.date, by: a.by, items: 0 }
      g.items += 1
      if (String(a.date) > String(g.date)) g.date = a.date
      groups.set(key, g)
    })
  return Array.from(groups.values()).sort((x, y) => String(y.date).localeCompare(String(x.date)))
}

// Adds every line to inventory. Returns [{ id, isNew, prevCost }] for the price review.
export function applyInvoice({ supplier, number, lines }) {
  const tag = invoiceTag(supplier, number)
  const touched = new Map()

  for (const l of lines) {
    let p = findProduct(loadProducts(), l)
    const prevCost = p ? p.unitCost : 0
    let isNew = false
    let unitName

    if (!p) {
      const bought = l.unit.trim() || 'piece'
      const per = Number(l.per) || 0
      const single = l.single.trim()
      const twoUnits = single && per > 1 && norm(single) !== norm(bought)
      const next = addProduct({
        name: l.name, brand: '', category: '', barcode: '',
        baseUnit: twoUnits ? single : bought, basePrice: 0,
        bigName: twoUnits ? bought : '', bigSize: twoUnits ? per : 0, bigPrice: 0,
        stockUnit: bought, quantity: 0, reorder: 0, cost: 0, expiry: '', imgSigs: []
      })
      p = next[0]
      isNew = true
      unitName = bought
    } else {
      unitName = p.units.some(u => u.name === l.unit) ? l.unit : p.units[p.units.length - 1].name
    }

    adjustQuantity(p.id, {
      unitName,
      change: Number(l.qty),
      reason: 'Purchase',
      cost: Number(l.cost),
      note: `${tag} · ₦${Number(l.cost).toLocaleString()} each (${unitName})`
    })

    const seen = touched.get(p.id)
    touched.set(p.id, seen ? { ...seen, isNew: seen.isNew || isNew } : { id: p.id, isNew, prevCost })
  }
  return Array.from(touched.values())
}

// Saves selling prices through the normal item edit, so the change is logged for the owner.
export function savePrices(id, prices) {
  const p = loadProducts().find(x => x.id === id)
  if (!p) return
  updateProduct(id, {
    name: p.name, brand: p.brand || '', category: p.category || '', barcode: p.barcode || '',
    expiry: p.expiry || '', reorderLevel: p.reorderLevel, unitCost: p.unitCost, prices
  })
}
