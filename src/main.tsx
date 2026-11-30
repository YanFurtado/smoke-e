import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { criarRoteador } from '@/app/roteador'
import '@/ui/estilos.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={criarRoteador()} future={{ v7_startTransition: true }} />
  </React.StrictMode>,
)
