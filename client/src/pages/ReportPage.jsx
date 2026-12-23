import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ALLOWED_SEVERITIES, ISSUE_CATEGORIES, apiFetch } from '../utils/api';
import { AlertBanner, SpinnerButton } from '../components/Badges';
import InteractiveMap from '../components/InteractiveMap';

export default function ReportPage() {
  const { refreshAuth } = useAuth();
  const navigate = useNavigate();

  const mapRef = useRef(null);
  const photoInputRef = useRef(null);
  const locationValueRef = useRef('');

  const [issueType, setIssueType] = useState('');
  const [severity, setSeverity] = useState('Medium');
  const [locationText, setLocationText] = useState('');
  const [coords, setCoords] = useState({ lat: '', lng: '' });
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [photoMeta, setPhotoMeta] = useState('');
  const [alert, setAlert] = useState(null);

  const [locatingGps, setLocatingGps] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  locationValueRef.current = locationText;

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const handleMapPick = useCallback(async (lat, lng) => {
    const fLat = Number(lat).toFixed(6);
    const fLng = Number(lng).toFixed(6);
    setCoords({ lat: fLat, lng: fLng });

    if (locationValueRef.current.trim().length === 0) {
      try {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
            lat
          )}&lon=${encodeURIComponent(lng)}`
        );
        if (!resp.ok) return;
        const geo = await resp.json();
        if (geo && geo.display_name && locationValueRef.current.trim().length === 0) {
          setLocationText(geo.display_name.slice(0, 240));
        }
      } catch {
        // Optional reverse lookup; fail silently offline
      }
    }
  }, []);

  function handleClearPin() {
    mapRef.current?.clearPin();
    setCoords({ lat: '', lng: '' });
  }

  function handleLocateMe() {
    setAlert(null);
    if (!navigator.geolocation) {
      setAlert({
        type: 'error',
        message:
          'Geolocation is not supported by your browser. Please click the map or enter your address.',
      });
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        const { latitude, longitude } = pos.coords;
        if (mapRef.current) {
          mapRef.current.setPin(latitude, longitude, true);
        } else {
          setCoords({ lat: latitude.toFixed(6), lng: longitude.toFixed(6) });
        }
        if (!locationValueRef.current.trim()) {
          setLocationText(`GPS Location (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`);
        }
      },
      (geoErr) => {
        setLocatingGps(false);
        setAlert({
          type: 'error',
          message: `Could not detect GPS location (${geoErr.message}). You can still click directly on the map or type the location.`,
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleGeocodeAddress() {
    setAlert(null);
    const query = locationText.trim();
    if (query.length < 3) {
      setAlert({
        type: 'error',
        message: 'Type a street, neighborhood, or landmark first, then click Find on Map.',
      });
      return;
    }

    setSearchingAddress(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(
          query
        )}`
      );
      const results = await resp.json();
      if (Array.isArray(results) && results.length > 0) {
        const hit = results[0];
        if (mapRef.current) {
          mapRef.current.setPin(Number(hit.lat), Number(hit.lon), true);
        } else {
          setCoords({ lat: Number(hit.lat).toFixed(6), lng: Number(hit.lon).toFixed(6) });
        }
      } else {
        setAlert({
          type: 'info',
          message: 'Address not found on map. Click directly on the map to drop a pin.',
        });
      }
    } catch {
      setAlert({
        type: 'info',
        message: 'Map lookup is unavailable offline. Click directly on the map to drop a pin.',
      });
    } finally {
      setSearchingAddress(false);
    }
  }

  function clearPhotoSelection() {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(null);
    setPhotoPreviewUrl('');
    setPhotoMeta('');
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  }

  function handlePhotoChange(e) {
    setAlert(null);
    const file = e.target.files?.[0];
    if (!file) {
      clearPhotoSelection();
      return;
    }

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png'];
    const extValid = /\.(jpe?g|png)$/i.test(file.name);
    if (!validTypes.includes(file.type.toLowerCase()) || !extValid) {
      setAlert({
        type: 'error',
        message: 'Please choose a valid JPG, JPEG, or PNG image file.',
      });
      clearPhotoSelection();
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAlert({ type: 'error', message: 'Photo size must not exceed 5MB.' });
      clearPhotoSelection();
      return;
    }

    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    const objUrl = URL.createObjectURL(file);
    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${(file.size / 1024).toFixed(1)} KB`;

    setPhotoFile(file);
    setPhotoPreviewUrl(objUrl);
    setPhotoMeta(`${file.name} (${sizeLabel})`);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setAlert(null);

    const trimmedLoc = locationText.trim();
    const trimmedDesc = description.trim();

    if (!ISSUE_CATEGORIES.includes(issueType)) {
      setAlert({ type: 'error', message: 'Please select a valid water issue category.' });
      return;
    }
    if (trimmedLoc.length < 3) {
      setAlert({
        type: 'error',
        message: 'Please provide a clear location (at least 3 characters).',
      });
      return;
    }
    if (trimmedDesc.length < 5) {
      setAlert({
        type: 'error',
        message: 'Please describe the issue (at least 5 characters).',
      });
      return;
    }

    const formData = new FormData();
    formData.append('issue_type', issueType);
    formData.append('severity', severity);
    formData.append('location', trimmedLoc);
    formData.append('description', trimmedDesc);
    if (coords.lat && coords.lng) {
      formData.append('latitude', coords.lat);
      formData.append('longitude', coords.lng);
    }
    if (photoFile) {
      formData.append('photo', photoFile);
    }

    setSubmitting(true);
    try {
      const data = await apiFetch('/api/complaints', {
        method: 'POST',
        body: formData,
      });

      setAlert({
        type: 'success',
        message: data.message || 'Issue reported successfully! Redirecting to your tracker...',
      });
      clearPhotoSelection();
      setIssueType('');
      setSeverity('Medium');
      setLocationText('');
      setDescription('');
      handleClearPin();
      setTimeout(() => {
        navigate('/complaints');
      }, 750);
    } catch (err) {
      if (err.status === 401) {
        await refreshAuth();
        navigate('/login?next=/report');
        return;
      }
      setAlert({
        type: 'error',
        message: err.message || 'Failed to submit complaint. Please try again.',
      });
      setSubmitting(false);
    }
  }

  return (
    <main className="main-content">
      <div className="container" style={{ maxWidth: '860px' }}>
        <div className="page-header">
          <div>
            <h1 className="page-title">Locate &amp; Report a Water Issue</h1>
            <p className="page-subtitle">
              Pin the exact problem location on the map, set urgency, and attach photo evidence.
            </p>
          </div>
          <Link to="/dashboard" className="btn btn-secondary btn-sm">
            &larr; Back to Dashboard
          </Link>
        </div>

        <section className="card">
          <AlertBanner alert={alert} />

          <form id="reportForm" onSubmit={handleSubmit} encType="multipart/form-data" noValidate>
            <div className="form-group">
              <label htmlFor="issue_type" className="form-label">
                Water Issue Category *
              </label>
              <select
                id="issue_type"
                name="issue_type"
                className="form-control"
                value={issueType}
                onChange={(e) => setIssueType(e.target.value)}
                required
              >
                <option value="">Select a water issue category...</option>
                {ISSUE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <span className="form-label">Urgency / Severity Level *</span>
              <div className="severity-pill-group">
                {ALLOWED_SEVERITIES.map((level) => (
                  <label key={level} className="severity-option">
                    <input
                      type="radio"
                      name="severity"
                      value={level}
                      checked={severity === level}
                      onChange={() => setSeverity(level)}
                    />
                    <span>{level}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="location" className="form-label">
                Street Address / Landmark *
              </label>
              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  id="location"
                  name="location"
                  className="form-control"
                  style={{ flex: 1, minWidth: '220px' }}
                  placeholder="e.g. Oak Street & 5th Avenue, near Green Park Gate"
                  maxLength={255}
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                  required
                />
                <SpinnerButton
                  id="geocodeBtn"
                  loading={searchingAddress}
                  loadingText="Searching..."
                  className="btn btn-secondary"
                  onClick={handleGeocodeAddress}
                >
                  Find on Map
                </SpinnerButton>
                <SpinnerButton
                  id="locateMeBtn"
                  loading={locatingGps}
                  loadingText="Locating..."
                  className="btn btn-teal"
                  onClick={handleLocateMe}
                >
                  Use My GPS
                </SpinnerButton>
              </div>
              <span className="form-hint">
                Type an address and click &quot;Find on Map&quot;, click &quot;Use My GPS&quot;, or
                click directly on the map below.
              </span>
            </div>

            <div className="form-group">
              <span className="form-label">Pin Exact Problem Location on Map</span>
              <div className="map-frame">
                <div className="map-toolbar">
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--ocean-900)' }}>
                    Click anywhere on the map to drop or move the location marker
                  </span>
                  <button
                    type="button"
                    id="clearPinBtn"
                    className="btn btn-ghost btn-sm"
                    onClick={handleClearPin}
                  >
                    Clear Pin
                  </button>
                </div>
                <InteractiveMap
                  ref={mapRef}
                  id="reportMap"
                  className="map-canvas"
                  picker
                  onPick={handleMapPick}
                />
                <div className="map-coords-bar">
                  <span id="coordsDisplay">
                    {coords.lat && coords.lng
                      ? `Pinned Coordinates: ${coords.lat}, ${coords.lng}`
                      : 'No map pin placed yet (optional — click the map or use GPS)'}
                  </span>
                </div>
              </div>
            </div>

            <div className="form-group">
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <label
                  htmlFor="description"
                  className="form-label"
                  style={{ marginBottom: '0.42rem' }}
                >
                  Issue Description *
                </label>
                <span id="descriptionCharCount" className="form-hint" style={{ margin: 0 }}>
                  {description.length} / 5000
                </span>
              </div>
              <textarea
                id="description"
                name="description"
                className="form-control"
                placeholder="Describe the leak size, water pressure drop, overflow duration, or affected area..."
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="photo" className="form-label">
                Photo Evidence (Optional)
              </label>
              <div className="upload-zone">
                <div style={{ fontWeight: 600, color: 'var(--ocean-900)' }}>
                  Upload a photo of the water issue
                </div>
                <div className="form-hint" style={{ marginTop: '0.2rem' }}>
                  Accepted formats: JPG, JPEG, PNG (Max 5MB)
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  id="photo"
                  name="photo"
                  className="upload-input"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  onChange={handlePhotoChange}
                />
              </div>

              {photoPreviewUrl && (
                <div id="photoPreviewBox" className="upload-preview-box">
                  <img
                    id="photoPreviewImg"
                    src={photoPreviewUrl}
                    className="upload-preview-img"
                    alt="Selected issue preview"
                  />
                  <div className="upload-preview-meta">
                    <span id="photoPreviewMeta">{photoMeta}</span>
                    <button
                      type="button"
                      id="removePhotoBtn"
                      className="btn btn-secondary btn-sm"
                      onClick={clearPhotoSelection}
                    >
                      Remove Photo
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', marginTop: '1.5rem' }}>
              <SpinnerButton
                type="submit"
                id="reportSubmitBtn"
                loading={submitting}
                loadingText="Submitting report..."
                className="btn btn-primary btn-lg"
              >
                Submit Water Issue Report
              </SpinnerButton>
              <Link to="/complaints" className="btn btn-secondary btn-lg">
                Cancel
              </Link>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
