import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/shared/api/http';
import { useAuth } from '@/shared/auth/AuthContext';
import { displayPayeeLabel } from '@/shared/display/displayNames';
import { Banner, Button, ConfirmDialog } from '@/shared/ui';
import { listHubs } from '@/features/hubs/api/hubsApi';
import {
  confirmSubscriptionPayment,
  confirmVendorBillPayment,
  formatMoney,
  listSettlements,
  markSettlementPaid,
  rejectSubscriptionPayment,
  rejectVendorBillPayment,
  type SettlementVm,
} from '@/features/settlements/api/settlementsApi';
import {
  fetchHubPaymentSubmissions,
  rejectHubPaymentSubmission,
  verifyHubPaymentSubmission,
  type HubPaymentSubmission,
} from '@/features/settlements/api/hubPaymentApi';
import { listTowns } from '@/features/towns/api/townsApi';
import { listRegistrationRequests, type VendorRegistrationVm } from '@/features/vendors/api/vendorsApi';
import { listHireDrivers, moderateHireDriver, type HireDriverProfile } from '@/features/driver-hire/api/hireDriversApi';
import { openKycMedia } from '@/features/driver-hire/lib/viewKycMedia';
import {
  HOME_SERVICE_SKILLS,
  listServiceTechnicians,
  moderateServiceTechnician,
  type ServiceTechnicianProfile,
} from '@/features/home-services/api/homeServicesApi';
import { BankPaidOnField } from '@/features/settlements/BankPaidOnField';
import { defaultBankPaidOn, todayIstDate, validateBankPaidOn } from '@/features/settlements/bankPaidOnUtils';

type Kind = 'kyc' | 'tech' | 'confirm' | 'pay' | 'collect' | 'signup';
type Filter = 'all' | Kind;

type InboxItem = {
  id: string;
  kind: Kind;
  who: string;
  role: string;
  title: string;
  amount: number;
  detail: string;
  at?: string | null;
  settlement?: SettlementVm;
  hub?: HubPaymentSubmission;
  signupId?: string;
  driver?: HireDriverProfile;
  technician?: ServiceTechnicianProfile;
  town?: string;
};

type Ask =
  | { type: 'confirm-bill' | 'reject-bill' | 'pay'; item: InboxItem }
  | { type: 'confirm-hub' | 'reject-hub'; item: InboxItem }
  | { type: 'approve-kyc' | 'reject-kyc'; item: InboxItem }
  | { type: 'approve-tech' | 'reject-tech'; item: InboxItem };

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'kyc', label: 'KYC' },
  { id: 'tech', label: 'Technicians' },
  { id: 'confirm', label: 'Confirm or reject' },
  { id: 'pay', label: 'You pay' },
  { id: 'collect', label: 'You collect' },
  { id: 'signup', label: 'New shops' },
];

const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  HOME_SERVICE_SKILLS.map((s) => [s.code, s.label]),
);

function isSubscription(s: SettlementVm): boolean {
  return (s.lines ?? []).some((l) => (l.lineType ?? '').toUpperCase() === 'SUBSCRIPTION');
}

function isFranchise(s: SettlementVm): boolean {
  return (s.lines ?? []).some((l) => (l.lineType ?? '').toUpperCase() === 'FRANCHISE');
}

function whenLabel(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function waitingDays(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 86_400_000);
}

