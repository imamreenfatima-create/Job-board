import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Job } from '../types';

interface LeafletFallbackMapProps {
  origin: { lat: number; lng: number; label: string };
  radiusKm: number;
  jobs: Job[];
  selectedJob: Job | null;
  infoJobId: string | null;
  mode: 'walk' | 'bike' | 'car' | 'transit';
  onSelectJob: (job: Job) => void;
  onCloseInfo: () => void;
  onOpenModal: (job: Job) => void;
}

function getZoomForRadius(radiusKm: number): number {
  if (radiusKm <= 5) return 13;
  if (radiusKm <= 10) return 12;
  if (radiusKm <= 20) return 11;
  return 10;
}

function createPinIcon(isSelected: boolean): L.DivIcon {
  const fill = isSelected ? '#D13D4B' : '#2E568A';
  const size = isSelected ? 30 : 24;
  return L.divIcon({
    className: 'hg-leaflet-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px 9999px 9999px 0;background:${fill};border:2.5px solid #FFFFFF;transform:rotate(-45deg);box-shadow:0 3px 10px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;"><span style="width:${Math.round(size * 0.34)}px;height:${Math.round(size * 0.34)}px;border-radius:9999px;background:#FFFFFF;transform:rotate(45deg);display:block;"></span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 2],
  });
}

function createOriginIcon(): L.DivIcon {
  return L.divIcon({
    className: 'hg-leaflet-origin',
    html: `<div style="width:20px;height:20px;border-radius:9999px;background:#162E4D;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;"><span style="width:6px;height:6px;border-radius:9999px;background:#F47C87;display:block;"></span></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function LeafletFallbackMap({
  origin,
  radiusKm,
  jobs,
  selectedJob,
  infoJobId,
  mode,
  onSelectJob,
  onCloseInfo,
  onOpenModal,
}: LeafletFallbackMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Record<string, L.Marker>>({});

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [origin.lat, origin.lng],
      zoom: getZoomForRadius(radiusKm),
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersRef.current = {};
    };
    // Initialize map instance once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([origin.lat, origin.lng], getZoomForRadius(radiusKm), {
      animate: true,
    });
  }, [origin.lat, origin.lng, radiusKm]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();
    markersRef.current = {};

    // Commute radius circle
    L.circle([origin.lat, origin.lng], {
      radius: radiusKm * 1000,
      color: '#2E568A',
      opacity: 0.72,
      weight: 2,
      fillColor: '#2E568A',
      fillOpacity: 0.09,
      interactive: false,
    }).addTo(group);

    // Selected commute line (straight-line visual guide when free OSM mode is active)
    if (selectedJob && Number.isFinite(selectedJob.lat) && Number.isFinite(selectedJob.lng)) {
      L.polyline(
        [
          [origin.lat, origin.lng],
          [selectedJob.lat, selectedJob.lng],
        ],
        {
          color: '#2E568A',
          opacity: 0.85,
          weight: 3,
          dashArray: '6, 6',
          interactive: false,
        }
      ).addTo(group);
    }

    // Origin marker
    L.marker([origin.lat, origin.lng], {
      icon: createOriginIcon(),
      title: `Starting Point: ${origin.label}`,
    })
      .bindTooltip(`Start: ${escapeHtml(origin.label)}`, { direction: 'top', offset: [0, -10] })
      .addTo(group);

    let isDisposing = false;

    // Job markers
    for (const job of jobs) {
      if (!Number.isFinite(job.lat) || !Number.isFinite(job.lng)) continue;
      const isSelected = selectedJob?.id === job.id;
      const marker = L.marker([job.lat, job.lng], {
        icon: createPinIcon(isSelected),
        title: job.title,
      });

      const popupContainer = document.createElement('div');
      popupContainer.className = 'p-0.5 text-slate-900 space-y-1.5 min-w-[190px]';
      popupContainer.innerHTML = `
        <p style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#2E568A;margin:0;">
          ${escapeHtml(job.companyName)} · ${escapeHtml(job.workMode)}
        </p>
        <p style="font-size:13px;font-weight:600;line-height:1.3;margin:2px 0 0;">
          ${escapeHtml(job.title)}
        </p>
        <p style="font-size:12px;color:#475569;margin:2px 0 6px;">
          ${job.distanceKm ?? 0} km · ~${job.commuteMinutes ?? 15} min (${escapeHtml(mode)})
        </p>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'View & Apply';
      btn.className =
        'px-3 py-1.5 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onOpenModal(job);
      });
      popupContainer.appendChild(btn);

      marker.bindPopup(popupContainer, { maxWidth: 260 });
      marker.on('click', () => onSelectJob(job));
      marker.on('popupclose', () => {
        if (!isDisposing && infoJobId === job.id) onCloseInfo();
      });

      marker.addTo(group);
      markersRef.current[job.id] = marker;
    }

    if (infoJobId && markersRef.current[infoJobId]) {
      markersRef.current[infoJobId].openPopup();
    }

    return () => {
      isDisposing = true;
    };
  }, [origin.lat, origin.lng, origin.label, radiusKm, jobs, selectedJob, infoJobId, mode, onSelectJob, onCloseInfo, onOpenModal]);

  return (
    <div className="relative w-full h-[540px]">
      <div
        ref={containerRef}
        className="w-full h-full z-0"
        aria-label="Interactive neighborhood jobs map"
      />
      <div className="pointer-events-none absolute top-3 right-3 z-[400] rounded-[6px] bg-white/90 border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
        OpenStreetMap · Free Mode
      </div>
    </div>
  );
}
