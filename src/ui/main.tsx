import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/syne'
import '@fontsource-variable/dm-sans'
import 'katex/dist/katex.min.css'
import 'mathlive/fonts.css'
import './theme.css'
import './app.css'
import { App } from './App'
import { startRouting } from '../state/route'
import { useStore } from '../state/store'

if (import.meta.env.DEV) Object.assign(window, { store: useStore })
startRouting()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
