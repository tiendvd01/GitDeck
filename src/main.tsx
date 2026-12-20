import React from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, preloadFeatures } from 'motion/react'
import { App } from './App'
import { applyTheme, loadTheme } from './lib/theme'
import { initializeDisplay } from './lib/display'
import './styles.css'

applyTheme(loadTheme())
// Load layout animation code now, so the first board move or navigation animates.
void preloadFeatures()
void initializeDisplay().then(() => {
  createRoot(document.getElementById('root')!).render(<React.StrictMode><MotionConfig reducedMotion="user"><App /></MotionConfig></React.StrictMode>)
})
