'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import type { MapSite } from '@/lib/types';
import { euro, extraLabel, formatTime, mapsUrl } from '@/lib/utils';

const NL_CENTER: [number, number] = [52.25, 5.3];

function pinIcon(color: string, label: string) {
  return L.divIcon({
    className: 'arko-pin',
    iconSize: [34, 44],
    iconAnchor: [17, 42],
    popupAnchor: [0, -38],
    html: `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg">
      <path d="M17 1C8.2 1 1 8 1 16.7 1 28.5 17 43 17 43s16-14.5 16-26.3C33 8 25.8 1 17 1z" fill="${color}" stroke="#fff" stroke-width="2"/>
      <text x="17" y="21" text-anchor="middle" font-size="13" font-weight="700" font-family="system-ui,sans-serif" fill="#fff">${label}</text>
    </svg>`,
  });
}

function FitBounds({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length === 0) {
      map.setView(NL_CENTER, 7);
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 14 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

export default function SiteMap({ sites, live }: { sites: MapSite[]; live: boolean }) {
  const located = useMemo(() => sites.filter((s) => s.site.lat !== null && s.site.lng !== null), [sites]);
  const points = located.map((s) => [s.site.lat as number, s.site.lng as number] as [number, number]);

  return (
    <MapContainer center={NL_CENTER} zoom={7} scrollWheelZoom className="h-full w-full rounded-lg">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      {located.map((s) => {
        const all = s.workers.length;
        const color = !live ? '#2563eb' : s.checkedIn === all ? '#16a34a' : s.checkedIn > 0 ? '#f59e0b' : '#dc2626';
        return (
          <Marker key={s.site.id} position={[s.site.lat as number, s.site.lng as number]} icon={pinIcon(color, String(all))}>
            <Popup>
              <div className="space-y-2 text-sm">
                <div>
                  <div className="font-semibold">{s.site.address}</div>
                  <div className="text-xs text-slate-500">{s.site.city}</div>
                </div>
                <ul className="space-y-1">
                  {s.workers.map((w) => (
                    <li key={w.id} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        {w.workerName}
                        {w.hasCarToday && <span title="Met auto">🚗</span>}
                        {w.extraStatus !== 'NONE' && (
                          <span className="text-[10px] text-slate-500">
                            Extra {extraLabel(w.extraStatus === 'PENDING' ? w.extraRequested : w.extraApproved)}
                            {w.extraStatus === 'PENDING' ? ' ⏳' : w.extraStatus === 'REJECTED' ? ' ✗' : ' ✓'}
                          </span>
                        )}
                      </span>
                      {w.status === 'CHECKED_IN' ? (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">
                          Ingecheckt {formatTime(w.checkInTime)}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Gepland</span>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="border-t pt-2 text-xs">
                  {live ? (
                    <>
                      <div className="flex justify-between">
                        <span>Loonkosten (ingecheckt)</span>
                        <b>{euro(s.actualCost)}</b>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>Verwacht (iedereen)</span>
                        <span>{euro(s.projectedCost)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>Verwachte loonkosten</span>
                      <b>{euro(s.projectedCost)}</b>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-500">
                    <span>Auto&apos;s</span>
                    <span>{s.cars}</span>
                  </div>
                </div>
                <a className="block text-xs text-blue-600 underline" href={mapsUrl(s.site)} target="_blank" rel="noreferrer">
                  Open in Google Maps
                </a>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
