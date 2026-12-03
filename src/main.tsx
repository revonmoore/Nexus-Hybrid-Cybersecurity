import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { NetBackdrop, FxReveal } from './Anim'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <NetBackdrop />
    <App />
    <FxReveal />
  </React.StrictMode>,
)
import './polish.css'