function fromSettlement(s: SettlementVm): InboxItem | null {
  if ((s.status ?? '').toUpperCase() === 'PAID') return null;
  const collection = (s.direction ?? '').toUpperCase() === 'COLLECTION';
  const who = displayPayeeLabel(s.payeeName, s.payeeId, s.payeeType);
  const role = s.payeeType === 'AGENT' ? 'Agent' : s.payeeType === 'HUB' ? 'Hub' : 'Vendor';
  const period = `${s.periodStart} → ${s.periodEnd}`;
  if (collection && s.vendorPaidAt) {
    const plan = isSubscription(s);
    return {
      id: `bill-${s.id}`,
      kind: 'confirm',
      who,
      role,
      title: plan ? 'Subscription payment to confirm' : 'Fee payment to confirm',
      amount: Number(s.netAmount ?? 0),
      detail: `${s.vendorPaymentMethod ?? 'UPI'} · UTR ${s.vendorPaymentReference || '—'} · ${period}`,
      at: s.vendorPaidAt,
      settlement: s,
    };
  }
  if (collection) {
    const plan = isSubscription(s);
    const franchise = isFranchise(s);
    return {
      id: `collect-${s.id}`,
      kind: 'collect',
      who,
      role,
      title: plan
        ? s.billSentAt
          ? 'Subscription bill sent — waiting for payment'
          : 'Subscription bill not sent yet'
        : franchise
          ? 'Hub franchise still to collect'
          : s.billSentAt
            ? 'Fee bill sent — waiting for payment'
            : 'Money to collect — bill not sent',
      amount: Number(s.netAmount ?? 0),
      detail: `${s.serviceInvoiceNumber ? `${s.serviceInvoiceNumber} · ` : ''}${period}`,
      at: s.billSentAt ?? s.createdAt,
      settlement: s,
    };
  }
  return {
    id: `pay-${s.id}`,
    kind: 'pay',
    who,
    role,
    title: role === 'Agent' ? 'Pay delivery agent' : role === 'Hub' ? 'Pay hub' : 'Pay vendor for goods',
    amount: Number(s.netAmount ?? 0),
    detail: period,
    at: s.createdAt ?? s.periodEnd,
    settlement: s,
  };
}

function fromHub(row: HubPaymentSubmission, hubName: string): InboxItem | null {
  if (row.status !== 'PENDING_VERIFICATION') return null;
  const kinds = [...new Set((row.lines ?? []).map((l) => l.lineType))].join(', ') || 'Payment';
  return {
    id: `hub-${row.submissionId}`,
    kind: 'confirm',
    who: hubName,
    role: 'Hub',
    title: 'Hub payment to confirm',
    amount: Number(row.totalAmount ?? 0),
    detail: `${kinds} · UTR ${row.paymentReference || '—'}${row.hubNotes ? ` · “${row.hubNotes}”` : ''}`,
    at: row.submittedAt ?? row.paymentDate,
    hub: row,
  };
}

function scansReady(driver: HireDriverProfile): boolean {
  return Boolean(driver.aadhaarMediaId && driver.drivingLicenseMediaId);
}

function fromKyc(driver: HireDriverProfile, townName: string): InboxItem {
  const ready = scansReady(driver);
  return {
    id: `kyc-${driver.id}`,
    kind: 'kyc',
    who: driver.displayName,
    role: 'Hire driver',
    title: ready ? 'KYC waiting for approval' : 'KYC started — ID photos missing',
    amount: 0,
    detail: [driver.phone, townName, `Aadhaar ${driver.aadhaarMasked}`, `DL ${driver.drivingLicenseNumber}`]
      .filter(Boolean)
      .join(' · '),
    at: driver.updatedAt,
    driver,
  };
}

function fromSignup(r: VendorRegistrationVm): InboxItem {
  return {
    id: `signup-${r.id}`,
    kind: 'signup',
    who: r.shopName || r.businessName,
    role: 'New shop',
    title: 'Registration waiting for approval',
    amount: 0,
    detail: [r.ownerName, r.phone].filter(Boolean).join(' · '),
    at: r.createdAt,
    signupId: r.id,
  };
}

function shortTown(name: string) {
  return name.replace(/\s*\(.*\)\s*$/, '').replace(/,\s*Andhra Pradesh$/i, '').trim() || name;
}

const UPI_LABEL: Record<string, string> = { PAYTM: 'Paytm', GPAY: 'GPay', PHONEPE: 'PhonePe' };

function formatAadhaar(raw?: string | null) {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length !== 12) return raw?.trim() || '';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

function techPayout(row: ServiceTechnicianProfile) {
  const bits: string[] = [];
  if (row.upiPhone) {
    const apps = (row.upiApps ?? []).map((code) => UPI_LABEL[code] ?? code).join(', ');
    bits.push(apps ? `UPI ${row.upiPhone} · ${apps}` : `UPI ${row.upiPhone}`);
  }
  const bank = row.bankAccount || row.bankAccountMasked;
  if (bank) bits.push(row.ifsc ? `Bank ${bank} · ${row.ifsc}` : `Bank ${bank}`);
  return bits.join(' · ');
}

