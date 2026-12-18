import { useState, useEffect } from 'react'
import {
  loadProducts, addProduct, searchProducts, describeStock, inventoryValue,
  updateProduct, adjustQuantity, loadAdjustments, lowStock,
  moveStock, addImageSignature, clearImageSignatures, stockSplit,
  activeDiscount, effectivePrice
} from '../features/inventory/productStore.js'
import ItemEditor from '../features/inventory/ItemEditor.jsx'
import DiscountsPanel from '../features/discounts/DiscountsPanel.jsx'
import ImportScreen from '../features/inventory/ImportScreen.jsx'
import BarcodeScanner from '../features/scan/BarcodeScanner.jsx'
import ImageCapture from '../features/scan/ImageCapture.jsx'
import { MAX_PHOTOS_PER_ITEM } from '../features/scan/imageMatch.js'
import { shareToLibrary, flushLibraryQueue, searchLibrary } from '../features/library/libraryApi.js'
import { getRole } from '../lib/role.js'

const empty = {
  name: '', brand: '', category: '', barcode: '',
  baseUnit: 'piece', basePrice: '',
  bigName: '', bigSize: '', bigPrice: '',
  stockUnit: '', quantity: '', reorder: '', cost: '', expiry: '', imgSigs: [], thumb: ''
}

const NOTICES = {
  sent: 'Thank you. Your photo was sent to the library for review.',
  queued: 'Saved. Your photo will be sent to the library when you are online.',
  duplicate: 'This product is already in the library or waiting for review.',
  rejected: 'The item was added, but the photo could not be shared.'
}

