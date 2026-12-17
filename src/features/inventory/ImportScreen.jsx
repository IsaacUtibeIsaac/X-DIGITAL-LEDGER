import { useState } from 'react'
import { loadProducts, importProducts } from './productStore.js'

const HEADERS = [
  'name', 'brand', 'category', 'barcode', 'base_unit', 'base_price',
  'larger_unit', 'units_in_larger', 'larger_price',
  'quantity', 'quantity_unit', 'cost_price', 'reorder_level', 'expiry'
]

const SAMPLE = [
  'Rice,Mama Gold,Grains,,cup,350,bag,140,50000,3,bag,42000,1,',
  'Biscuit,Cabin,Snacks,6154000123456,piece,100,,,,48,piece,70,12,2027-06-30'
]

// Splits one CSV line, keeping commas that sit inside quotes.
function splitLine(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q
    } else if (c === ',' && !q) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map(s => s.trim())
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return { error: 'The file has no product rows.' }
  const head = splitLine(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, '_'))
  if (!head.includes('name')) return { error: 'The first row must have a "name" column. Use the template.' }
  const rows = lines.slice(1).map(l => {
    const cells = splitLine(l)
    const o = {}
    head.forEach((h, i) => { o[h] = cells[i] === undefined ? '' : cells[i] })
    return o
  })
  return { rows }
}

function num(v) {
  const n = Number(String(v).replace(/[₦,\s]/g, ''))
  return Number.isFinite(n) ? n : NaN
}

// Turns a row into a product form, or an error message.
function check(row, seenBarcodes, existingBarcodes) {
  if (!row.name) return { error: 'Missing name' }
  const baseUnit = row.base_unit || 'piece'
  const basePrice = num(row.base_price || 0)
  const quantity = num(row.quantity || 0)
  const cost = num(row.cost_price || 0)
  const reorder = num(row.reorder_level || 0)
  if ([basePrice, quantity, cost, reorder].some(Number.isNaN)) return { error: 'A price or quantity is not a number' }
  if ([basePrice, quantity, cost, reorder].some(n => n < 0)) return { error: 'A price or quantity is negative' }
  const bigSize = num(row.units_in_larger || 0)
  const hasBig = row.larger_unit && bigSize > 1
  if (row.larger_unit && !hasBig) return { error: 'Larger unit needs "units_in_larger" above 1' }
  const stockUnit = row.quantity_unit || baseUnit
  if (stockUnit !== baseUnit && !(hasBig && stockUnit === row.larger_unit)) {
    return { error: 'quantity_unit must be the base unit or the larger unit' }
  }
  if (row.expiry && !/^\d{4}-\d{2}-\d{2}$/.test(row.expiry)) return { error: 'Expiry must look like 2027-06-30' }
  const code = row.barcode || ''
  if (code && (seenBarcodes.has(code) || existingBarcodes.has(code))) return { error: 'Barcode already used' }
  if (code) seenBarcodes.add(code)
  return {
    form: {
      name: row.name, brand: row.brand || '', category: row.category || '', barcode: code,
      baseUnit, basePrice,
      bigName: hasBig ? row.larger_unit : '', bigSize: hasBig ? bigSize : '',
      bigPrice: hasBig ? num(row.larger_price || 0) || 0 : '',
      stockUnit, quantity, cost, reorder, expiry: row.expiry || '', imgSigs: []
    }
  }
}

function downloadTemplate() {
  const csv = [HEADERS.join(','), ...SAMPLE].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'digital-ledger-stock-template.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export default function ImportScreen({ onDone }) {
  const [good, setGood] = useState([])
  const [bad, setBad] = useState([])
  const [msg, setMsg] = useState('')
  const [saved, setSaved] = useState(false)

  async function pick(e) {
    const file = e.target.files && e.target.files[0]
    setGood([]); setBad([]); setMsg(''); setSaved(false)
    if (!file) return
    const parsed = parseCsv(await file.text())
    if (parsed.error) { setMsg(parsed.error); return }
    const existing = new Set(loadProducts().map(p => p.barcode).filter(Boolean))
    const seen = new Set()
    const ok = []
    const errs = []
    parsed.rows.forEach((r, i) => {
      const res = check(r, seen, existing)
      if (res.error) errs.push({ line: i + 2, name: r.name, why: res.error })
      else ok.push(res.form)
    })
    setGood(ok); setBad(errs)
  }

  function confirm() {
    importProducts(good)
    setSaved(true)
    setMsg(good.length + ' products added.')
    setGood([])
  }

  return (
    <div>
      <button type="button" className="small" onClick={onDone}>← Back to inventory</button>
      <h2>Import stock from a spreadsheet</h2>
      <p>Save your Excel sheet as CSV, or start from our template. Your own stock list is the fastest way to start.</p>
      <button type="button" onClick={downloadTemplate}>Download the template</button>
      <p>Choose your CSV file:</p>
      <input type="file" accept=".csv,text/csv" onChange={pick} />
      {msg && <p className="rai-lock">{msg}</p>}
      {(good.length > 0 || bad.length > 0) && (
        <div className="rai-card">
          <b>{good.length} ready to add · {bad.length} with problems</b>
          <p>Rows with problems are skipped. Fix them in your sheet and import again.</p>
          {bad.slice(0, 20).map(b => (
            <div key={b.line} className="row"><span>Line {b.line}: {b.name || '(no name)'}</span><span>{b.why}</span></div>
          ))}
          {bad.length > 20 && <p>...and {bad.length - 20} more.</p>}
          {good.length > 0 && <button type="button" className="big" onClick={confirm}>Add {good.length} products</button>}
        </div>
      )}
      {saved && <button type="button" onClick={onDone}>See my inventory</button>}
    </div>
  )
}
