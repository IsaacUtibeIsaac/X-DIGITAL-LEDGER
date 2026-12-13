import { useState } from 'react'
import { loadProducts, describeStock } from '../inventory/productStore.js'
import { savePrices } from './invoiceStore.js'
import ShowMoreList from '../../components/ShowMoreList.jsx'

const r2 = n => Math.round((Number(n) || 0) * 100) / 100

// After an invoice is added: the manager sets or checks each item's selling price.
export default function PriceReview({ touched, onDone }) {
  const [vals, setVals] = useState(() => {
    const o = {}
    const all = loadProducts()
    touched.forEach(t => {
      const p = all.find(x => x.id === t.id)
      if (p) o[t.id] = p.units.map(u => (u.price ? String(u.price) : ''))
    })
    return o
  })

  const all = loadProducts()
  const stateOf = (t, p) => (t.isNew ? 'new' : p.unitCost > t.prevCost * 1.001 ? 'up' : 'ok')
  const order = { new: 0, up: 1, ok: 2 }
  const items = touched
    .map(t => ({ t, p: all.find(x => x.id === t.id) }))
    .filter(x => x.p)
    .sort((a, b) => order[stateOf(a.t, a.p)] - order[stateOf(b.t, b.p)])

  const setVal = (id, i, v) =>
    setVals(cur => ({ ...cur, [id]: cur[id].map((x, j) => (j === i ? v : x)) }))

  function save() {
    const missing = items.filter(({ t, p }) => t.isNew && (vals[p.id] || []).some(v => !(Number(v) > 0)))
    if (missing.length && !window.confirm(`${missing.length} new item(s) still have no selling price. Save anyway?`)) return
    items.forEach(({ p }) => savePrices(p.id, p.units.map((u, i) => Number((vals[p.id] || [])[i]) || 0)))
    onDone()
  }

  return (
    <div className="screen">
      <h2>Set selling prices</h2>
      <p>The invoice is in. New items and items whose cost went up are listed first.</p>

      <ShowMoreList
        first={5}
        items={items}
        render={({ t, p }) => {
          const st = stateOf(t, p)
          return (
            <div key={p.id} className="rai-card">
              <div className="row">
                <b>{p.name}</b>
                <span className={'pill ' + (st === 'ok' ? 'ok' : 'warn')}>
                  {st === 'new' ? 'New item' : st === 'up' ? 'Cost went up' : 'Updated'}
                </span>
              </div>
              <p className="kyc-small">
                Stock now: {describeStock(p)}
                {st === 'up' ? ` · cost per ${p.baseUnit} ₦${r2(t.prevCost)} to ₦${r2(p.unitCost)}` : ''}
              </p>
              <div className="grid2">
                {p.units.map((u, i) => {
                  const cost = p.unitCost * u.size
                  const price = Number((vals[p.id] || [])[i])
                  return (
                    <label key={u.name}>
                      Selling price per {u.name} (cost ₦{r2(cost)})
                      <input
                        type="number"
                        inputMode="decimal"
                        value={(vals[p.id] || [])[i] || ''}
                        onChange={e => setVal(p.id, i, e.target.value)}
                      />
                      {price > 0 && price < cost && <span className="auth-error">Below cost</span>}
                    </label>
                  )
                })}
              </div>
            </div>
          )
        }}
      />

      <button type="button" className="big" onClick={save}>Save prices</button>
      <button type="button" className="small ghost" onClick={onDone}>Skip for now</button>
    </div>
  )
}