export default function Inventory() {
  const role = getRole()
  const canManage = role === 'Manager'
  const [items, setItems] = useState(loadProducts)
  const [form, setForm] = useState(empty)
  const [search, setSearch] = useState('')
  const [editId, setEditId] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [view, setView] = useState('items')
  const [limit, setLimit] = useState(50)
  const [share, setShare] = useState(true)
  const [usedLibrary, setUsedLibrary] = useState(false)
  const [hits, setHits] = useState([])
  const [notice, setNotice] = useState('')

  // Send any photos that were waiting for a connection
  useEffect(() => {
    if (canManage) flushLibraryQueue()
  }, [canManage])

  // Library suggestions while a name is typed or after a barcode is scanned
  useEffect(() => {
    if (!canManage || usedLibrary) { setHits([]); return }
    const q = form.name.trim()
    const bc = form.barcode.trim()
    if (!bc && q.length < 2) { setHits([]); return }
    let live = true
    const t = setTimeout(() => {
      searchLibrary({ q, barcode: bc }).then(r => { if (live) setHits(r) })
    }, 500)
    return () => { live = false; clearTimeout(t) }
  }, [form.name, form.barcode, canManage, usedLibrary])

  const editItem = items.find(p => p.id === editId)
  if (editItem && canManage) {
    return (
      <div className="screen">
        <ItemEditor
          item={editItem}
          history={loadAdjustments().filter(h => h.itemId === editId).slice(0, 5)}
          onSave={changes => { setItems(updateProduct(editId, changes)); setEditId(null) }}
          onAdjust={data => setItems(adjustQuantity(editId, data))}
          onMove={data => setItems(moveStock(editId, data))}
          onPhoto={sig => setItems(addImageSignature(editId, sig))}
          onClearPhotos={() => setItems(clearImageSignatures(editId))}
          onClose={() => setEditId(null)}
        />
      </div>
    )
  }

  if (scanning && canManage) {
    return (
      <div className="screen">
        <BarcodeScanner
          onCode={code => { setForm(f => ({ ...f, barcode: code })); setScanning(false) }}
          onClose={() => setScanning(false)}
        />
      </div>
    )
  }

  if (view === 'import' && canManage) {
    return (
      <div className="screen">
        <ImportScreen onDone={() => { setItems(loadProducts()); setView('items') }} />
      </div>
    )
  }

  if (view === 'discounts' && canManage) {
    return (
      <div className="screen">
        <button type="button" className="small" onClick={() => { setItems(loadProducts()); setView('items') }}>
          ← Back to inventory
        </button>
        <DiscountsPanel onChange={() => setItems(loadProducts())} />
      </div>
    )
  }

  function change(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  // Fill the form from a library item. Prices and stock are still entered by the manager.
  function takeHit(h) {
    const big = (h.units || []).find(u => u.size > 1)
    setForm(f => ({
      ...f,
      name: h.name,
      brand: h.brand || '',
      category: h.category || '',
      barcode: h.barcode || f.barcode,
      baseUnit: h.base_unit || 'piece',
      bigName: big ? big.name : '',
      bigSize: big ? String(big.size) : '',
      imgSigs: h.sig ? [h.sig] : f.imgSigs,
      thumb: h.thumb
    }))
    setUsedLibrary(true)
    setHits([])
  }

  function submit() {
    if (!form.name.trim()) return
    const wantShare = share && form.thumb && !usedLibrary
    const sig = (form.imgSigs || [])[(form.imgSigs || []).length - 1]
    const thumb = form.thumb
    const next = addProduct(form)
    setItems(next)
    setForm(empty)
    setUsedLibrary(false)
    setHits([])
    setNotice('')
    if (wantShare) {
      shareToLibrary({ ...next[0], thumb, sig }).then(r => setNotice(NOTICES[r] || ''))
    }
  }

  const unitChoices = [form.baseUnit || 'piece', form.bigName].filter(Boolean)
  const chosenUnit = form.stockUnit || unitChoices[0]
  const shown = searchProducts(items, search)
  const low = new Set(lowStock(items).map(p => p.id))

  return (
    <div className="screen">
      <h2>Inventory</h2>
      {canManage && (
        <>
          <div className="rai-row">
            <button type="button" className="small" onClick={() => setView('discounts')}>Discounts</button>
            <button type="button" className="small" onClick={() => setView('import')}>Import from spreadsheet</button>
          </div>
          <div className="grid2">
            <input name="name" placeholder="Item name" value={form.name} onChange={change} />
            <input name="brand" placeholder="Brand" value={form.brand} onChange={change} />
          </div>
          <div className="grid2">
            <input name="category" placeholder="Category (Grains, Drinks)" value={form.category} onChange={change} />
            <input name="barcode" placeholder="Barcode / SKU" value={form.barcode} onChange={change} />
          </div>
          <button onClick={() => setScanning(true)}>Scan barcode with camera</button>

          {hits.length > 0 && (
            <div className="rai-card">
              <b>Already in the Digital Ledger library. Tap one to skip the photo.</b>
              {hits.map(h => (
                <div key={h.id} className="row">
                  <img src={h.thumb} alt="" width="48" height="48" style={{ objectFit: 'cover', borderRadius: 6 }} />
                  <span>
                    <b>{h.name}</b>{h.brand ? ` · ${h.brand}` : ''}
                    <small> {h.credit}</small>
                  </span>
                  <button type="button" className="small" onClick={() => takeHit(h)}>Use this</button>
                </div>
              ))}
              <small>
                Library photos are shared by merchants and checked by Winfieldtec. Each keeps its source credit.
                Tell support if a photo is wrong or should be removed.
              </small>
            </div>
          )}

          <h3>Front-of-pack photo (helps cashiers sell faster)</h3>
          <p>
            {(form.imgSigs || []).length} of {MAX_PHOTOS_PER_ITEM} photos ready for this item.
            Fill the frame with the front of the pack.
          </p>
          <ImageCapture
            label="Take front-of-pack photo"
            onThumb={thumb => { setForm(f => ({ ...f, thumb })); setUsedLibrary(false) }}
            onSignature={sig => setForm(f => ({
              ...f,
              imgSigs: [...(f.imgSigs || []), sig].slice(-MAX_PHOTOS_PER_ITEM)
            }))}
          />
          {(form.imgSigs || []).length > 0 && (
            <button className="small" onClick={() => setForm(f => ({ ...f, imgSigs: [], thumb: '' }))}>Clear photos</button>
          )}
          {form.thumb && !usedLibrary && (
            <label className="row">
              <input type="checkbox" checked={share} onChange={e => setShare(e.target.checked)} />
              <span>
                Share this photo with the Digital Ledger library. I took it myself or have the right to share it.
                It is checked before anyone sees it. Your prices and stock stay private.
              </span>
            </label>
          )}

          <div className="grid2">
            <input name="baseUnit" placeholder="Base unit (cup, piece)" value={form.baseUnit} onChange={change} />
            <input name="basePrice" type="number" placeholder="Price per base unit ₦" value={form.basePrice} onChange={change} />
          </div>
          <div className="grid2">
            <input name="bigName" placeholder="Larger unit (bag)" value={form.bigName} onChange={change} />
            <input name="bigSize" type="number" placeholder="Base units in it" value={form.bigSize} onChange={change} />
          </div>
          <div className="grid2">
            <input name="bigPrice" type="number" placeholder="Price per larger unit ₦" value={form.bigPrice} onChange={change} />
            <input name="quantity" type="number" placeholder="Quantity on hand" value={form.quantity} onChange={change} />
          </div>
          <div className="grid2">
            <select name="stockUnit" value={form.stockUnit} onChange={change}>
              {unitChoices.map(u => <option key={u} value={u}>Quantity is in {u}</option>)}
            </select>
            <input name="cost" type="number" placeholder={`Cost price per ${chosenUnit} ₦`} value={form.cost} onChange={change} />
          </div>
          <div className="grid2">
            <input name="reorder" type="number" placeholder={`Reorder level (${chosenUnit})`} value={form.reorder} onChange={change} />
            <input name="expiry" type="date" value={form.expiry} onChange={change} />
          </div>
          <button className="big" onClick={submit}>Add item</button>
          {notice && <p>{notice}</p>}
        </>
      )}

      <h3>Items ({items.length})</h3>
      <p>Total inventory value: ₦{Math.round(inventoryValue(items)).toLocaleString()}</p>
      <input placeholder="Search name, brand, category or barcode" value={search} onChange={e => { setSearch(e.target.value); setLimit(50) }} />
      <p>{canManage ? 'Tap an item to edit it.' : 'View only. Switch to the manager role to edit.'}</p>
      {shown.slice(0, limit).map(p => (
        <div key={p.id} className="row" onClick={canManage ? () => setEditId(p.id) : undefined}>
          <div>
            <b>{p.name}</b>{p.brand ? ` · ${p.brand}` : ''}{p.category ? ` · ${p.category}` : ''}{(p.imgSigs || []).length ? ' · 📷' : ''}
            <div>
              {p.units.map(u => `${u.name} ₦${effectivePrice(p, u).toLocaleString()}`).join(' · ')}
              {activeDiscount(p) && <span className="pill warn"> −{activeDiscount(p).pct}%</span>}
            </div>
          </div>
          <span>
            On hand: {describeStock(p)}{low.has(p.id) ? ' · LOW' : ''}
            {stockSplit(p).store > 0 && (
              <small> (shelf {stockSplit(p).shelf}, store room {stockSplit(p).store} {p.baseUnit})</small>
            )}
          </span>
        </div>
      ))}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 50)}>
          Show more ({shown.length - limit} left)
        </button>
      )}
    </div>
  )
}
