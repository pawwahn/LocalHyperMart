import { useMemo } from 'react';
import type { DriverHireAcceptRechargePlan } from '../api/hireDriversApi';
import './AcceptRechargePlansEditor.css';

function formatInrPerCredit(amountInr: number, acceptCredits: number): string {
  if (!(amountInr > 0 && acceptCredits > 0)) return '';
  const perCredit = amountInr / acceptCredits;
  if (!Number.isFinite(perCredit)) return '';
  return Number.isInteger(perCredit) ? String(perCredit) : perCredit.toFixed(2);
}

export function newAcceptRechargePlanRow(sortOrder: number): DriverHireAcceptRechargePlan {
  return {
    id: crypto.randomUUID(),
    label: '',
    amountInr: 0,
    acceptCredits: 0,
    sortOrder,
    active: true,
  };
}

type Props = {
  plans: DriverHireAcceptRechargePlan[];
  onChange: (next: DriverHireAcceptRechargePlan[]) => void;
  disabled?: boolean;
  readOnly?: boolean;
  caption?: string;
};

export function AcceptRechargePlansEditor({
  plans,
  onChange,
  disabled,
  readOnly,
  caption,
}: Props) {
  const rows = useMemo(
    () => [...plans].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [plans],
  );

  function patchRow(id: string, patch: Partial<DriverHireAcceptRechargePlan>) {
    onChange(plans.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removeRow(id: string) {
    onChange(plans.filter((p) => p.id !== id));
  }

  function addRow() {
    const maxSort = plans.reduce((m, p) => Math.max(m, p.sortOrder ?? 0), 0);
    onChange([...plans, newAcceptRechargePlanRow(maxSort + 1)]);
  }

  return (
    <div className="dh-accept-plans">
      {caption ? <p className="dh-accept-plans__caption">{caption}</p> : null}
      <div className="dh-accept-plans__tableWrap">
        <table className="dh-accept-plans__table">
          <thead>
            <tr>
              <th>Label</th>
              <th>Pay (₹)</th>
              <th>Credits</th>
              <th>₹/credit</th>
              <th>Order</th>
              <th>Active</th>
              {!readOnly ? <th aria-label="Actions" /> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={readOnly ? 6 : 7} className="dh-accept-plans__empty">
                  No plans yet — add a row for drivers to top up.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      className="dh-accept-plans__input"
                      value={row.label ?? ''}
                      placeholder="Starter"
                      disabled={disabled || readOnly}
                      onChange={(e) => patchRow(row.id, { label: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="dh-accept-plans__input dh-accept-plans__input--num"
                      inputMode="decimal"
                      value={row.amountInr > 0 ? String(row.amountInr) : ''}
                      placeholder="300"
                      disabled={disabled || readOnly}
                      onChange={(e) =>
                        patchRow(row.id, { amountInr: Math.max(0, Number(e.target.value) || 0) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      className="dh-accept-plans__input dh-accept-plans__input--num"
                      inputMode="numeric"
                      value={row.acceptCredits > 0 ? String(row.acceptCredits) : ''}
                      placeholder="6"
                      disabled={disabled || readOnly}
                      onChange={(e) =>
                        patchRow(row.id, { acceptCredits: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      className="dh-accept-plans__input dh-accept-plans__input--num dh-accept-plans__input--readonly"
                      readOnly
                      tabIndex={-1}
                      value={formatInrPerCredit(row.amountInr, row.acceptCredits)}
                      aria-label={`₹ per credit for ${row.label || 'plan'}`}
                    />
                  </td>
                  <td>
                    <input
                      className="dh-accept-plans__input dh-accept-plans__input--num"
                      inputMode="numeric"
                      value={String(row.sortOrder ?? 0)}
                      disabled={disabled || readOnly}
                      onChange={(e) =>
                        patchRow(row.id, { sortOrder: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      checked={row.active !== false}
                      disabled={disabled || readOnly}
                      onChange={(e) => patchRow(row.id, { active: e.target.checked })}
                      aria-label={`Active ${row.label || 'plan'}`}
                    />
                  </td>
                  {!readOnly ? (
                    <td>
                      <button
                        type="button"
                        className="dh-accept-plans__remove"
                        disabled={disabled}
                        onClick={() => removeRow(row.id)}
                      >
                        Remove
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {!readOnly ? (
        <button type="button" className="dh-accept-plans__add" disabled={disabled} onClick={addRow}>
          + Add plan
        </button>
      ) : null}
    </div>
  );
}

export function normalizePlansForApi(plans: DriverHireAcceptRechargePlan[]): DriverHireAcceptRechargePlan[] {
  return plans
    .filter((p) => p.amountInr > 0 && p.acceptCredits > 0)
    .map((p, i) => ({
      ...p,
      id: p.id || crypto.randomUUID(),
      sortOrder: p.sortOrder ?? i + 1,
      active: p.active !== false,
      label: (p.label ?? '').trim() || undefined,
    }));
}