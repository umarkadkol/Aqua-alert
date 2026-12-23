import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ALLOWED_STATUSES, apiFetch, formatDate } from '../utils/api';
import {
  AlertBanner,
  SeverityBadge,
  SpinnerButton,
  StatusBadge,
  StatusStepper,
} from '../components/Badges';
import InteractiveMap from '../components/InteractiveMap';

export default function DetailsPage() {
  const { id: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const { refreshAuth } = useAuth();
  const navigate = useNavigate();

  const complaintId = paramId || searchParams.get('id') || '';

  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pageAlert, setPageAlert] = useState(null);

  const [statusValue, setStatusValue] = useState('Pending');
  const [resolutionNote, setResolutionNote] = useState('');
  const [statusAlert, setStatusAlert] = useState(null);
  const [updating, setUpdating] = useState(false);

  const [armedDelete, setArmedDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!armedDelete) return undefined;
    const t = setTimeout(() => setArmedDelete(false), 5000);
    return () => clearTimeout(t);
  }, [armedDelete]);

  useEffect(() => {
    if (!complaintId || !/^\d+$/.test(complaintId)) {
      setPageAlert({ type: 'error', message: 'Missing or invalid complaint ID.' });
      setLoading(false);
      return undefined;
    }

    let active = true;
    (async () => {
      try {
        const data = await apiFetch(`/api/complaints/${encodeURIComponent(complaintId)}`);
        if (!active) return;
        const c = data.complaint;
        setComplaint(c);
        setStatusValue(c.status);
        setResolutionNote(c.resolution_note || '');
        setLoading(false);
      } catch (err) {
        if (!active) return;
        if (err.status === 401) {
          await refreshAuth();
          navigate(`/login?next=${encodeURIComponent(`/details/${complaintId}`)}`);
          return;
        }
        setPageAlert({
          type: 'error',
          message: err.message || 'Unable to load complaint details.',
        });
        setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [complaintId, navigate, refreshAuth]);

  async function handleStatusSubmit(e) {
    e.preventDefault();
    if (!complaint) return;
    setStatusAlert(null);
    setUpdating(true);

    try {
      const result = await apiFetch(
        `/api/complaints/${encodeURIComponent(complaint.complaint_id)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: statusValue,
            resolution_note: resolutionNote.trim(),
          }),
        }
      );

      if (result.complaint) {
        setComplaint(result.complaint);
        setStatusValue(result.complaint.status);
        setResolutionNote(result.complaint.resolution_note || '');
      }
      setStatusAlert({
        type: 'success',
        message: result.message || `Status updated to ${statusValue}.`,
      });
    } catch (err) {
      if (err.status === 401) {
        await refreshAuth();
        navigate(`/login?next=${encodeURIComponent(`/details/${complaint.complaint_id}`)}`);
        return;
      }
      setStatusAlert({
        type: 'error',
        message: err.message || 'Failed to update complaint status.',
      });
    } finally {
      setUpdating(false);
    }
  }

  async function handleDelete() {
    if (!complaint) return;
    setStatusAlert(null);
    if (!armedDelete) {
      setArmedDelete(true);
      setStatusAlert({
        type: 'info',
        message: 'Click "Confirm Delete" again to permanently withdraw this complaint.',
      });
      return;
    }

    setDeleting(true);
    try {
      await apiFetch(`/api/complaints/${encodeURIComponent(complaint.complaint_id)}`, {
        method: 'DELETE',
      });
      navigate('/complaints');
    } catch (err) {
      setStatusAlert({
        type: 'error',
        message: err.message || 'Could not delete complaint.',
      });
      setDeleting(false);
    }
  }

  const hasCoords =
    complaint && complaint.latitude !== null && complaint.longitude !== null;
  const coordsText = hasCoords
    ? `${Number(complaint.latitude).toFixed(5)}, ${Number(complaint.longitude).toFixed(5)}`
    : 'Not pinned';

  return (
    <main className="main-content">
      <div className="container">
        <div className="page-header no-print">
          <div>
            <h1 className="page-title">Complaint Details &amp; Live Progress</h1>
            <p className="page-subtitle">
              Inspect location pin, field photo evidence, resolution timeline, and update repair
              status.
            </p>
          </div>
          <Link to="/complaints" className="btn btn-secondary btn-sm">
            &larr; Back to Complaints
          </Link>
        </div>

        <AlertBanner alert={pageAlert} />

        <div id="complaintDetailsContent">
          {loading ? (
            <div className="card">
              <p style={{ color: 'var(--slate-500)', margin: 0 }}>Loading complaint details...</p>
            </div>
          ) : !complaintId || !/^\d+$/.test(complaintId) ? (
            <div className="card empty-state">
              <h3>Complaint not specified</h3>
              <p>Select a complaint from your tracker to view its details.</p>
              <Link to="/complaints" className="btn btn-primary">
                Back to Complaints
              </Link>
            </div>
          ) : !complaint ? (
            <div className="card empty-state">
              <h3>Unable to Display Complaint</h3>
              <p>{pageAlert?.message || 'This complaint could not be found or accessed.'}</p>
              <Link to="/complaints" className="btn btn-primary">
                Back to Complaints
              </Link>
            </div>
          ) : (
            <div className="details-grid">
              <div className="card">
                <div className="card-header">
                  <div>
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: 'var(--slate-500)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      Complaint #{complaint.complaint_id}
                    </div>
                    <h2 className="card-title" style={{ fontSize: '1.42rem', marginTop: '0.2rem' }}>
                      {complaint.issue_type}
                    </h2>
                  </div>
                  <div
                    id="detailBadgesRow"
                    style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
                  >
                    <SeverityBadge severity={complaint.severity} />
                    <span id="detailStatusBadge">
                      <StatusBadge status={complaint.status} />
                    </span>
                  </div>
                </div>

                <div id="detailStepperHost">
                  <StatusStepper status={complaint.status} />
                </div>

                <div className="detail-meta-grid">
                  <div>
                    <div className="detail-meta-label">Location</div>
                    <div className="detail-meta-value">{complaint.location}</div>
                  </div>
                  <div>
                    <div className="detail-meta-label">Map Coordinates</div>
                    <div className="detail-meta-value">{coordsText}</div>
                  </div>
                  <div>
                    <div className="detail-meta-label">Reported On</div>
                    <div className="detail-meta-value">{formatDate(complaint.created_at)}</div>
                  </div>
                  <div>
                    <div className="detail-meta-label">Last Updated</div>
                    <div className="detail-meta-value" id="detailUpdatedAt">
                      {formatDate(complaint.updated_at || complaint.created_at)}
                    </div>
                  </div>
                </div>

                {complaint.resolution_note && (
                  <div id="resolutionNoteBanner" className="alert alert-info">
                    <div>
                      <strong>Field / Resolution Note:</strong>
                      <div id="resolutionNoteText" style={{ marginTop: '0.2rem' }}>
                        {complaint.resolution_note}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <div className="detail-meta-label">Issue Description</div>
                  <div className="detail-description">{complaint.description}</div>
                </div>

                {hasCoords && (
                  <div style={{ marginBottom: '1.4rem' }}>
                    <div className="detail-meta-label" style={{ marginBottom: '0.45rem' }}>
                      Pinned Issue Location
                    </div>
                    <div className="map-frame">
                      <InteractiveMap
                        id="detailMap"
                        className="map-canvas"
                        style={{ height: '240px' }}
                        center={[Number(complaint.latitude), Number(complaint.longitude)]}
                        zoom={15}
                        markers={[complaint]}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div className="detail-meta-label" style={{ marginBottom: '0.5rem' }}>
                    Photo Evidence
                  </div>
                  {complaint.photo ? (
                    <div className="detail-photo-frame">
                      <img
                        src={complaint.photo}
                        alt={`Photo evidence for complaint #${complaint.complaint_id}`}
                      />
                      <div style={{ marginTop: '0.65rem' }} className="no-print">
                        <a
                          href={complaint.photo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                        >
                          Open Full Image
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="detail-photo-frame"
                      style={{ padding: '1.75rem 1rem', color: 'var(--slate-500)' }}
                    >
                      <p style={{ margin: 0 }}>No photo evidence was attached to this report.</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="card no-print">
                <h3 className="card-title" style={{ marginBottom: '0.4rem' }}>
                  Track &amp; Update Status
                </h3>
                <p style={{ margin: '0 0 1.1rem', fontSize: '0.89rem', color: 'var(--slate-600)' }}>
                  Update resolution stage or record a field inspection note for this complaint.
                </p>

                <AlertBanner alert={statusAlert} />

                <form id="statusUpdateForm" onSubmit={handleStatusSubmit}>
                  <div className="form-group">
                    <label htmlFor="statusSelect" className="form-label">
                      Resolution Stage
                    </label>
                    <select
                      id="statusSelect"
                      className="form-control"
                      value={statusValue}
                      onChange={(e) => setStatusValue(e.target.value)}
                    >
                      {ALLOWED_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="resolutionNoteInput" className="form-label">
                      Progress / Resolution Note (Optional)
                    </label>
                    <textarea
                      id="resolutionNoteInput"
                      className="form-control"
                      style={{ minHeight: '92px' }}
                      maxLength={1000}
                      placeholder="e.g. Crew dispatched to isolate leak, or pressure restored after valve repair."
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                    />
                  </div>

                  <SpinnerButton
                    type="submit"
                    id="updateStatusBtn"
                    loading={updating}
                    loadingText="Updating..."
                    className="btn btn-primary btn-block"
                  >
                    Save Status Update
                  </SpinnerButton>
                </form>

                <hr
                  style={{
                    border: 'none',
                    borderTop: '1px solid var(--slate-200)',
                    margin: '1.25rem 0',
                  }}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <button
                    type="button"
                    id="printReportBtn"
                    className="btn btn-secondary btn-block"
                    onClick={() => window.print()}
                  >
                    Print Summary Report
                  </button>
                  <Link to="/complaints" className="btn btn-secondary btn-block">
                    &larr; Back to All Complaints
                  </Link>
                  <SpinnerButton
                    id="deleteComplaintBtn"
                    loading={deleting}
                    loadingText="Deleting..."
                    className="btn btn-danger-outline btn-block"
                    onClick={handleDelete}
                  >
                    {armedDelete ? 'Click Again to Confirm Delete' : 'Delete This Complaint'}
                  </SpinnerButton>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
