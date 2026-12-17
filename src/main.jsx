import React from 'react'
import { createRoot } from 'react-dom/client'
import { initBigStore } from './lib/bigStore.js'
import App from './App.jsx'
import './styles.css'

initBigStore(['dl_products']).then(() => {
  createRoot(document.getElementById('root')).render(<App />)
})
