import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { NetBackdrop, FxReveal } from './Anim'
import DemoBanner from './DemoBanner'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <NetBackdrop />
    <App />
    <FxReveal />
    <DemoBanner />
  </React.StrictMode>,
)
import './polish.css'
import './motion2.css'
import './consolespace.css'
import './layoutspace.css'
