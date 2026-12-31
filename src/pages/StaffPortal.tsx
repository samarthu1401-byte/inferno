import jsQR from 'jsqr'
import { Camera, CameraOff, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PortalAuth } from '../components/PortalAuth'
import { API } from '../lib/api'

type ScanOutcome = {
  kind: 'ok' | 'warn' | 'err'
  title: string
  detail: string
  meta?: string
}

function playBeep(kind: 'ok' | 'warn' | 'err') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    gain.gain.value = 0.08
    osc.frequency.value = kind === 'ok' ? 880 : kind === 'warn' ? 520 : 240
    osc.start()
    setTimeout(() => {
      if (kind === 'ok') osc.frequency.setValueAtTime(1180, ctx.currentTime)
    }, 90)
    osc.stop(ctx.currentTime + 0.22)
  } catch {
    // ignore audio restrictions
  }
  try {
    if (navigator.vibrate) {
      navigator.vibrate(kind === 'ok' ? [60, 40, 80] : [160])
    }
  } catch {
    // ignore
  }
}

function StaffDesk({ token, userName, logout }: { token: string; userName: string; logout: () => void }) {
  const [attendees, setAttendees] = useState<Array<{ ticket_number: string; customer_name: string; email: string; mobile: string; ticket_type: string; checked_in: boolean }>>([])
  const [manualCode, setManualCode] = useState('')
  const [scanOutcome, setScanOutcome] = useState<ScanOutcome | null>(null)
  const [validating, setValidating] = useState(false)

  useEffect(() => {
    void fetch(`${API}/tickets`, { headers: { authorization: `Bearer ${token}` } }).then(async response => {
      if (response.ok) setAttendees(await response.json())
    }).catch(() => undefined)
  }, [token])

  // Camera QR Scanner state
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number>(0)
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 })
  const busyRef = useRef(false)

  const validateCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim()
      if (!code || busyRef.current) return
      busyRef.current = true
      setValidating(true)

      try {
        const response = await fetch(`${API}/tickets/validate`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ code, ticketNumber: code, qrToken: code }),
        })
        const data = await response.json()

        if (!response.ok) {
          playBeep('err')
          setScanOutcome({
            kind: 'err',
            title: 'Invalid or Unpaid Pass',
            detail: data.error || 'Ticket not found',
            meta: code,
          })
          return
        }

        if (data.already_checked_in) {
          playBeep('warn')
          const when = data.checked_in_at
            ? new Date(data.checked_in_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
            : 'earlier'
          setScanOutcome({
            kind: 'warn',
            title: 'Already Checked In',
            detail: `${data.ticket_type || 'Ticket'} · This pass was already used`,
            meta: `${data.ticket_number} · Previously scanned at ${when}`,
          })
        } else {
          playBeep('ok')
          setScanOutcome({
            kind: 'ok',
            title: 'Check-In Approved',
            detail: `${data.ticket_type || 'Ticket'} · Entry approved`,
            meta: `${data.ticket_number}${data.city ? ` · ${data.city}` : ''}`,
          })
          setManualCode('')
        }
      } catch {
        playBeep('err')
        setScanOutcome({
          kind: 'err',
          title: 'Network Error',
          detail: 'Could not reach validation server. Check internet connection.',
        })
      } finally {
        setValidating(false)
        busyRef.current = false
      }
    },
    [token],
  )

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop()
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraActive(false)
  }, [])

  const startCamera = async () => {
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported on this browser or requires HTTPS.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)

      const loop = () => {
        const video = videoRef.current
        const canvas = canvasRef.current
        if (!video || !canvas || !streamRef.current) return

        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: 'dontInvert',
            })
            if (decoded?.data) {
              const now = Date.now()
              const prev = lastScannedRef.current
              if (decoded.data !== prev.code || now - prev.at > 2600) {
                lastScannedRef.current = { code: decoded.data, at: now }
                void validateCode(decoded.data)
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(loop)
      }

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch(() => undefined)
        }
        rafRef.current = requestAnimationFrame(loop)
      })
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera permission denied or unavailable (${err.message}). You can still enter ticket numbers manually.`
          : 'Could not start camera.',
      )
    }
  }

  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  const onManualSubmit = (e: FormEvent) => {
    e.preventDefault()
    validateCode(manualCode)
  }

  return (
    <div className="inf-portal-page">
      <div className="inf-portal-wrap">
        <header className="inf-portal-topbar">
          <a className="inf-portal-brand" href="/">
            <img src="/misc/new-year-inferno-logo.webp" alt="New Year Inferno" />
            <div>
              <p className="inf-eyebrow">STAFF GATE CONSOLE</p>
              <small style={{ color: '#baa98c' }}>Signed in as {userName}</small>
            </div>
          </a>
          <div className="inf-portal-actions">
            <button type="button" className="inf-btn-outline" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>

        <div className="inf-portal-hero">
          <p className="inf-eyebrow">NEW YEAR INFERNO · ENTRY DESK</p>
          <h1>
            Ticket <em>check-in.</em>
          </h1>
          <p className="inf-portal-sub">Scan guest QR passes with your camera or verify ticket numbers manually.</p>
        </div>

        <div className="inf-staff-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <section className="inf-panel">
            <div className="inf-panel-head">
              <h2>QR Code Scanner</h2>
              <button
                type="button"
                className={cameraActive ? 'inf-btn-outline' : 'inf-btn-gold'}
                style={{ width: 'auto', marginTop: 0, padding: '10px 16px' }}
                onClick={cameraActive ? stopCamera : startCamera}
              >
                {cameraActive ? (
                  <>
                    <CameraOff size={15} /> Stop camera
                  </>
                ) : (
                  <>
                    <Camera size={15} /> Start QR camera
                  </>
                )}
              </button>
            </div>

            <div className="inf-scanner-viewport">
              {cameraActive ? (
                <>
                  <video ref={videoRef} playsInline muted />
                  <div className="inf-scanner-reticle" />
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: 24, color: '#baa98c' }}>
                  <Camera size={38} style={{ color: '#d4a55b', marginBottom: 10 }} />
                  <p style={{ margin: 0, fontSize: 14 }}>
                    Tap <strong>Start QR camera</strong> to scan PDF passes at the door.
                  </p>
                </div>
              )}
              <canvas ref={canvasRef} hidden />
            </div>

            {cameraError && <p className="inf-status-msg is-error">{cameraError}</p>}

            <form onSubmit={onManualSubmit} style={{ marginTop: 14 }}>
              <label className="inf-eyebrow" htmlFor="manual-ticket-input" style={{ display: 'block', marginBottom: 8 }}>
                MANUAL TICKET NUMBER OR QR TOKEN
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="manual-ticket-input"
                  className="inf-input"
                  placeholder="INF-2026-XXXXXX"
                  value={manualCode}
                  onChange={e => setManualCode(e.target.value)}
                />
                <button
                  type="submit"
                  className="inf-btn-gold"
                  disabled={validating || !manualCode.trim()}
                  style={{ width: 'auto', marginTop: 0, whiteSpace: 'nowrap' }}
                >
                  {validating ? 'Checking…' : 'Check in ↗'}
                </button>
              </div>
            </form>

            {scanOutcome && (
              <div className={`inf-scan-banner inf-scan-banner--${scanOutcome.kind}`} role="status">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {scanOutcome.kind === 'ok' && <CheckCircle2 size={22} />}
                  {scanOutcome.kind === 'warn' && <AlertTriangle size={22} />}
                  {scanOutcome.kind === 'err' && <XCircle size={22} />}
                  <div>
                    <strong style={{ display: 'block', fontSize: 15 }}>{scanOutcome.title}</strong>
                    <span style={{ display: 'block', fontSize: 14 }}>{scanOutcome.detail}</span>
                    {scanOutcome.meta && (
                      <small style={{ display: 'block', opacity: 0.85, marginTop: 2 }}>{scanOutcome.meta}</small>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
          {attendees.length > 0 && (
            <section className="inf-panel">
              <div className="inf-panel-head"><h2>Guest list</h2><span className="inf-pill inf-pill--ok">Permission enabled</span></div>
              {attendees.map(guest => <div className="inf-attendee-row" key={guest.ticket_number}><div><strong>{guest.customer_name}</strong><small style={{ display: 'block', color: '#baa98c' }}>{guest.ticket_number} · {guest.ticket_type} · {guest.mobile} · {guest.email}</small></div><span className={`inf-pill ${guest.checked_in ? 'inf-pill--ok' : ''}`}>{guest.checked_in ? 'Checked in' : 'Pending'}</span></div>)}
            </section>
          )}

        </div>
      </div>
    </div>
  )
}

export function StaffPortal() {
  return <PortalAuth role="staff">{ctx => <StaffDesk {...ctx} />}</PortalAuth>
}
