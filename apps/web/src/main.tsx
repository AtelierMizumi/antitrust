import '@fontsource-variable/nunito'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(<App />)
}
