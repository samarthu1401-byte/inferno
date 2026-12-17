import { CheckCircle2, Download, ExternalLink } from 'lucide-react'
import { withInlineParam } from '../lib/passes'
import type { IssuedPass } from '../lib/passes'
import type { SanityCheckoutFormConfig } from '../sanity'

type Props = {
  passes: IssuedPass[]
  bundlePdfUrl: string
  headline: string
  subtitle: string
  statusMessage?: string
  cfg?: SanityCheckoutFormConfig
  onClose: () => void
}

export function IssuedPassesView({
  passes,
  bundlePdfUrl,
  headline,
  subtitle,
  statusMessage,
  cfg = {},
  onClose,
}: Props) {
  if (!passes.length) return null

  return (
    <div className="inf-issued-wrap">
      <div className="inf-issued-banner">
        <CheckCircle2 size={22} />
        <div>
          <strong>{headline}</strong>
          <small>{subtitle}</small>
        </div>
      </div>

      {passes.length > 1 && bundlePdfUrl && (
        <div
          className="inf-issued-card"
          style={{ borderColor: 'rgba(212, 165, 91, 0.55)', background: 'rgba(212, 165, 91, 0.1)' }}
        >
          <div>
            <span className="inf-eyebrow">ALL {passes.length} PASSES · SINGLE PDF</span>
            <strong>
              {passes.length} Pages ({passes[0].ticketNumber}…)
            </strong>
          </div>
          <div className="inf-issued-actions">
            <a
              className="inf-btn-gold"
              style={{ marginTop: 0, width: 'auto', padding: '11px 16px' }}
              href={bundlePdfUrl}
              download={`${passes[0].ticketNumber}-all-${passes.length}-passes.pdf`}
            >
              <Download size={15} /> Download All ({passes.length})
            </a>
            <a
              className="inf-btn-outline"
              style={{ padding: '10px 12px' }}
              href={withInlineParam(bundlePdfUrl)}
              target="_blank"
              rel="noopener"
              title="Open combined PDF in new tab"
            >
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
      )}

      <div className="inf-issued-list">
        {passes.map((pass, idx) => (
          <div className="inf-issued-card" key={pass.ticketNumber}>
            <div>
              <span className="inf-eyebrow">
                PASS {passes.length > 1 ? `${idx + 1} OF ${passes.length}` : 'NUMBER'}
              </span>
              <strong>{pass.ticketNumber}</strong>
            </div>
            <div className="inf-issued-actions">
              <a
                className="inf-btn-gold"
                style={{ marginTop: 0, width: 'auto', padding: '11px 16px' }}
                href={pass.downloadUrl}
                download={`${pass.ticketNumber}.pdf`}
              >
                <Download size={15} /> {cfg.downloadLabel || 'Download PDF'}
              </a>
              <a
                className="inf-btn-outline"
                style={{ padding: '10px 12px' }}
                href={withInlineParam(pass.downloadUrl)}
                target="_blank"
                rel="noopener"
                title="Open PDF in new tab"
              >
                <ExternalLink size={14} />
              </a>
            </div>
          </div>
        ))}
      </div>

      <button type="button" className="inf-btn-outline" style={{ width: '100%' }} onClick={onClose}>
        {cfg.doneLabel || 'Done · Back to site'}
      </button>

      {statusMessage && <p className="inf-status-msg is-success">{statusMessage}</p>}
    </div>
  )
}
