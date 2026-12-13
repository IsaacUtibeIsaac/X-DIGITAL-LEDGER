import { useState } from 'react'
import { loadProducts, searchProducts, describeStock } from '../features/inventory/productStore.js'
import { loadSuppliers, addSupplier } from '../features/suppliers/supplierStore.js'
import {
  blankLine, findProduct, lineProblem, parseInvoiceText,
  applyInvoice, invoiceTag, invoiceHistory
} from '../features/invoices/invoiceStore.js'
import { readInvoiceImage, parseOcrText } from '../features/invoices/invoiceOcr.js'
import PriceReview from '../features/invoices/PriceReview.jsx'
import ShowMoreList from '../components/ShowMoreList.jsx'

const money = n => '₦' + Math.round(Number(n) || 0).toLocaleString()

function LineCard({ line, index, onChange, onRemove }) {
  const products = loadProducts()
  const linked = findProduct(products, line)
  const matches = !line.productId && line.name.trim().length >= 2
    ? searchProducts(products, line.name).slice(0, 4)
    : []
  const unit = linked
    ? (linked.units.some(u => u.name === line.unit) ? line.unit : linked.units[linked.units.length - 1].name)
    : line.unit
  const total = (Number(line.qty) || 0) * (Number(line.cost) || 0)

  return (
    <div className="rai-card">
      <div className="row">
        <b>Item {index + 1}</b>
        <button type="button" className="small ghost" onClick={onRemove}>Remove</button>
      </div>

      <input
        placeholder="Item name (type to find it in inventory)"
        value={line.name}
        onChange={e => onChange({ name: e.target.value, productId: '' })}
      />
      {matches.map(p => (
        <button
          key={p.id}
          type="button"
          className="small ghost"
          onClick={() => onChange({ productId: p.id, name: p.name, unit: p.units[p.units.length - 1].name })}
        >
          {p.name}{p.brand ? ' · ' + p.brand : ''} · {describeStock(p)}
        </button>
      ))}
      {linked && <p className="kyc-small">In inventory: {linked.name} · now {describeStock(linked)}</p>}
      {!linked && line.name.trim().length >= 2 && (
        <p className="kyc-small">New item. It will be created, then you set its selling price.</p>
      )}

      <div className="grid2">
        <label>Quantity
          <input type="number" inputMode="decimal" value={line.qty} onChange={e => onChange({ qty: e.target.value })} />
        </label>
        {linked ? (
          <label>Unit
            <select value={unit} onChange={e => onChange({ unit: e.target.value })}>
              {linked.units.map(u => <option key={u.name} value={u.name}>{u.name}</option>)}
            </select>
          </label>
        ) : (
          <label>Bought as (bag, carton, piece)
            <input value={line.unit} placeholder="piece" onChange={e => onChange({ unit: e.target.value })} />
          </label>
        )}
        <label>Cost per {unit || 'unit'} (₦)
          <input type="number" inputMode="decimal" value={line.cost} onChange={e => onChange({ cost: e.target.value })} />
        </label>
      </div>

      {!linked && (
        <details>
          <summary>Also sold in smaller units?</summary>
          <div className="grid2">
            <label>Sold singly as (cup, sachet)
              <input value={line.single} onChange={e => onChange({ single: e.target.value })} />
            </label>
            <label>How many per {line.unit || 'pack'}
              <input type="number" inputMode="numeric" value={line.per} onChange={e => onChange({ per: e.target.value })} />
            </label>
          </div>
        </details>
      )}

      {total > 0 && <p>Line total: <b>{money(total)}</b></p>}
    </div>
  )
}

