import { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { api } from '../services/api';
import type { Health, TripDetail, TripSummary } from '../types';

const CAT_NAMES: Record<string, string> = {
  prep: '行前准备', plan: '行程安排', shopping: '购物清单',
  sight: '景点', meal: '餐饮', hotel: '住宿',
};

export default function Trips({ health }: { health: Health | null }) {
  const [list, setList] = useState<TripSummary[]>([]);
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const memRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    setList(await api.trips());
  }

  useEffect(() => { refresh().catch(() => {}); }, []);

  const hasCoords = (detail?.items || []).some((i) => i.lng && i.lat);

  async function openTrip(t: TripSummary) {
    setDetail(await api.tripDetail(t.id));
    if (health?.amap_configured && t.id) setTimeout(() => drawMap(), 100);
  }

  async function drawMap() {
    const AMap = window.AMap;
    if (!detail || !AMap) return;
    const items = detail.items.filter((i): i is typeof i & { lng: number; lat: number } =>
      typeof i.lng === 'number' && typeof i.lat === 'number' && i.lng !== 0 && i.lat !== 0);
    if (!items.length) return;
    const map = new AMap.Map('mapContainer', {
      zoom: 11,
      center: [items[0].lng, items[0].lat],
    });
    items.forEach((i) => map.add(new AMap.Marker({
      position: [i.lng, i.lat], title: i.title,
    })));
    map.add(new AMap.Polyline({
      path: items.map((i) => [i.lng, i.lat] as [number, number]),
      strokeColor: '#FF7A3C', strokeWeight: 4, strokeOpacity: 0.9, showDir: true,
    }));
  }

  async function finishTrip() {
    if (!detail) return;
    const r = await api.finishTrip(detail.id);
    setDetail({ ...detail, status: r.status, diary_text: r.diary_text });
    alert('旅行已结束，日记已生成');
  }

  async function loadAMap() {
    if (window.AMap || !health?.amap_configured) return;
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://webapi.amap.com/maps?v=1.4.15&key=${health.amap_key}`;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('地图加载失败'));
      document.head.appendChild(s);
    }).catch(() => {});
  }

  useEffect(() => { loadAMap(); }, [detail]);

  function barWidth(t: TripSummary) {
    if (!t.total_budget) return '0%';
    return `${Math.min(100, (t.spent_cny / t.total_budget) * 100).toFixed(0)}%`;
  }

  async function exportDetail() {
    if (!memRef.current) return;
    try {
      const canvas = await html2canvas(memRef.current, { backgroundColor: '#ffffff', scale: 2 });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `途伴-行程-${Date.now()}.png`;
      a.click();
    } catch (e) { alert(`导出失败：${(e as Error).message}`); }
  }

  return (
    <>
      {list.length === 0 && <div className="card"><div className="empty">还没有行程，去「规划」生成一个吧</div></div>}
      {list.map((t) => (
        <div className="card" key={t.id} style={{ cursor: 'pointer' }} onClick={() => openTrip(t)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b>{t.title}</b>
            <span className={`src-badge ${t.status === 'finished' ? 'src-ai' : 'src-template'}`}>
              {t.status === 'finished' ? '已结束' : '进行中'}
            </span>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>
            {t.start_date} 出发 · 预估 ¥{t.total_est_cost} · 已花 ¥{t.spent_cny}
            {t.total_budget > 0 && ` / 预算 ¥${t.total_budget}`}
          </div>
          {t.total_budget > 0 && <div className="bar"><i style={{ width: barWidth(t) }} /></div>}
        </div>
      ))}

      {detail && (
        <>
          <div className="card" ref={memRef}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="day-title" style={{ marginTop: 0 }}>{detail.title} · 行程明细</div>
              <button className="btn ghost" style={{ padding: '5px 12px', fontSize: 12 }}
                      onClick={exportDetail}>导出长图</button>
            </div>
            {health?.amap_configured
              ? <div id="mapContainer" style={{ marginBottom: 10, display: hasCoords ? 'block' : 'none' }} />
              : <div className="muted">未配置高德Key，显示路线列表（backend/.env 填 AMAP_KEY 启用地图）</div>}
            {detail.items.map((it, k) => (
              <div className="item" key={k}>
                <span className="ts">D{it.day_index} {it.time_slot}</span>
                <span>
                  <span className="ttl">{it.title}</span>
                  <div className="sub">{it.note} {it.transport && `· ${it.transport}`}</div>
                </span>
                <span className="cost">¥{it.est_cost}</span>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="day-title">出行清单</div>
            {detail.checklist.map((c) => (
              <div className="item" key={c.id}>
                <span>
                  <span className="ttl">{c.title}</span>
                  <div className="sub">
                    {CAT_NAMES[c.category] || c.category}
                    {c.remind_days > 0 && ` · 提前${c.remind_days}天提醒`}
                  </div>
                </span>
              </div>
            ))}
          </div>

          {detail.status !== 'finished'
            ? (
              <div className="card">
                <button className="btn" onClick={finishTrip}>结束旅行 · 生成回忆与日记</button>
              </div>
            )
            : detail.diary_text && (
              <div className="card">
                <div className="day-title">旅行日记（AI草稿，可编辑）</div>
                <div className="diary">{detail.diary_text}</div>
              </div>
            )}
        </>
      )}
    </>
  );
}
