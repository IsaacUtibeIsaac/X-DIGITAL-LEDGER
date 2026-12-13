import { useState } from 'react'
import {
  loadProducts, searchProducts, activeDiscount, effectivePrice, setDiscount, endDiscount
} from '../inventory/productStore.js'
import ShowMoreList from '../../components/ShowMoreList.jsx'

const r2 = n => Math.round((Number(n) || 0) * 100) / 100
const priceAt = (unit, pct) => Math.max(0, Math.round(unit.price * (1 - pct / 100)))
const belowCost = (p, pct) => p.unitCost > 0 && p.units.some(u => priceAt(u, pct) < u.size * p.unitCost)

function daysLeft(expiry) {
  const t = new Date()
  t.setHours(0, 0, 0, 0)
  return Math.ceil((new Date(expiry + 'T00:00:00') - t) / 86400000)
}
const suggestPct = days => (days <= 7 ? 30 : days <= 14 ? 20 : 10)

// Manager only: set, review and end discounts. Cashiers see the new prices automatically.
export default function DiscountsPanel({ onChange }) {
  const [, setTick] = useState(0)
  const [q, setQ] = useState('')
  const [pick, setPick] = useState('')
  const [pct, setPct] = useState('')
  const [until, setUntil] = useState('')
  const [reason, setReason] = useState('Promotion')
  const [err, setErr] = useState('')

  const items = loadProducts()
  const active = items.filter(p => activeDiscount(p))
  const suggestions = items
    .filter(p => p.expiry && p.quantity > 0 && !activeDiscount(p))
    .map(p => ({ p, days: daysLeft(p.expiry) }))
    .filter(x => x.days >= 0 && x.days <= 30)
    .sort((a, b) => a.days - b.days)
  const chosen = items.find(p => p.id === pick)
  const matches = !pick && q.trim().length >= 2 ? searchProducts(items, q).slice(0, 5) : []
  const pctNum = Number(pct)

  function done() {
    setTick(t => t + 1)
    if (onChange) onChange()
  }

  function apply(p, pctValue, untilValue, why) {
    if (!(pctValue >= 1 && pctValue <= 90)) return setErr('Enter a discount between 1 and 90 percent.')
    if (untilValue && daysLeft(untilValue) < 0) return setErr('The end date is in the past.')
    if (belowCost(p, pctValue) && !window.confirm('This price is below your cost. Apply anyway?')) return
    setDiscount(p.id, { pct: pctValue, until: untilValue, reason: why })
    setErr('')
    setPick('')
    setQ('')
    setPct('')
    setUntil('')
    done()
  }

  function end(p) {
    if (!window.confirm(`End the discount on ${p.name}?`)) return
    endDiscount(p.id)
    done()
  }

  return (
    <div>
      <h2>Discounts</h2>
      <p>A discount shows on the cashier's price list straight away. The owner sees it under Security.</p>

      <h3>Running now ({active.length})</h3>
      <ShowMoreList
        items={active}
        empty={<p>No discounts running.</p>}
        render={p => {
          const d = activeDiscount(p)
          return (
            <div key={p.id} className="row">
              <span>
                <b>{p.name}</b> · {d.pct}% off
                <div className="kyc-small">
                  {d.until ? 'until ' + d.until : 'until you end it'}{d.reason ? ' · ' + d.reason : ''}
                </div>
                <div className="kyc-small">
                  {p.units.map(u => `${u.name} ₦${u.price.toLocaleString()} to ₦${effectivePrice(p, u).toLocaleString()}`).join(' · ')}
                </div>
              </span>
              <button type="button" className="small" onClick={() => end(p)}>End</button>
            </div>
          )
        }}
      />

      <h3>Suggested: close to expiry</h3>
      <ShowMoreList
        items={suggestions}
        empty={<p>Nothing expires in the next 30 days.</p>}
        render={({ p, days }) => {
          const s = suggestPct(days)
          return (
            <div key={p.id} className="row">
              <span>
                <b>{p.name}</b>
                <div className="kyc-small">
                  {days === 0 ? 'Expires today' : `Expires in ${days} day(s)`} · {p.expiry}
                </div>
              </span>
              <button type="button" className="small" onClick={() => apply(p, s, p.expiry, 'Near expiry')}>
                Apply {s}%
              </button>
            </div>
          )
        }}
      />

      <h3>New discount</h3>
      <input placeholder="Find the item" value={q} onChange={e => { setQ(e.target.value); setPick('') }} />
      {matches.map(p => (
        <button key={p.id} type="button" className="small ghost" onClick={() => { setPick(p.id); setQ(p.name) }}>
          {p.name}{p.brand ? ' · ' + p.brand : ''}
        </button>
      ))}
      {chosen && (
        <>
          <div className="grid2">
            <label>Percent off
              <input type="number" inputMode="decimal" value={pct} onChange={e => setPct(e.target.value)} />
            </label>
            <label>Last day (optional)
              <input type="date" value={until} onChange={e => setUntil(e.target.value)} />
            </label>
          </div>
          <label>Reason
            <select value={reason} onChange={e => setReason(e.target.value)}>
              <option>Promotion</option>
              <option>Slow-moving stock</option>
              <option>Near expiry</option>
              <option>Other</option>
            </select>
          </label>
          {pctNum >= 1 && pctNum <= 90 && chosen.units.map(u => {
            const now = priceAt(u, pctNum)
            const cost = u.size * chosen.unitCost
            return (
              <div key={u.name} className="row">
                <span>{u.name}: ₦{u.price.toLocaleString()} to ₦{now.toLocaleString()}</span>
                <span className={now < cost ? 'auth-error' : 'kyc-small'}>
                  cost ₦{r2(cost)}{now < cost ? ' · below cost' : ''}
                </span>
              </div>
            )
          })}
          {err && <p className="auth-error">{err}</p>}
          <button type="button" className="big" onClick={() => apply(chosen, pctNum, until, reason)}>
            Apply discount
          </button>
        </>
      )}
      {!chosen && err && <p className="auth-error">{err}</p>}
    </div>
  )
}
