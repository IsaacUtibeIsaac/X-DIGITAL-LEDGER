import { useState } from 'react'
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
import { getRole } from '../lib/role.js'

const empty = {
  name: '', brand: '', category: '', barcode: '',
  baseUnit: 'piece', basePrice: '',
  bigName: '', bigSize: '', bigPrice: '',
  stockUnit: '', quantity: '', reorder: '', cost: '', expiry: '', imgSigs: []
}

export default function Inventory() {
  const role = getRole()
  const canManage = role === 'Manager'
  const [items, setItems] = useState(loadProducts())
  const [form, setForm] = useState(empty)
  const [search, setSearch] = useState('')
  const [editId, setEditId] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [view, setView] = useState('items')
  const [limit, setLimit] = useState(50)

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

  function submit() {
    if (!form.name.trim()) return
    setItems(addProduct(form))
    setForm(empty)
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

          <h3>Front-of-pack photo (helps cashiers sell faster)</h3>
          <p>
            {(form.imgSigs || []).length} of {MAX_PHOTOS_PER_ITEM} photos ready for this item.
            Fill the frame with the front of the pack.
          </p>
          <ImageCapture
            label="Take front-of-pack photo"
            onSignature={sig => setForm(f => ({
              ...f,
              imgSigs: [...(f.imgSigs || []), sig].slice(-MAX_PHOTOS_PER_ITEM)
            }))}
          />
          {(form.imgSigs || []).length > 0 && (
            <button className="small" onClick={() => setForm(f => ({ ...f, imgSigs: [] }))}>Clear photos</button>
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
