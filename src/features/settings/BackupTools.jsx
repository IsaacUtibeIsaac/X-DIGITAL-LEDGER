import { useState } from 'react'
import { getBig, setBig } from '../../lib/bigStore.js'
import { loadProducts, describeStock, inventoryValue } from '../inventory/productStore.js'

// Products live in the bigger phone database, so they are read and written through bigStore.
const BIG_KEYS = ['dl_products']

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}
function list(key) {
  const v = read(key)
  return Array.isArray(v) ? v : []
}
function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function naira(n) {
  return '₦' + Math.round(Number(n) || 0).toLocaleString('en-GB')
}
function when(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return isNaN(d) ? '' : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}
function table(heads, rows) {
  if (!rows.length) return '<p class="none">Nothing recorded.</p>'
  return '<div class="wrap"><table><thead><tr>' + heads.map(h => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>'
}
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

// A page meant for people to read, not for the app to restore from.
function buildReport() {
  const biz = read('dl_business') || {}
  const products = loadProducts()
  const sales = list('dl_sales').sort((a, b) => String(b.date).localeCompare(String(a.date)))
  const voids = list('dl_voids')
  const voidMap = {}
  voids.forEach(v => { voidMap[v.saleId] = v })

  const saleAmount = s => (s.lines || [])
    .filter(l => !l.system)
    .reduce((sum, l) => sum + (Number(l.price) || 0) * (Number(l.qty) || 0), 0)
  const counted = sales.filter(s => !voidMap[s.id])
  const revenue = counted.reduce((sum, s) => sum + saleAmount(s), 0)

  const today = new Date().toLocaleDateString('en-GB', { dateStyle: 'long' })

  const productRows = products.map(p => [
    p.name, p.brand, p.category, p.barcode,
    p.units.map(u => u.name + ' ' + naira(u.price)).join(' · '),
    describeStock(p), naira(p.unitCost) + ' per ' + p.baseUnit,
    p.reorderLevel || '', p.expiry
  ])

  const saleRows = sales.map(s => [
    when(s.date),
    String(s.id).slice(-8).toUpperCase(),
    (s.lines || []).filter(l => !l.system)
      .map(l => l.qty + ' × ' + l.name + (l.unitName ? ' (' + l.unitName + ')' : '')).join(', '),
    naira(saleAmount(s)),
    s.cashier || '',
    voidMap[s.id] ? 'Cancelled: ' + (voidMap[s.id].reason || 'no reason') : ''
  ])

  const customerRows = list('dl_customers').map(c => [c.name, c.phone, c.note])
  const requestRows = list('dl_requests')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map(r => [when(r.date), r.item, r.customer, r.done ? 'Done' : 'Waiting'])
  const changeRows = list('dl_adjustments').map(a => [
    when(a.date), a.by, a.itemName,
    (a.change ? (a.change > 0 ? '+' : '') + a.change + ' ' + (a.unit || '') : a.moved ? a.moved + ' ' + (a.unit || '') + ' moved' : ''),
    a.reason, a.note
  ])
  const voidRows = voids.map(v => [when(v.date), v.by, String(v.saleId).slice(-8).toUpperCase(), v.reason])

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(biz.name || 'Digital Ledger')} report, ${esc(today)}</title>
<style>
  body { font-family: system-ui, Arial, sans-serif; margin: 0 auto; max-width: 960px; padding: 16px; color: #1a1a1a; }
  h1 { color: #0b3d91; margin-bottom: 4px; }
  h2 { color: #0b3d91; border-bottom: 2px solid #c9a227; padding-bottom: 4px; margin-top: 32px; }
  .meta, .none { color: #555; }
  .cards { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0; }
  .card { flex: 1 1 140px; border: 1px solid #ddd; border-radius: 8px; padding: 10px; }
  .card b { display: block; font-size: 20px; color: #0b3d91; }
  .wrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th { background: #0b3d91; color: #fff; text-align: left; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; vertical-align: top; }
  tr:nth-child(even) td { background: #f6f8fc; }
  footer { margin-top: 32px; color: #777; font-size: 12px; }
  @media print { h2 { page-break-after: avoid; } tr { page-break-inside: avoid; } }
</style></head><body>
<h1>${esc(biz.name || 'Digital Ledger')}</h1>
<p class="meta">${esc(biz.businessType || '')}${biz.address ? ' · ' + esc(biz.address) : ''}${biz.state ? ', ' + esc(biz.state) : ''}<br>
Report made on ${esc(today)}. This page shows what is saved on this phone.</p>
<div class="cards">
  <div class="card">Products<b>${products.length}</b></div>
  <div class="card">Stock value at cost<b>${esc(naira(inventoryValue(products)))}</b></div>
  <div class="card">Sales recorded<b>${counted.length}</b></div>
  <div class="card">Sales amount<b>${esc(naira(revenue))}</b></div>
  <div class="card">Cancelled sales<b>${voids.length}</b></div>
</div>
<p class="meta">Sales amount leaves out the receipt charge and any cancelled sale.</p>
<h2>Products (${products.length})</h2>
${table(['Name', 'Brand', 'Category', 'Barcode', 'Prices', 'In stock', 'Cost', 'Reorder level', 'Expiry'], productRows)}
<h2>Sales (${sales.length})</h2>
${table(['Date', 'Ref', 'Items', 'Amount', 'Cashier', 'Status'], saleRows)}
<h2>Customers (${customerRows.length})</h2>
${table(['Name', 'Phone', 'Note'], customerRows)}
<h2>Products customers asked for</h2>
${table(['Date', 'Item', 'Customer', 'Status'], requestRows)}
<h2>Stock changes</h2>
${table(['Date', 'By', 'Item', 'Change', 'Reason', 'Note'], changeRows)}
<h2>Cancelled sales</h2>
${table(['Date', 'By', 'Ref', 'Reason'], voidRows)}
<footer>Powered by Winfieldtec</footer>
</body></html>`
}

// Test data lives on this phone only. Download a backup to keep it safe or to share it.
export default function BackupTools() {
  const [note, setNote] = useState('')

  function exportData() {
    const data = {}
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('dl_')) data[k] = localStorage.getItem(k)
    }
    BIG_KEYS.forEach(k => {
      const v = getBig(k)
      if (v !== null && v !== undefined) data[k] = v
    })
    const text = JSON.stringify({ app: 'digital-ledger', exportedAt: new Date().toISOString(), data }, null, 2)
    saveFile('digital-ledger-backup-' + new Date().toISOString().slice(0, 10) + '.json', text, 'application/json')
    setNote('Backup downloaded. Keep it private. Use it only to restore.')
  }

  function exportReadable() {
    saveFile('digital-ledger-report-' + new Date().toISOString().slice(0, 10) + '.html', buildReport(), 'text/html')
    setNote('Readable copy downloaded. Open it in your browser, or print it.')
  }

  function importData(e) {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result)
        if (parsed.app !== 'digital-ledger') throw new Error('bad file')
        if (!window.confirm('This replaces the data on this phone with the backup. Continue?')) return
        Object.keys(parsed.data).forEach(k => {
          if (!k.startsWith('dl_')) return
          if (BIG_KEYS.includes(k)) setBig(k, parsed.data[k])
          else localStorage.setItem(k, parsed.data[k])
        })
        setNote('Backup restored. Close and reopen the app.')
      } catch {
        setNote('That file is not a valid Digital Ledger backup.')
      }
    }
    reader.readAsText(file)
  }

  return (
    <div>
      <h3>Backup</h3>
      <p>Your data is stored on this phone. Download a backup regularly.</p>
      <button onClick={exportReadable}>Download readable copy</button>
      <button className="small" onClick={exportData}>Download backup (for restoring)</button>
      <label>Restore from a backup file
        <input type="file" accept="application/json,.json" onChange={importData} />
      </label>
      {note && <p>{note}</p>}
    </div>
  )
}