function fromTech(row: ServiceTechnicianProfile, townName: string): InboxItem {
  const skills = (row.skills ?? []).map((code) => SKILL_LABEL[code] ?? code).join(', ');
  const town = shortTown(townName);
  const aadhaar = formatAadhaar(row.aadhaarNumber) || row.aadhaarMasked || '';
  return {
    id: `tech-${row.id}`,
    kind: 'tech',
    who: row.displayName,
    role: 'Technician',
    title: 'Application waiting for approval',
    amount: 0,
    detail: [row.phone, town, skills, aadhaar, techPayout(row), row.addressText].filter(Boolean).join(' · '),
    at: row.updatedAt,
    technician: row,
    town,
  };
}

function TechDetail({ item }: { item: InboxItem }) {
  const row = item.technician;
  const skills = (row?.skills ?? []).map((code) => SKILL_LABEL[code] ?? code).join(', ');
  const aadhaar = formatAadhaar(row?.aadhaarNumber) || row?.aadhaarMasked || '—';
  const payout = row ? techPayout(row) : '';
  return (
    <div style={styles.techFacts}>
      <span>
        {row?.phone ? <span>{row.phone}</span> : null}
        {row?.phone && item.town ? <span> · </span> : null}
        {item.town ? <strong style={styles.town}>{item.town}</strong> : null}
        {skills ? <span>{`${row?.phone || item.town ? ' · ' : ''}${skills}`}</span> : null}
      </span>
      <span>
        Aadhaar <strong>{aadhaar}</strong>
        {row?.appliedVia === 'SELF' ? ' · Self-applied' : row?.appliedVia ? ' · Admin registered' : ''}
      </span>
      {payout ? <span>{payout}</span> : <span>No payout details</span>}
      {row?.addressText ? <span>{row.addressText}</span> : null}
    </div>
  );
}

