import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { api } from '../services/api';
import type { PlanItem, PlanResponse, PoiOption } from '../types';

const EXAMPLES = [
  '国庆带爸妈去成都玩三天，预算人均三千，不想太累，想看熊猫',
  '周末和朋友去北京两日游，想看故宫和烤鸭',
  '五一去杭州两天，喜欢喝茶和悠闲一点',
];

export default function Plan() {
  const [query, setQuery] = useState('');
  const [planning, setPlanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [res, setRes] = useState<PlanResponse | null>(null);
  const [search, setSearch] = useState<{ dayIdx: number } | null>(null);
  const [kw, setKw] = useState('');
  const [results, setResults] = useState<PoiOption[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);

  const update = (fn: (next: PlanResponse) => void) => {
    setRes((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  };

  const total = res?.days.reduce(
    (a, d) => a + d.items.reduce((b, i) => b + Number(i.est_cost || 0), 0), 0) || 0;

  async function generate() {
    if (!query.trim()) return;
    setPlanning(true);
    setRes(null);
    try {
      setRes(await api.plan(query));
    } catch (e) {
      alert(`请求失败：${(e as Error).message}`);
    }
    setPlanning(false);
  }

  async function saveTrip() {
    if (!res) return;
    setSaving(true);
    try {
      const start = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const r = await api.saveTrip({
        destination: res.destination,
        start_date: start,
        days: Number(res.params.days) || res.days.length,
        companions: String(res.params.companions || '独自'),
        total_budget: Number(res.params.budget) || 0,
        total_est_cost: total,
        source: res.source,
        plan: res.days,
      });
      alert(`已保存：${r.title}`);
      setRes(null);
    } catch (e) {
      alert(`保存失败：${(e as Error).message}`);
    }
    setSaving(false);
  }

  function moveItem(dayIdx: number, itemIdx: number, delta: number) {
    update((next) => {
      const items = next.days[dayIdx].items;
      const j = itemIdx + delta;
      if (j < 0 || j >= items.length) return;
      [items[itemIdx], items[j]] = [items[j], items[itemIdx]];
    });
  }

  function removeItem(dayIdx: number, itemIdx: number) {
    update((next) => {
      next.days[dayIdx].items.splice(itemIdx, 1);
      next.days = next.days.filter((d) => d.items.length > 0);
    });
  }

  async function replaceAlt(dayIdx: number, itemIdx: number) {
    if (!res) return;
    const it = res.days[dayIdx].items[itemIdx];
    try {
      const r = await api.alternatives(res.destination, it.type, it.title);
      if (!r.items.length) { alert('暂无同类型候选'); return; }
      const s = r.items[0];
      update((next) => {
        next.days[dayIdx].items[itemIdx] = {
          ...it, title: s.title, est_cost: s.est_cost, poi_id: s.poi_id,
          lng: s.lng, lat: s.lat,
          note: s.source === 'amap' ? '高德实时候选（信息仅供参考）' : it.note,
        };
      });
    } catch (e) {
      alert(`候选获取失败：${(e as Error).message}`);
    }
  }

  function openSearch(dayIdx: number) {
    setSearch({ dayIdx });
    setKw('');
    setResults([]);
  }

  async function doSearch() {
    if (!res || !kw.trim()) return;
    try {
      const r = await api.poiSearch(res.destination, kw);
      setResults(r.items);
    } catch (e) {
      alert(`搜索失败：${(e as Error).message}`);
    }
  }

  function pickSearch(s: PoiOption) {
    if (!search || !res) return;
    const it = res.days[search.dayIdx].items;
    const target = it[it.length - 1];
    update((next) => {
      const items = next.days[search.dayIdx].items;
      const idx = items.length - 1;
      items[idx] = { ...target, title: s.title, est_cost: s.est_cost, poi_id: s.poi_id,
        lng: s.lng, lat: s.lat,
        note: s.source === 'amap' ? '高德实时（信息仅供参考）' : target.note };
    });
    setSearch(null);
    setResults([]);
  }

  async function exportImage() {
    if (!cardRef.current) return;
    try {
      const canvas = await html2canvas(cardRef.current, { backgroundColor: '#ffffff', scale: 2 });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `途伴-行程草案-${Date.now()}.png`;
      a.click();
    } catch (e) {
      alert(`导出失败：${(e as Error).message}`);
    }
  }

  return (
    <>
      <div className="card">
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="国庆带爸妈去成都玩三天，预算人均三千，不想太累，想看熊猫"
        />
        <div className="chips">
          {EXAMPLES.map((c) => (
            <button key={c} className="chip" onClick={() => setQuery(c)}>{c}</button>
          ))}
        </div>
        <button className="btn" onClick={generate} disabled={planning}>
          {planning ? '规划中…' : '生成行程'}
        </button>
        {res && (
          <span key={res.source} className={`src-badge ${res.source === 'ai' ? 'src-ai' : 'src-template'}`}
                style={{ marginLeft: 10 }}>
            {res.source === 'ai' ? 'AI生成' : res.source === 'template' ? '模板行程' : '已拦截'}
          </span>
        )}
      </div>

      {res && (
        <div className="card" ref={cardRef}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="day-title" style={{ marginTop: 0 }}>行程草案</div>
            <button className="btn ghost" style={{ padding: '5px 12px', fontSize: 12 }}
                    onClick={exportImage}>导出长图</button>
          </div>
          {res.issues.length > 0 && (
            <div className="issues">
              {res.issues.map((i, k) => <div key={k}>⚠ {i}</div>)}
            </div>
          )}
          {res.days.map((d, dayIdx) => (
            <div key={d.day_index}>
              <div className="day-title">Day {d.day_index}</div>
              {d.items.map((it, itemIdx) => (
                <div className="item" key={`${it.title}-${itemIdx}`}>
                  <span className="ts">{it.time_slot}</span>
                  <span>
                    <span className="ttl">{it.title}</span>
                    <div className="sub">{it.note} {it.transport && `· ${it.transport}`}</div>
                  </span>
                  <span className="cost">¥{it.est_cost}</span>
                  <span className="ops">
                    <button onClick={() => moveItem(dayIdx, itemIdx, -1)} title="上移">↑</button>
                    <button onClick={() => moveItem(dayIdx, itemIdx, 1)} title="下移">↓</button>
                    <button onClick={() => replaceAlt(dayIdx, itemIdx)} title="换一个">🔄</button>
                    <button onClick={() => openSearch(dayIdx)} title="手动替换">✎</button>
                    <button onClick={() => removeItem(dayIdx, itemIdx)} title="删除">✕</button>
                  </span>
                </div>
              ))}
            </div>
          ))}
          <div className="total"><span>全程预估</span><span>¥{total}</span></div>
          <div style={{ marginTop: 12, textAlign: 'center' }}>
            <button className="btn green" onClick={saveTrip} disabled={saving}>
              {saving ? '保存中…' : '保存为正式行程'}
            </button>
          </div>
          <div className="hint">保存后自动产出行前准备清单与每日行程清单（PRD 5.3）</div>
        </div>
      )}

      {search && (
        <div className="card">
          <div className="day-title" style={{ marginTop: 0 }}>手动替换（Day {search.dayIdx + 1} 最后一项）</div>
          <div className="row">
            <input type="text" value={kw} onChange={(e) => setKw(e.target.value)}
                   placeholder="搜索地点" onKeyDown={(e) => e.key === 'Enter' && doSearch()} />
            <button className="btn" style={{ flex: '0 0 auto', padding: '6px 14px' }} onClick={doSearch}>搜索</button>
          </div>
          {results.length === 0
            ? <div className="muted">搜索后点击结果替换</div>
            : results.map((s, i) => (
              <div className="item" key={i} style={{ cursor: 'pointer' }} onClick={() => pickSearch(s)}>
                <span className="ttl">{s.title}</span>
                <span className="muted">{s.source === 'amap' ? '高德实时' : '种子库'}</span>
              </div>
            ))}
        </div>
      )}
    </>
  );
}
