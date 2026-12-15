import { lazy, Suspense } from 'react'
import './styles/inferno-theme.css'
import { HomePage } from './pages/HomePage'
import { LegalPage } from './pages/LegalPage'

const AdminPortal = lazy(() => import('./pages/AdminPortal').then(m => ({ default: m.AdminPortal })))
const StaffPortal = lazy(() => import('./pages/StaffPortal').then(m => ({ default: m.StaffPortal })))
const EditionsPage = lazy(() => import('./pages/EditionsPage').then(m => ({ default: m.EditionsPage })))
const TicketsPage = lazy(() => import('./pages/TicketsPage').then(m => ({ default: m.TicketsPage })))
const ContactPage = lazy(() => import('./pages/ContactPage').then(m => ({ default: m.ContactPage })))

export default function App() {
  const path = window.location.pathname.toLowerCase()

  if (path.startsWith('/admin')) {
    return (
      <Suspense fallback={null}>
        <AdminPortal />
      </Suspense>
    )
  }
  if (path.startsWith('/staff')) {
    return (
      <Suspense fallback={null}>
        <StaffPortal />
      </Suspense>
    )
  }
  if (path === '/edities' || path === '/edities.html' || path === '/editions' || path === '/editions.html') {
    return (
      <Suspense fallback={null}>
        <EditionsPage />
      </Suspense>
    )
  }
  if (path === '/tickets' || path === '/tickets.html') {
    return (
      <Suspense fallback={null}>
        <TicketsPage />
      </Suspense>
    )
  }
  if (path === '/contact' || path === '/contact.html') {
    return (
      <Suspense fallback={null}>
        <ContactPage />
      </Suspense>
    )
  }
  if (path === '/terms' || path === '/terms.html') return <LegalPage kind="terms" />
  if (path === '/privacy' || path === '/privacy.html') return <LegalPage kind="privacy" />
  if (path === '/refund' || path === '/refund.html') return <LegalPage kind="refund" />

  return <HomePage />
}