export function OpsInbox({ refreshTick = 0 }: { refreshTick?: number }) {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState('');
  const [confirmBankPaidOn, setConfirmBankPaidOn] = useState('');
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const open = (payeeType: string, status: string) =>
        listSettlements(token, { payeeType, status }).catch(() => [] as SettlementVm[]);
      const [vendor, hubSettlements, agent, towns, hubs, signups, pendingDrivers, technicians] = await Promise.all([
        Promise.all([open('VENDOR', 'DRAFT'), open('VENDOR', 'FINALIZED')]).then((parts) => parts.flat()),
        Promise.all([open('HUB', 'DRAFT'), open('HUB', 'FINALIZED')]).then((parts) => parts.flat()),
        Promise.all([open('AGENT', 'DRAFT'), open('AGENT', 'FINALIZED')]).then((parts) => parts.flat()),
        listTowns(token),
        listHubs(token).catch(() => []),
        listRegistrationRequests(token, 'PENDING').catch(() => []),
        listHireDrivers(token, undefined, 'PENDING').catch(() => [] as HireDriverProfile[]),
        listServiceTechnicians(token).catch(() => [] as ServiceTechnicianProfile[]),
      ]);
      const hubName = new Map(hubs.map((h) => [h.hubId, h.name]));
      const townName = new Map(towns.map((t) => [t.id, t.displayName]));
      const submissions = (
        await Promise.all(
          towns.map((t) => fetchHubPaymentSubmissions(token, t.id).catch(() => [] as HubPaymentSubmission[])),
        )
      ).flat();
      const next: InboxItem[] = [];
      for (const s of [...vendor, ...hubSettlements, ...agent]) {
        const row = fromSettlement(s);
        if (row) {
          if (s.payeeType === 'HUB' && hubName.has(s.payeeId)) {
            row.who = hubName.get(s.payeeId) || row.who;
          }
          next.push(row);
        }
      }
      for (const row of submissions) {
        const item = fromHub(row, hubName.get(row.hubId) || 'Delivery hub');
        if (item) next.push(item);
      }
      for (const r of signups) next.push(fromSignup(r));
      for (const driver of pendingDrivers) {
        if (driver.approvalStatus !== 'PENDING') continue;
        next.push(fromKyc(driver, townName.get(driver.townId) || 'Unknown town'));
      }
      for (const tech of technicians) {
        if (tech.approvalStatus !== 'PENDING') continue;
        next.push(fromTech(tech, townName.get(tech.townId) || 'Unknown town'));
      }
      next.sort((a, b) => {
        const rank = (k: Kind) =>
          k === 'kyc' || k === 'tech' ? 0 : k === 'confirm' ? 1 : k === 'pay' ? 2 : k === 'collect' ? 3 : 4;
        const byKind = rank(a.kind) - rank(b.kind);
        if (byKind !== 0) return byKind;
        if (a.kind === 'kyc' && b.kind === 'kyc') {
          const ready = (item: InboxItem) => (item.driver && scansReady(item.driver) ? 0 : 1);
          const byReady = ready(a) - ready(b);
          if (byReady !== 0) return byReady;
        }
        return (a.at ?? '').localeCompare(b.at ?? '');
      });
      setItems(next);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load pending work');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const counts = useMemo(() => {
    const sum = (kind: Kind) => items.filter((i) => i.kind === kind).reduce((n, i) => n + i.amount, 0);
    const n = (kind: Kind) => items.filter((i) => i.kind === kind).length;
    return {
      confirm: n('confirm'),
      pay: n('pay'),
      payAmount: sum('pay'),
      collect: n('collect'),
      collectAmount: sum('collect'),
      signup: n('signup'),
      kyc: n('kyc'),
      kycReady: items.filter((i) => i.kind === 'kyc' && i.driver && scansReady(i.driver)).length,
      tech: n('tech'),
    };
  }, [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (filter !== 'all' && i.kind !== filter) return false;
      if (!q) return true;
      return `${i.who} ${i.title} ${i.detail} ${i.role} ${i.town ?? ''}`.toLowerCase().includes(q);
    });
  }, [items, filter, query]);

  const showAmount = visible.some((i) => i.kind === 'confirm' || i.kind === 'pay' || i.kind === 'collect');

  function openAsk(next: Ask) {
    setReason('');
    setPayMethod('UPI');
    setPayRef('');
    if (next.type === 'confirm-bill' && next.item.settlement) {
      const s = next.item.settlement;
      setConfirmBankPaidOn(
        defaultBankPaidOn({ bankPaidOn: s.bankPaidOn, vendorPaidAt: s.vendorPaidAt, paidAt: s.paidAt }),
      );
    } else {
      setConfirmBankPaidOn('');
    }
    setAsk(next);
  }

  async function notReceivedFromInbox() {
    if (!ask || ask.type !== 'confirm-bill' || !ask.item.settlement || !token) return;
    const why = reason.trim();
    if (!why) {
      setError('Write a comment for the vendor before rejecting.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const s = ask.item.settlement;
      if (isSubscription(s)) await rejectSubscriptionPayment(token, s.id, why);
      else await rejectVendorBillPayment(token, s.id, why);
      setAsk(null);
      setReason('');
      setConfirmBankPaidOn('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not reject payment');
    } finally {
      setBusy(false);
    }
  }

  async function runAsk() {
    if (!ask || !token) return;
    setBusy(true);
    setError(null);
    try {
      if (ask.type === 'confirm-bill' && ask.item.settlement) {
        const s = ask.item.settlement;
        const bankErr = validateBankPaidOn(confirmBankPaidOn);
        if (bankErr) {
          setError(bankErr);
          setBusy(false);
          return;
        }
        const bankBody = {
          bankPaidOn: confirmBankPaidOn.trim(),
          payoutMethod: s.vendorPaymentMethod ?? undefined,
          transactionReference: s.vendorPaymentReference ?? undefined,
        };
        if (isSubscription(s)) await confirmSubscriptionPayment(token, s.id, bankBody);
        else await confirmVendorBillPayment(token, s.id, bankBody);
      } else if (ask.type === 'reject-bill' && ask.item.settlement) {
        const why = reason.trim();
        if (!why) {
          setError('Write why you are rejecting, so they know what to fix.');
          setBusy(false);
          return;
        }
        const s = ask.item.settlement;
        if (isSubscription(s)) await rejectSubscriptionPayment(token, s.id, why);
        else await rejectVendorBillPayment(token, s.id, why);
      } else if (ask.type === 'confirm-hub' && ask.item.hub) {
        await verifyHubPaymentSubmission(token, ask.item.hub.submissionId);
      } else if (ask.type === 'reject-hub' && ask.item.hub) {
        const why = reason.trim();
        if (!why) {
          setError('Write why you are rejecting, so the hub knows what to fix.');
          setBusy(false);
          return;
        }
        await rejectHubPaymentSubmission(token, ask.item.hub.submissionId, why);
      } else if (ask.type === 'pay' && ask.item.settlement) {
        const ref = payRef.trim();
        if (!ref) {
          setError('Enter the UTR or reference from your bank.');
          setBusy(false);
          return;
        }
        await markSettlementPaid(token, ask.item.settlement.id, {
          payoutMethod: payMethod,
          transactionReference: ref,
        });
      } else if (ask.type === 'approve-kyc' && ask.item.driver) {
        const driver = ask.item.driver;
        if (!scansReady(driver)) {
          setError('Both ID scans must be uploaded before approval.');
          setBusy(false);
          return;
        }
        await moderateHireDriver(token, driver.id, true);
      } else if (ask.type === 'reject-kyc' && ask.item.driver) {
        const why = reason.trim();
        if (!why) {
          setError('Write why you are rejecting, so the driver knows what to fix.');
          setBusy(false);
          return;
        }
        await moderateHireDriver(token, ask.item.driver.id, false, why);
      } else if (ask.type === 'approve-tech' && ask.item.technician) {
        await moderateServiceTechnician(token, ask.item.technician.id, 'APPROVED');
      } else if (ask.type === 'reject-tech' && ask.item.technician) {
        const why = reason.trim();
        if (!why) {
          setError('Write why you are rejecting, so the technician knows what to fix.');
          setBusy(false);
          return;
        }
        await moderateServiceTechnician(token, ask.item.technician.id, 'REJECTED', why);
      }
      setAsk(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const shown = visible.slice(0, 80);

  return (
    <section style={styles.wrap}>
      <div style={styles.head}>
        <div>
          <h2 style={styles.title}>Pending work</h2>
          <p style={styles.sub}>
            Payments, new shops, driver KYC, and technician applications. Approve or reject here so nobody is left waiting.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
          {loading ? 'Loading…' : 'Refresh'}
        </Button>
      </div>

      {error ? <Banner tone="danger">{error}</Banner> : null}

      <div style={styles.stats}>
        <Stat
          label="Driver KYC"
          value={String(counts.kyc)}
          hint={counts.kycReady === counts.kyc ? 'Approve or reject' : `${counts.kycReady} with ID photos`}
          hot={counts.kyc > 0}
          onClick={() => setFilter('kyc')}
        />
        <Stat
          label="Technicians"
          value={String(counts.tech)}
          hint="Approve or reject"
          hot={counts.tech > 0}
          onClick={() => setFilter('tech')}
        />
        <Stat label="Confirm or reject" value={String(counts.confirm)} hint="They already paid" hot={counts.confirm > 0} onClick={() => setFilter('confirm')} />
        <Stat label="You pay" value={formatMoney(counts.payAmount)} hint={`${counts.pay} open payout${counts.pay === 1 ? '' : 's'}`} onClick={() => setFilter('pay')} />
        <Stat label="You collect" value={formatMoney(counts.collectAmount)} hint={`${counts.collect} still unpaid`} onClick={() => setFilter('collect')} />
        <Stat label="New shops" value={String(counts.signup)} hint="Waiting for approval" onClick={() => setFilter('signup')} />
      </div>

      <div style={styles.tools}>
        <div style={styles.filters} role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              style={filter === f.id ? styles.chipOn : styles.chip}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          style={styles.search}
          value={query}
          placeholder="Find a shop, hub, agent, driver, or technician"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {loading && items.length === 0 ? (
        <p style={styles.muted}>Loading pending work…</p>
      ) : shown.length === 0 ? (
        <p style={styles.empty}>
          {query.trim()
            ? 'Nothing matches that search.'
            : filter === 'kyc'
              ? 'No driver KYC is waiting. Pending hire drivers show up here so you can approve or reject them.'
              : filter === 'tech'
                ? 'No technician applications are waiting. Pending technicians show up here so you can approve or reject them.'
                : 'Nothing is waiting. This list is driver KYC, technician applications, every payment someone already started, every open payout, and every bill already sent.'}
        </p>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Waiting</th>
                <th style={styles.th}>Who</th>
                <th style={styles.th}>What</th>
                {showAmount ? <th style={{ ...styles.th, textAlign: 'right' }}>Amount</th> : null}
                <th style={styles.th} />
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => {
                const days = waitingDays(item.at);
                const lateAfter = item.kind === 'kyc' || item.kind === 'tech' ? 1 : 2;
                return (
                  <tr key={item.id}>
                    <td style={styles.td}>
                      <div>{whenLabel(item.at)}</div>
                      {days >= lateAfter ? <div style={styles.late}>{days} day{days === 1 ? '' : 's'}</div> : null}
                    </td>
                    <td style={styles.td}>
                      <strong>{item.who}</strong>
                      <div style={styles.meta}>{item.role}</div>
                    </td>
                    <td style={styles.td}>
                      <div>{item.title}</div>
                      <div style={styles.meta}>
                        {item.kind === 'tech' ? <TechDetail item={item} /> : item.detail}
                      </div>
                      {item.kind === 'kyc' && item.driver ? (
                        <KycDocs token={token} driver={item.driver} />
                      ) : null}
                    </td>
                    {showAmount ? (
                      <td style={{ ...styles.td, textAlign: 'right', fontWeight: 800 }}>
                        {item.kind === 'signup' || item.kind === 'kyc' || item.kind === 'tech' ? '—' : formatMoney(item.amount)}
                      </td>
                    ) : null}
                    <td style={styles.tdActions}>
                      {item.kind === 'confirm' && item.settlement ? (
                        <>
                          <Button size="sm" disabled={busy} onClick={() => openAsk({ type: 'confirm-bill', item })}>
                            Confirm or reject
                          </Button>
                        </>
                      ) : null}
                      {item.kind === 'confirm' && item.hub ? (
                        <>
                          <Button size="sm" disabled={busy} onClick={() => openAsk({ type: 'confirm-hub', item })}>
                            Confirm
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => openAsk({ type: 'reject-hub', item })}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {item.kind === 'pay' ? (
                        <Button size="sm" disabled={busy} onClick={() => openAsk({ type: 'pay', item })}>
                          Record payment
                        </Button>
                      ) : null}
                      {item.kind === 'signup' ? (
                        <Link to="/vendors" style={styles.linkBtn}>
                          Review
                        </Link>
                      ) : null}
                      {item.kind === 'kyc' && item.driver ? (
                        <>
                          <Button
                            size="sm"
                            disabled={busy || !scansReady(item.driver)}
                            title={scansReady(item.driver) ? 'Approve driver' : 'Wait for both ID scans'}
                            onClick={() => openAsk({ type: 'approve-kyc', item })}
                          >
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" disabled={busy} onClick={() => openAsk({ type: 'reject-kyc', item })}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {item.kind === 'tech' && item.technician ? (
                        <>
                          <Button size="sm" disabled={busy} onClick={() => openAsk({ type: 'approve-tech', item })}>
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" disabled={busy} onClick={() => openAsk({ type: 'reject-tech', item })}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {item.kind === 'collect' ? <span style={styles.meta}>Waiting on them</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {visible.length > shown.length ? (
        <p style={styles.muted}>Showing {shown.length} of {visible.length}. Search to narrow the list.</p>
      ) : null}

      <ConfirmDialog
        open={ask != null}
        danger={
          ask?.type === 'reject-bill' ||
          ask?.type === 'reject-hub' ||
          ask?.type === 'reject-kyc' ||
          ask?.type === 'reject-tech'
        }
        busy={busy}
        title={
          ask?.type === 'pay'
            ? 'Record payment'
            : ask?.type === 'approve-kyc'
              ? 'Approve this driver?'
              : ask?.type === 'reject-kyc'
                ? 'Reject this driver'
                : ask?.type === 'approve-tech'
                  ? 'Approve this technician?'
                  : ask?.type === 'reject-tech'
                    ? 'Reject this technician'
                    : ask?.type === 'reject-bill' || ask?.type === 'reject-hub'
                  ? 'Reject this payment'
                  : ask?.type === 'confirm-bill'
                    ? 'Confirm payment received?'
                    : 'Confirm money received'
        }
        confirmLabel={
          ask?.type === 'pay'
            ? payRef.trim()
              ? 'Mark paid'
              : 'Enter UTR'
            : ask?.type === 'approve-kyc' || ask?.type === 'approve-tech'
              ? 'Approve'
              : ask?.type === 'confirm-bill'
                ? 'Yes, received'
                : ask?.type?.startsWith('reject')
                  ? 'Reject'
                  : 'Confirm'
        }
        cancelLabel="Cancel"
        description={
          ask ? (
            <div style={styles.dialog}>
              <strong>{ask.item.who}</strong>
              <div>
                {ask.item.title}
                {ask.item.kind === 'signup' || ask.item.kind === 'kyc' || ask.item.kind === 'tech'
                  ? ''
                  : ` · ${formatMoney(ask.item.amount)}`}
              </div>
              <div style={styles.meta}>
                {ask.item.kind === 'tech' ? <TechDetail item={ask.item} /> : ask.item.detail}
              </div>
              {(ask.type === 'approve-kyc' || ask.type === 'reject-kyc') && ask.item.driver ? (
                <KycDocs token={token} driver={ask.item.driver} />
              ) : null}
              {ask.type === 'confirm-bill' ? (
                <>
                  <BankPaidOnField
                    value={confirmBankPaidOn}
                    max={todayIstDate()}
                    onChange={setConfirmBankPaidOn}
                  />
                  <label style={styles.field}>
                    Comment for vendor
                    <textarea
                      style={styles.textarea}
                      value={reason}
                      maxLength={500}
                      rows={2}
                      placeholder="Required for Not received — what should they check or fix?"
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <p style={styles.meta}>
                    Not received sends this comment; the vendor can update payment details and resubmit.
                  </p>
                </>
              ) : null}
              {ask.type === 'reject-bill' || ask.type === 'reject-hub' || ask.type === 'reject-kyc' || ask.type === 'reject-tech' ? (
                <label style={styles.field}>
                  Reason they will see
                  <input style={styles.input} value={reason} maxLength={500} autoFocus onChange={(e) => setReason(e.target.value)} />
                </label>
              ) : null}
              {ask.type === 'pay' ? (
                <div style={styles.payRow}>
                  <label style={styles.field}>
                    Mode
                    <select style={styles.input} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank transfer</option>
                      <option value="CASH">Cash</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </label>
                  <label style={styles.field}>
                    UTR / reference
                    <input
                      style={styles.input}
                      value={payRef}
                      maxLength={128}
                      autoFocus
                      placeholder="e.g. 427812345678"
                      onChange={(e) => setPayRef(e.target.value)}
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ) : null
        }
        confirmDisabled={ask?.type === 'confirm-bill' && !confirmBankPaidOn.trim()}
        extraLabel={ask?.type === 'confirm-bill' ? 'Not received' : undefined}
        extraDisabled={ask?.type === 'confirm-bill' ? !reason.trim() : undefined}
        onExtra={ask?.type === 'confirm-bill' ? () => void notReceivedFromInbox() : undefined}
        onConfirm={() => void runAsk()}
        onClose={() => {
          if (!busy) {
            setAsk(null);
            setConfirmBankPaidOn('');
          }
        }}
      />
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  hot,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  hot?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} style={hot ? styles.statHot : styles.stat}>
      <span style={styles.statLabel}>{label}</span>
      <strong style={styles.statValue}>{value}</strong>
      <span style={styles.meta}>{hint}</span>
    </button>
  );
}

function KycDocs({ token, driver }: { token: string; driver: HireDriverProfile }) {
  return (
    <div style={styles.docLinks}>
      <DocLink token={token} mediaId={driver.aadhaarMediaId} label="Aadhaar scan" />
      <DocLink token={token} mediaId={driver.drivingLicenseMediaId} label="DL scan" />
    </div>
  );
}

function DocLink({ token, mediaId, label }: { token: string; mediaId?: string | null; label: string }) {
  if (!mediaId) return <span style={styles.meta}>{label} missing</span>;
  return (
    <button
      type="button"
      style={styles.textBtn}
      onClick={() =>
        void openKycMedia(token, mediaId).catch((e: unknown) =>
          alert(e instanceof Error ? e.message : 'Could not load document'),
        )
      }
    >
      {label}
    </button>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: { display: 'grid', gap: '0.55rem' },
  head: { display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start' },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800 },
  sub: { margin: '0.15rem 0 0', color: 'var(--text-muted)', fontSize: '0.82rem', maxWidth: '40rem' },
  stats: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(9rem, 1fr))', gap: '0.4rem' },
  stat: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.4rem 0.55rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    textAlign: 'left',
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    width: '100%',
  },
  statHot: {
    display: 'grid',
    gap: '0.05rem',
    padding: '0.4rem 0.55rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid #c4b5fd',
    background: '#f5f3ff',
    textAlign: 'left',
    font: 'inherit',
    color: 'inherit',
    cursor: 'pointer',
    width: '100%',
  },
  statLabel: { fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' },
  statValue: { fontSize: '1.05rem', fontVariantNumeric: 'tabular-nums' },
  tools: { display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center', justifyContent: 'space-between' },
  filters: { display: 'flex', flexWrap: 'wrap', gap: '0.3rem' },
  chip: {
    border: '1px solid var(--border)',
    borderRadius: 999,
    padding: '0.28rem 0.6rem',
    background: 'transparent',
    cursor: 'pointer',
    fontWeight: 700,
    fontSize: '0.78rem',
  },
  chipOn: {
    border: '1px solid var(--accent)',
    borderRadius: 999,
    padding: '0.28rem 0.6rem',
    background: 'var(--accent-soft)',
    cursor: 'pointer',
    fontWeight: 800,
    fontSize: '0.78rem',
  },
  search: {
    border: '1px solid var(--border)',
    borderRadius: 8,
    padding: '0.35rem 0.55rem',
    minWidth: '14rem',
    font: 'inherit',
  },
  tableWrap: { overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg-elevated)' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' },
  th: {
    textAlign: 'left',
    padding: '0.4rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 800,
    whiteSpace: 'nowrap',
  },
  td: { padding: '0.4rem 0.55rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' },
  tdActions: {
    padding: '0.35rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    textAlign: 'right',
  },
  meta: { color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 600, marginTop: '0.1rem' },
  town: { color: '#1d4ed8', fontWeight: 800 },
  techFacts: { display: 'grid', gap: '0.08rem' },
  late: { color: '#9a3412', fontSize: '0.72rem', fontWeight: 800 },
  muted: { margin: 0, color: 'var(--text-muted)', fontSize: '0.82rem' },
  empty: { margin: 0, padding: '0.8rem', color: 'var(--text-muted)' },
  linkBtn: { fontWeight: 800, fontSize: '0.82rem', color: 'var(--accent-hover, var(--accent))' },
  docLinks: { display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.15rem' },
  textBtn: {
    border: 'none',
    background: 'transparent',
    padding: 0,
    font: 'inherit',
    fontSize: '0.75rem',
    fontWeight: 800,
    color: 'var(--accent)',
    cursor: 'pointer',
  },
  dialog: { display: 'grid', gap: '0.35rem', minWidth: '16rem' },
  field: { display: 'grid', gap: '0.2rem', fontSize: '0.78rem', fontWeight: 700 },
  input: { border: '1px solid var(--border)', borderRadius: 8, padding: '0.4rem 0.5rem', font: 'inherit' },
  textarea: {
    border: '1px solid var(--border)',
    borderRadius: 8,
    padding: '0.4rem 0.5rem',
    font: 'inherit',
    minHeight: 52,
    resize: 'vertical',
  },
  payRow: { display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '0.45rem' },
};
