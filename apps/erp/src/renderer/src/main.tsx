import React from 'react'
import ReactDOM from 'react-dom/client'
import '@genoffice/ui/tokens.css'
import { ErpApp } from './ErpApp'

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
root.render(
  <React.StrictMode>
    <ErpApp />
  </React.StrictMode>
)
