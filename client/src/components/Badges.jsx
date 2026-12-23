import { ALLOWED_SEVERITIES, ALLOWED_STATUSES } from '../utils/api';

export function StatusBadge({ status }) {
  const safeStatus = ALLOWED_STATUSES.includes(status) ? status : 'Pending';
  let badgeClass = 'badge-pending';
  if (safeStatus === 'In Progress') badgeClass = 'badge-in-progress';
  if (safeStatus === 'Resolved') badgeClass = 'badge-resolved';

  return (
    <span className={`badge ${badgeClass}`}>
      <span className="badge-dot" />
      {safeStatus}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  const safeSev = ALLOWED_SEVERITIES.includes(severity) ? severity : 'Medium';
  return <span className={`sev-badge sev-${safeSev.toLowerCase()}`}>{safeSev}</span>;
}

export function AlertBanner({ alert }) {
  if (!alert || !alert.message) return null;
  const typeClass =
    alert.type === 'success'
      ? 'alert-success'
      : alert.type === 'info'
        ? 'alert-info'
        : 'alert-error';

  return (
    <div className={`alert ${typeClass}`} role="alert">
      {alert.message}
    </div>
  );
}

export function StatusStepper({ status }) {
  const stepIndex = status === 'Resolved' ? 2 : status === 'In Progress' ? 1 : 0;
  const steps = [
    { title: 'Issue Reported', sub: 'Logged & queued (Pending)' },
    { title: 'Team In Progress', sub: 'Inspection & repair active' },
    { title: 'Problem Resolved', sub: 'Verified fixed & closed' },
  ];

  return (
    <div className="status-stepper" aria-label="Complaint tracking progress">
      {steps.map((step, idx) => {
        let cls = '';
        let symbol = String(idx + 1);
        if (idx < stepIndex || (idx === 2 && stepIndex === 2)) {
          cls = 'completed';
          symbol = '✓';
        } else if (idx === stepIndex) {
          cls = 'current';
        }
        return (
          <div key={step.title} className={`step-node ${cls}`}>
            <span className="step-circle">{symbol}</span>
            <div>
              <div className="step-title">{step.title}</div>
              <div className="step-sub">{step.sub}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SpinnerButton({
  loading,
  loadingText = 'Please wait...',
  children,
  className = 'btn btn-primary',
  type = 'button',
  ...props
}) {
  return (
    <button type={type} className={className} disabled={loading || props.disabled} {...props}>
      {loading ? (
        <>
          <span className="spinner" aria-hidden="true" />
          <span>{loadingText}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
