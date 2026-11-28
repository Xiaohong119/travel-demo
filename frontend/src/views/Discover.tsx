import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { loadAMap } from '../services/amap';
import type { Health, RankItem, TripSummary } from '../types';

const CITIES = ['成都', '北京', '杭州', '上海'];
// 随机时段池：含白天/夜间/凌晨（凌晨也有游客）
const RANDOM_SLOTS = [
  '06:00-08:00', '08:00-10:00', '09:30-11:30', '11:30-13:30', '13:30-16:00',
  '16:00-18:00', '18:00-20:00', '20:00-22:00', '22:00-23:59', '00:00-02:00',
];
const randomSlot = () => RANDOM_SLOTS[Math.floor(Math.random() * RANDOM_SLOTS.length)];

// 分类兜底占位图（RNK-02：高德photos缺失时使用；RNK-06：仅展示用途）
function thumbFor(it: RankItem, type: string) {
  if (it.image) return <img className="rank-thumb" src={it.image} alt="" loading="lazy" />;
  return (
    <span className={`rank-thumb fallback ${type === '美食' ? 'food' : 'sight'}`}>
      {type === '美食' ? '🍜' : '🏞️'}
    </span>
  );
}

export default function Discover({ health }: { health: Health | null }) {
  const [city, setCity] = useState('成都');
  const [type, setType] = useState('景点');
  const [items, setItems] = useState<RankItem[]>([]);
  const [realtime, setRealtime] = useState(false);
  const [loading, setLoading] = useState(false);
  // +选点直接加入行程：选天+时间段
  const [curTrip, setCurTrip] = useState<TripSummary | null>(null);
  const [pickFor, setPickFor] = useState<RankItem | null>(null);
  const [pickDay, setPickDay] = useState(1);
  const [pickTip, setPickTip] = useState('');
  const [saving, setSaving] = useState(false);
  const itemsRef = useRef<RankItem[]>([]);
  itemsRef.current = items;
  const enrichTried = useRef<Set<string>>(new Set());

  useEffect(() => {
    setLoading(true);
    api.rank(city, type, 8)
      .then((r) => { setItems(r.items); setRealtime(r.realtime); })
      .catch(() => { setItems([]); setRealtime(false); })
      .finally(() => setLoading(false));
  }, [city, type]);

  useEffect(() => {
    // 自动定位第一条进行中行程（无进行中则取最近一条）
    api.trips().then((ts: TripSummary[]) => {
      const first = ts.find((t) => t.status === 'confirmed') || ts[0];
      if (first) setCurTrip(first);
    }).catch(() => {});
  }, []);

  // 榜单图片补充（RNK-02）：用JS Key的PlaceSearch按名称取高德photos，仅JS Key也可用
  useEffect(() => {
    if (loading || !health?.amap_key) return;
    let cancelled = false;
    (async () => {
      try {
        const AMap = await loadAMap();
        if (cancelled || !AMap) return;
        await new Promise<void>((res) => AMap.plugin('AMap.PlaceSearch', () => res()));
        if (cancelled) return;
        const ps = new AMap.PlaceSearch({ city, citylimit: true, pageSize: 5 });
        itemsRef.current.forEach((it) => {
          if (it.image || enrichTried.current.has(`${city}:${it.name}`)) return;
          enrichTried.current.add(`${city}:${it.name}`);
          ps.search(it.name, (status: string, result: any) => {
            if (cancelled || status !== 'complete') return;
            const poi = result?.poiList?.pois?.[0];
            const url = poi?.photos?.[0]?.url;
            if (!url) return;
            setItems((prev) => prev.map((x) => (x.name === it.name && !x.image ? { ...x, image: url } : x)));
          });
        });
      } catch { /* 静默：保持兜底占位图 */ }
    })();
    return () => { cancelled = true; };
  }, [loading, city, health?.amap_key]);

  function openPicker(it: RankItem) {
    setPickFor(it);
    setPickDay(1);
  }

  async function addToTrip() {
    if (!pickFor) return;
    if (!curTrip) { alert('还没有可加入的行程，先去发现页保存一个行程吧'); return; }
    setSaving(true);
    try {
      const slot = randomSlot();
      const r = await api.addTripItem(curTrip.id, {
        title: pickFor.name, day_index: pickDay, time_slot: slot,
        type: type === '美食' ? 'meal' : 'sight', lng: pickFor.lng, lat: pickFor.lat,
      });
      setPickFor(null);
      setPickTip(`已加入「${curTrip.title}」D${r.day_index} ${r.time_slot} · ${r.title}`);
      setTimeout(() => setPickTip(''), 4000);
    } catch (e) {
      alert(`加入行程失败：${(e as Error).message}`);
    }
    setSaving(false);
  }

  return (
    <>
      {/* ── 排行榜（RNK） ── */}
      <div className="card">
        <div className="day-title" style={{ marginTop: 0 }}>🏆 目的地排行榜</div>
        <div className="row">
          <select value={city} onChange={(e) => setCity(e.target.value)}>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="景点">景点榜</option>
            <option value="美食">美食榜</option>
          </select>
        </div>
        {loading && <div className="empty">加载中…</div>}
        {!loading && items.length === 0 && <div className="empty">该城市暂无榜单数据</div>}
        {!loading && items.map((it, k) => (
          <div className="rank-item" key={k}>
            <span className={`rank-badge ${k < 3 ? `top-${k + 1}` : ''}`}>{k + 1}</span>
            {thumbFor(it, type)}
            <span style={{ flex: 1 }}>
              <span className="ttl">{it.name}</span>
              {it.rating != null && <span className="rating">★ {it.rating}</span>}
              <div className="sub">{it.address || '—'}</div>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button className="btn ghost" style={{ padding: '3px 10px', fontSize: 12 }}
                      onClick={() => window.open(`https://uri.amap.com/navigation?to=${it.lng},${it.lat},${encodeURIComponent(it.name)}&mode=car&src=tuban`)}>
                导航
              </button>
              <button className="btn ghost" style={{ padding: '3px 10px', fontSize: 12 }}
                      onClick={() => openPicker(it)}>
                ＋选点
              </button>
            </span>
          </div>
        ))}
        <div className="hint">榜单仅供参考</div>
      </div>

      {/* 加入行程面板：自选哪一天 + 时间段 */}
      {pickFor && (
        <div className="record-mask" onClick={() => setPickFor(null)}>
          <div className="record-page" onClick={(e) => e.stopPropagation()}>
            <div className="record-head">
              <span className="record-title">加入行程</span>
              <button className="record-close" onClick={() => setPickFor(null)}>✕</button>
            </div>
            <div className="muted" style={{ marginBottom: 8 }}>
              📍 {pickFor.name} → {curTrip ? curTrip.title : '暂无行程'}
            </div>
            <div className="row">
              <select value={pickDay} onChange={(e) => setPickDay(Number(e.target.value))}>
                {Array.from({ length: curTrip?.days || 1 }, (_, i) => (
                  <option key={i} value={i + 1}>第{i + 1}天</option>
                ))}
              </select>
            </div>
            <div className="muted" style={{ margin: '2px 2px 10px' }}>时间将随机安排（含夜间 / 凌晨时段）</div>
            <button className="btn" style={{ width: '100%' }} onClick={addToTrip} disabled={saving}>
              {saving ? '加入中…' : '确认加入'}
            </button>
          </div>
        </div>
      )}

      {pickTip && <div className="toast">{pickTip}</div>}
    </>
  );
}
