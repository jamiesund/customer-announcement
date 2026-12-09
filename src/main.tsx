import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { tokenCssVariables } from './lib/tokens'
import { Dashboard } from './pages/Dashboard'
import { Editor } from './pages/Editor'
import './styles.css'

for (const [name, value] of Object.entries(tokenCssVariables())) {
  document.documentElement.style.setProperty(name, value)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/p/:id" element={<Editor />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
