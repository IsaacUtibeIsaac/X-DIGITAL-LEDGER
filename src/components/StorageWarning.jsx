import { useEffect, useState } from 'react'

// Shows a loud warning when the phone could not save product data.
export default function StorageWarning() {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const on = () => setFailed(true)
    window.addEventListener('dl-storage-error', on)
    return () => window.removeEventListener('dl-storage-error', on)
  }, [])

  if (!failed) return null
  return (
    <div className="sync-banner" role="alert">
      <span>
        This phone could not save your last change. Free some space on the phone, then try again.
        Do not close the app until it saves.
      </span>
      <button type="button" className="small" onClick={() => setFailed(false)}>OK</button>
    </div>
  )
}
