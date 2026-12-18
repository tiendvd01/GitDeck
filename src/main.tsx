import React from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig, preloadFeatures } from 'motion/react'
import { App } from './App'
import { applyTheme, loadTheme } from './lib/theme'
import { applyDisplay } from './lib/display'
import './styles.css'

applyTheme(loadTheme())
applyDisplay()
// Load layout animation code now, so the first board move or navigation animates.
void preloadFeatures()
createRoot(document.getElementById('root')!).render(<React.StrictMode><MotionConfig reducedMotion="user"><App /></MotionConfig></React.StrictMode>)