// Manager: add a supplier invoice to inventory by photo, typing, pasting from Excel, or uploading a CSV.
export default function Invoices() {
  const [supplier, setSupplier] = useState('')
  const [number, setNumber] = useState('')
  const [total, setTotal] = useState('')
  const [lines, setLines] = useState([blankLine()])
  const [showPaste, setShowPaste] = useState(false)
  const [paste, setPaste] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [result, setResult] = useState(null)
  const [ocr, setOcr] = useState(null)

  if (result) {
    return <PriceReview touched={result} onDone={() => setResult(null)} />
  }

  const setLine = (key, patch) => setLines(cur => cur.map(l => (l.key === key ? { ...l, ...patch } : l)))
  const real = lines.filter(l => l.name.trim() || l.qty || l.cost)
  const calc = real.reduce((t, l) => t + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0)

  function addPasted() {
    const { lines: added, skipped } = parseInvoiceText(paste, loadProducts())
    if (!added.length) return setErr('No lines found. Use: name, quantity, cost each, unit (optional).')
    setErr('')
    setLines(cur => [...cur.filter(l => l.name.trim() || l.qty || l.cost), ...added])
    setPaste('')
    setShowPaste(false)
    setNote(`${added.length} line(s) added${skipped ? `, ${skipped} row(s) skipped` : ''}. Check them below.`)
  }

  function readFile(file) {
    if (!file) return
    const r = new FileReader()
    r.onload = () => setPaste(String(r.result))
    r.readAsText(file)
  }

  async function readPhoto(file) {
    if (!file) return
    setErr('')
    setNote('')
    setOcr({ label: 'Preparing the reader', pct: 0 })
    try {
      const text = await readInvoiceImage(file, (status, p) =>
        setOcr({
          label: status === 'recognizing text' ? 'Reading the photo' : 'Preparing the reader (first time needs internet)',
          pct: Math.round(p * 100)
        })
      )
      const { lines: found, skipped } = parseOcrText(text, loadProducts())
      if (!found.length) {
        setPaste(text)
        setShowPaste(true)
        setErr('Could not find clear item rows in that photo. The text it read is in the box below. Fix it into rows (name, quantity, cost each) and tap Add these lines. A flat, well-lit photo helps.')
      } else {
        setLines(cur => [...cur.filter(l => l.name.trim() || l.qty || l.cost), ...found])
        setNote(`Read ${found.length} line(s) from the photo${skipped ? `, ${skipped} row(s) ignored` : ''}. The reader can make mistakes: check every name, quantity and cost.`)
      }
    } catch (e) {
      setErr(e.message || 'Could not read the photo.')
    }
    setOcr(null)
  }

  function apply() {
    setErr('')
    setNote('')
    if (!supplier.trim()) return setErr('Enter the supplier.')
    if (!real.length) return setErr('Add at least one item.')
    for (const l of real) {
      const bad = lineProblem(l)
      if (bad) return setErr(`${l.name || 'A line'}: ${bad}`)
    }
    if (
      invoiceHistory().some(g => g.key === invoiceTag(supplier, number)) &&
      !window.confirm('This invoice number was already added for this supplier. Add it again?')
    ) return
    if (
      Number(total) > 0 && Math.abs(Number(total) - calc) > 0.5 &&
      !window.confirm(`Your lines add up to ${money(calc)} but the invoice total is ${money(total)}. Add anyway?`)
    ) return

    const touched = applyInvoice({ supplier, number, lines: real })
    if (!loadSuppliers().some(s => s.name.trim().toLowerCase() === supplier.trim().toLowerCase())) {
      addSupplier({ name: supplier, phone: '', email: '', note: '' })
    }
    setSupplier('')
    setNumber('')
    setTotal('')
    setLines([blankLine()])
    setResult(touched)
  }

  return (
    <div className="screen">
      <h2>Supplier invoice</h2>
      <p>Add what you bought. Stock goes up and the cost price updates. Then you set selling prices.</p>

      <label>Supplier
        <input list="supplier-names" value={supplier} onChange={e => setSupplier(e.target.value)} />
      </label>
      <datalist id="supplier-names">
        {loadSuppliers().map(s => <option key={s.id} value={s.name} />)}
      </datalist>
      <div className="grid2">
        <label>Invoice number
          <input value={number} onChange={e => setNumber(e.target.value)} />
        </label>
        <label>Invoice total (optional, to double-check)
          <input type="number" inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} />
        </label>
      </div>

      <div className="rai-row">
        <label className="kyc-upload">
          {ocr ? 'Reading...' : 'Photo of invoice'}
          <input
            type="file" accept="image/*" hidden disabled={Boolean(ocr)}
            onChange={e => { readPhoto(e.target.files[0]); e.target.value = '' }}
          />
        </label>
        <button type="button" className="small" onClick={() => setLines(cur => [...cur, blankLine()])}>+ Add item</button>
        <button type="button" className="small ghost" onClick={() => setShowPaste(!showPaste)}>
          {showPaste ? 'Close' : 'Paste or upload'}
        </button>
      </div>
      {ocr && <p className="kyc-small">{ocr.label}{ocr.pct ? ` ${ocr.pct}%` : ''}</p>}

      {showPaste && (
        <div className="rai-card">
          <p>One item per row: name, quantity, cost each, unit (optional). You can paste cells straight from Excel, or upload a CSV file.</p>
          <textarea rows={5} value={paste} onChange={e => setPaste(e.target.value)} />
          <div className="rai-row">
            <label className="kyc-upload">
              Upload CSV
              <input
                type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden
                onChange={e => { readFile(e.target.files[0]); e.target.value = '' }}
              />
            </label>
            <button type="button" onClick={addPasted}>Add these lines</button>
          </div>
        </div>
      )}

      {lines.map((l, i) => (
        <LineCard
          key={l.key}
          line={l}
          index={i}
          onChange={patch => setLine(l.key, patch)}
          onRemove={() => setLines(cur => (cur.length > 1 ? cur.filter(x => x.key !== l.key) : [blankLine()]))}
        />
      ))}

      <p className="totalline">{real.length} item(s) · {money(calc)}</p>
      {Number(total) > 0 && Math.abs(Number(total) - calc) > 0.5 && (
        <p className="auth-error">Lines add up to {money(calc)}, but the invoice total is {money(total)}. Check the lines.</p>
      )}
      {err && <p className="auth-error">{err}</p>}
      {note && <p className="auth-note">{note}</p>}
      <button type="button" className="big" onClick={apply}>Add to inventory</button>

      <h3>Recent invoices</h3>
      <ShowMoreList
        items={invoiceHistory()}
        empty={<p>No invoices added yet.</p>}
        render={g => (
          <div key={g.key} className="row">
            <span>{g.key}<div className="kyc-small">{g.items} item(s){g.by ? ' · ' + g.by : ''}</div></span>
            <span>{new Date(g.date).toLocaleDateString()}</span>
          </div>
        )}
      />
    </div>
  )
}
