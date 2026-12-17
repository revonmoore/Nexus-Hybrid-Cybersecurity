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

/* Phone keyboards: publish the visible height and keyboard size so floating panels stay above the keyboard */
(() => {
  const vv = window.visualViewport; if (!vv) return;
  const set = () => { const r = document.documentElement.style; r.setProperty("--nx-vvh", vv.height + "px"); r.setProperty("--nx-kb", Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + "px"); };
  set(); vv.addEventListener("resize", set); vv.addEventListener("scroll", set);
})();
