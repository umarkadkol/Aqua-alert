import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import L from 'leaflet';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_MAP_CENTER, getStatusColor } from '../utils/api';

function escapePopupHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PIN_ICON = L.divIcon({
  className: 'aqua-picker-pin-wrapper',
  html: '<div style="width:20px;height:20px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0284c7;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(12,74,110,0.45);"></div>',
  iconSize: [24, 24],
  iconAnchor: [12, 24],
});

const InteractiveMap = forwardRef(function InteractiveMap(
  {
    id,
    className = 'map-canvas',
    style,
    center = DEFAULT_MAP_CENTER,
    zoom = 13,
    markers = [],
    picker = false,
    onPick,
    linkDetails = false,
  },
  ref
) {
  const containerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const pickerMarkerRef = useRef(null);
  const markerLayerRef = useRef(null);
  const onPickRef = useRef(onPick);
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);

  onPickRef.current = onPick;
  navigateRef.current = navigate;

  const placePickerPin = (lat, lng, pan = true) => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return;

    if (pickerMarkerRef.current) {
      pickerMarkerRef.current.setLatLng([latNum, lngNum]);
    } else {
      const m = L.marker([latNum, lngNum], { draggable: true, icon: PIN_ICON }).addTo(map);
      m.on('dragend', (ev) => {
        const pos = ev.target.getLatLng();
        if (onPickRef.current) onPickRef.current(pos.lat, pos.lng);
      });
      pickerMarkerRef.current = m;
    }

    if (pan) {
      map.setView([latNum, lngNum], Math.max(map.getZoom(), 15));
    }
    if (onPickRef.current) {
      onPickRef.current(latNum, lngNum);
    }
  };

  useImperativeHandle(ref, () => ({
    setPin(lat, lng, pan = true) {
      placePickerPin(lat, lng, pan);
    },
    clearPin() {
      if (mapInstanceRef.current && pickerMarkerRef.current) {
        mapInstanceRef.current.removeLayer(pickerMarkerRef.current);
        pickerMarkerRef.current = null;
      }
    },
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const map = L.map(el, { scrollWheelZoom: false }).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    markerLayerRef.current = layerGroup;

    if (picker) {
      map.on('click', (e) => {
        placePickerPin(e.latlng.lat, e.latlng.lng, false);
      });
    }

    const handlePopupClick = (e) => {
      const anchor = e.target.closest('a[data-detail-id]');
      if (!anchor) return;
      e.preventDefault();
      const targetId = anchor.getAttribute('data-detail-id');
      if (targetId) {
        navigateRef.current(`/details/${targetId}`);
      }
    };
    el.addEventListener('click', handlePopupClick);

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(timer);
      el.removeEventListener('click', handlePopupClick);
      pickerMarkerRef.current = null;
      markerLayerRef.current = null;
      mapInstanceRef.current = null;
      map.remove();
    };
  }, [picker]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = markerLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const plotted = [];

    for (const item of markers) {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const color = getStatusColor(item.status);
      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        fillColor: color,
        color: '#ffffff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.92,
      }).addTo(layerGroup);

      const actionHtml = linkDetails
        ? `<div style="margin-top:6px;"><a href="/details/${encodeURIComponent(
            item.complaint_id
          )}" data-detail-id="${escapePopupHtml(
            item.complaint_id
          )}" style="font-weight:700;color:#0284c7;">Track #${escapePopupHtml(
            item.complaint_id
          )} &rarr;</a></div>`
        : '';

      marker.bindPopup(`
        <div style="min-width:170px;font-family:inherit;">
          <div style="font-weight:700;color:#0c4a6e;">#${escapePopupHtml(
            item.complaint_id
          )} · ${escapePopupHtml(item.issue_type)}</div>
          <div style="font-size:12px;color:#475569;margin:3px 0;">${escapePopupHtml(
            item.location
          )}</div>
          <div style="font-size:12px;font-weight:700;color:${color};">${escapePopupHtml(
        item.status
      )}</div>
          ${actionHtml}
        </div>
      `);
      plotted.push(marker);
    }

    if (!picker && plotted.length > 0) {
      const bounds = L.featureGroup(plotted).getBounds();
      map.fitBounds(bounds.pad(0.25), { maxZoom: 15 });
    } else if (!picker && Array.isArray(center)) {
      map.setView(center, zoom);
    }
  }, [markers, linkDetails, picker, center, zoom]);

  return <div ref={containerRef} id={id} className={className} style={style} />;
});

export default InteractiveMap;
