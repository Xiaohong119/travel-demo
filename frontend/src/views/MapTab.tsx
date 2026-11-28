import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import type { Health, TripDetail, TripSummary } from '../types';

export default function MapTab({ health }: { health: Health | null }) {
  const [tripId, setTripId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const mapBox = useRef<HTMLDivElement>(null);

  const points = (detail?.items || []).filter(
    (i): i is typeof i & { lng: number; lat: number } =>
      typeof i.lng === 'number' && typeof i.lat === 'number' && i.lng !== 0 && i.lat !== 0,
  );

  useEffect(() => {
    // 无切换下拉：自动定位第一条进行中行程（无进行中则取最近一条）
    api.trips().then((ts: TripSummary[]) => {
      const first = ts.find((t) => t.status === 'confirmed') || ts[0];
      if (first) setTripId(first.id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (tripId) api.tripDetail(tripId).then(setDetail).catch(() => {});
    else setDetail(null);
  }, [tripId]);

  useEffect(() => {
    if (!health?.amap_configured || !mapBox.current) return;
    (async () => {
      if (!window.AMap) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = `https://webapi.amap.com/maps?v=1.4.15&key=${health.amap_key}`;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('地图加载失败'));
          document.head.appendChild(s);
        }).catch(() => {});
      }
      const AMap = window.AMap;
      if (!AMap || !mapBox.current) return;
      if (points.length === 0) return;
      const map = new AMap.Map(mapBox.current, {
        zoom: 11,
        center: [points[0].lng, points[0].lat],
      });
      points.forEach((i) =>
        map.add(new AMap.Marker({ position: [i.lng, i.lat], title: i.title })));
      map.add(new AMap.Polyline({
        path: points.map((i) => [i.lng, i.lat] as [number, number]),
        strokeColor: '#FFD93D', strokeWeight: 4, strokeOpacity: 0.9, showDir: true,
      }));
    })();
  }, [detail, health?.amap_configured]);

  function navigateTo(item: { lng: number; lat: number; title: string }) {
    window.open(`https://uri.amap.com/navigation?to=${item.lng},${item.lat},${encodeURIComponent(item.title)}&mode=car&src=tuban`);
  }

  return (
    <>
      <div className="card">
        {health?.amap_configured ? (
          <>
            {detail?.title && (
              <div className="day-title" style={{ marginTop: 0, marginBottom: 8 }}>{detail.title} · 路线地图</div>
            )}
            <div ref={mapBox} style={{ height: 360, borderRadius: 16, background: '#EEE' }} />
          </>
        ) : (
          <div className="empty">
            未配置高德Key（backend/.env 填 AMAP_KEY）<br />
            配置后这里会显示行程路线地图
          </div>
        )}
      </div>
      <div className="card">
        <div className="day-title" style={{ marginTop: 0 }}>路线点位</div>
        {points.length === 0 && <div className="empty">暂无坐标点位</div>}
        {points.map((i, k) => (
          <div className="item" key={k}>
            <span className="ts">D{i.day_index} {i.time_slot}</span>
            <span><span className="ttl">{i.title}</span></span>
            <button className="btn ghost" style={{ padding: '4px 10px', fontSize: 12, marginLeft: 'auto' }}
                    onClick={() => navigateTo(i)}>导航</button>
          </div>
        ))}
        {/* 一键导航到首站按钮已移除：逐点导航即可（PRD 7.1地图页） */}
      </div>
    </>
  );
}
