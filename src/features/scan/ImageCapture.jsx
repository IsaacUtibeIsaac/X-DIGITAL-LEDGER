import { useRef, useState } from 'react'
import { fileToSignature } from './imageMatch.js'
import { fileToThumb } from '../library/thumb.js'

// Opens the phone camera and turns the photo into a number list for matching.
// The photo itself is not kept on this phone. If onThumb is given, a small copy is also
// handed back, so the manager can share it with the library.
export default function ImageCapture({ label, onSignature, onThumb }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function pick(e) {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setErr('')
    try {
      const sig = await fileToSignature(file)
      if (onThumb) {
        let thumb = ''
        try { thumb = await fileToThumb(file) } catch {}
        onThumb(thumb)
      }
      onSignature(sig)
    } catch {
      setErr('Could not read that photo. Please try again.')
    }
    setBusy(false)
  }

  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={pick}
        style={{ display: 'none' }}
      />
      <button type="button" onClick={() => ref.current && ref.current.click()} disabled={busy}>
        {busy ? 'Reading photo...' : label}
      </button>
      {err && <p>{err}</p>}
    </>
  )
}
