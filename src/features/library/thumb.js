// Makes a small JPEG picture (about 300 pixels on its longest side) to share with the library.
// It is shrunk until it fits the size the database accepts.
export function fileToThumb(file, maxSide = 300) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').drawImage(img, 0, 0, w, h)
        let out = ''
        for (const q of [0.7, 0.55, 0.4]) {
          out = canvas.toDataURL('image/jpeg', q)
          if (out.length <= 55000) break
        }
        resolve(out.length <= 55000 ? out : '')
      } catch (e) {
        reject(e)
      }
      URL.revokeObjectURL(url)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read the photo'))
    }
    img.src = url
  })
}
