import type { CSSProperties } from 'react';
import {
  categoryLabel,
  durationLabel,
  money,
  payIfAccept,
  paymentHint,
  placeHint,
  slotDateLabel,
  slotTimeLabel,
  type HomeServiceJob,
} from '../api/technicianApi';

type Props = {
  job: HomeServiceJob;
  invite?: boolean;
  /** Dark field-desk styling (technician home only). */
  pro?: boolean;
};

export function TechnicianJobBrief({ job, invite = false, pro = false }: Props) {
  const duration = durationLabel(job);
  const pct = Number(job.labourCommissionPercent ?? 0);
  const quoteJob = (job.pricingKind || '').toUpperCase() === 'VISIT_THEN_QUOTE';

  if (pro) {
    return (
      <div className="td-brief">
        <div className="td-brief-head">
          <span className="td-brief-kicker">{categoryLabel(job)}</span>
          <span className="td-brief-order">{job.orderNumber}</span>
        </div>
        <strong className="td-brief-work">{job.subJobName}</strong>
        <p className="td-brief-detail">
          {(job.workItems ?? []).filter(Boolean).join(', ') || categoryHint(job)}
        </p>
        <div className="td-brief-facts">
          <FactPro label="Date" value={slotDateLabel(job)} />
          <FactPro label="Arrival" value={slotTimeLabel(job)} />
          <FactPro label="Duration" value={duration || 'See slot'} />
          <FactPro label={invite ? 'Area' : 'Address'} value={placeHint(job, invite)} />
          {!invite && job.contactPhone ? <FactPro label="Phone" value={job.contactPhone} /> : null}
          <FactPro label="Payment" value={paymentHint(job)} />
        </div>
        <div className="td-brief-pay">
          <span>{invite ? 'If you accept, you get' : 'You get'}</span>
          <strong>{payIfAccept(job)}</strong>
          <em>
            Work {money(job.visitOrFixedAmount)} · {pct}% commission {money(job.labourCommissionAmount)}
            {quoteJob ? ' · extra labour after quote' : ''}
          </em>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.wrap}>
      <div style={styles.head}>
        <span style={styles.kicker}>{categoryLabel(job)}</span>
        <span style={styles.order}>{job.orderNumber}</span>
      </div>
      <strong style={styles.work}>{job.subJobName}</strong>
      <p style={styles.workDetail}>
        {(job.workItems ?? []).filter(Boolean).join(', ') || categoryHint(job)}
      </p>

      <div style={styles.facts}>
        <Fact label="Date" value={slotDateLabel(job)} />
        <Fact label="Arrival" value={slotTimeLabel(job)} />
        <Fact label="Duration" value={duration || 'See slot'} />
        <Fact label={invite ? 'Area' : 'Address'} value={placeHint(job, invite)} />
        {!invite && job.contactPhone ? <Fact label="Phone" value={job.contactPhone} /> : null}
        <Fact label="Payment" value={paymentHint(job)} />
      </div>

      <div style={styles.pay}>
        <span style={styles.payKicker}>{invite ? 'If you accept, you get' : 'You get'}</span>
        <strong style={styles.payNet}>{payIfAccept(job)}</strong>
        <span style={styles.payMeta}>
          Work {money(job.visitOrFixedAmount)} · {pct}% commission {money(job.labourCommissionAmount)}
          {quoteJob ? ' · extra labour after quote' : ''}
        </span>
      </div>
    </div>
  );
}

function FactPro({ label, value }: { label: string; value: string }) {
  return (
    <div className="td-brief-fact">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div style={styles.fact}>
      <span style={styles.factLabel}>{label}</span>
      <span style={styles.factValue}>{value}</span>
    </div>
  );
}

function categoryHint(job: HomeServiceJob) {
  const code = (job.subJobCode || '').toUpperCase();
  if (code.startsWith('INSTA_')) return 'Helper for home work';
  if (code === 'PARCEL_WORK') return 'Pickup, drop, or queue';
  if (code === 'SHOP_STAFF') return 'Help in the shop';
  if (code.includes('CHECKUP')) return 'Check-up visit, then quote if repair is needed';
  return categoryLabel(job);
}

const styles: Record<string, CSSProperties> = {
  wrap: { display: 'grid', gap: '0.28rem' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' },
  kicker: {
    fontSize: '0.66rem',
    fontWeight: 900,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#047857',
  },
  order: { fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' },
  work: { fontSize: '1.02rem', fontWeight: 800, lineHeight: 1.25 },
  workDetail: { margin: 0, fontSize: '0.8rem', fontWeight: 650, color: 'var(--text-muted)', lineHeight: 1.35 },
  facts: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.28rem 0.45rem',
    marginTop: '0.1rem',
  },
  fact: { display: 'grid', gap: 1, minWidth: 0 },
  factLabel: {
    fontSize: '0.62rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  factValue: { fontSize: '0.82rem', fontWeight: 800, lineHeight: 1.3 },
  pay: {
    display: 'grid',
    gap: '0.08rem',
    marginTop: '0.12rem',
    padding: '0.45rem 0.55rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, #059669 12%, var(--bg))',
  },
  payKicker: { fontSize: '0.68rem', fontWeight: 800, color: '#047857' },
  payNet: { fontSize: '1.35rem', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1 },
  payMeta: { fontSize: '0.74rem', fontWeight: 650, color: 'var(--text-muted)' },
};
