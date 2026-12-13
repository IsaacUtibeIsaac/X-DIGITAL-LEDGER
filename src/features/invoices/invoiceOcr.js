import { blankLine } from './invoiceStore.js'

// Reads text from a photo on the phone itself (Tesseract.js, open source, no key, no per-photo cost).
// The reader is downloaded once from a public CDN the first time it is used, then the browser keeps it.
const TESSERACT_SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
const MAX_SIDE = 1800

const norm = s => String(s || '').trim().toLowerCase()

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = TESSERACT_SRC
    s.async = true
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('The reader did not load.')))
    s.onerror = () => reject(new Error('Could not download the reader. Check your internet and try again.'))
    document.head.appendChild(s)
  })
}

// Shrinks the photo and turns it grey with more contrast, so printed text reads better.
function prepareImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      const px = ctx.getImageData(0, 0, c.width, c.height)
      const d = px.data
      for (let i = 0; i < d.length; i += 4) {
        const g = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
        const v = Math.max(0, Math.min(255, (g - 128) * 1.4 + 128))
        d[i] = d[i + 1] = d[i + 2] = v
      }
      ctx.putImageData(px, 0, 0)
      resolve(c)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not open that photo.'))
    }
    img.src = url
  })
}

// onProgress(status, fraction) is called while the reader works.
export async function readInvoiceImage(file, onProgress) {
  const canvas = await prepareImage(file)
  const T = await loadTesseract()
  const worker = await T.createWorker('eng', 1, {
    logger: m => {
      if (onProgress && m && typeof m.progress === 'number') onProgress(m.status, m.progress)
    }
  })
  try {
    const { data } = await worker.recognize(canvas)
    return data.text || ''
  } finally {
    await worker.terminate()
  }
}

const SKIP = /\b(total|sub-?total|vat|tax|balance|invoice|date|tel|phone|bank|account|thank|discount|change|cash|pos|transfer|page|amount due|address|customer|signature)\b/i
const isNum = t => /^[\d,]+(\.\d+)?$/.test(t)
const toNum = t => Number(t.replace(/,/g, ''))
const near = (a, b) => Math.abs(a - b) <= Math.max(1, b * 0.01)

// Turns the text read from a photo into invoice lines.
// A row looks like: name, quantity, price each, amount (the amount is used to check which numbers are which).
export function parseOcrText(text, list) {
  const lines = []
  let skipped = 0

  for (const raw of String(text || '').split(/\r?\n/)) {
    const row = raw
      .replace(/[|_]/g, ' ')
      .replace(/₦/g, ' ')
      .replace(/\bN(?=\d)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (row.length < 4) continue
    if (SKIP.test(row)) { skipped += 1; continue }

    let tokens = row.split(' ')
    // drop a row number such as "1." or "2)" at the start
    if (/^\d{1,3}[.)]?$/.test(tokens[0]) && tokens[1] && /[a-z]/i.test(tokens[1])) tokens = tokens.slice(1)

    const firstNum = tokens.findIndex((t, i) => i > 0 && isNum(t))
    if (firstNum < 1) { skipped += 1; continue }

    const name = tokens.slice(0, firstNum).join(' ').replace(/[^A-Za-z0-9 .&'\-\/()]/g, '').trim()
    const rest = tokens.slice(firstNum)
    const nums = rest.filter(isNum).map(toNum)
    if (name.length < 2 || nums.length < 2) { skipped += 1; continue }

    let qty = nums[0]
    let cost = nums[1]
    if (nums.length >= 3) {
      const amount = nums[nums.length - 1]
      outer: for (let i = 0; i < nums.length - 1; i++) {
        for (let j = i + 1; j < nums.length - 1; j++) {
          if (near(nums[i] * nums[j], amount)) { qty = nums[i]; cost = nums[j]; break outer }
        }
      }
    }
    if (!(qty > 0) || !(cost > 0)) { skipped += 1; continue }

    const unit = rest.find(t => /^[A-Za-z]{2,10}$/.test(t)) || ''
    const line = { ...blankLine(), name, qty: String(qty), cost: String(cost), unit }
    const p = list.find(x => norm(x.name) === norm(name))
    if (p) {
      line.productId = p.id
      if (!p.units.some(u => u.name === line.unit)) line.unit = p.units[p.units.length - 1].name
    }
    lines.push(line)
  }
  return { lines, skipped }
}
