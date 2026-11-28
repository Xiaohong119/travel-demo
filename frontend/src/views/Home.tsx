import { useEffect, useState } from 'react';
import { api } from '../services/api';
import type { ChecklistRow, GuideDetail, GuideRow, TripDetail, TripSummary } from '../types';
import type { UserInfo } from '../services/session';

export type TabKey = 'home' | 'map' | 'checklist' | 'discover' | 'expense'
  | 'mine' | 'assistant' | 'publish';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了，早点休息鸭';
  if (h < 11) return '早安鸭~';
  if (h < 14) return '午安鸭~';
  if (h < 18) return '下午好鸭~';
  return '晚上好鸭~';
}

function clientId(): string {
  let id = localStorage.getItem('tuban-client-id');
  if (!id) {
    id = 'c_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('tuban-client-id', id);
  }
  return id;
}

function todayStr() {
  const d = new Date();
  return `${d.getMonth() + 1}月${d.getDate()}日 星期${'日一二三四五六'[d.getDay()]}`;
}

export default function Home({ setTab, user }: { setTab: (t: TabKey) => void; user: UserInfo | null }) {
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [guides, setGuides] = useState<GuideRow[]>([]);
  const [openGuide, setOpenGuide] = useState<GuideDetail | null>(null);
  const [likedIds, setLikedIds] = useState<Set<number>>(() => new Set(JSON.parse(localStorage.getItem('tuban-liked-guides') || '[]')));

  const upcoming =
    trips
      .filter((t) => t.status === 'confirmed')
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0] || null;
  const countdown = upcoming
    ? Math.max(0, Math.ceil((new Date(upcoming.start_date).getTime() - Date.now()) / 86400000))
    : null;

  useEffect(() => {
    api.trips().then(setTrips).catch(() => {});
  }, []);

  useEffect(() => {
    if (upcoming) api.tripDetail(upcoming.id).then(setDetail).catch(() => {});
    else setDetail(null);
  }, [upcoming?.id]);

  useEffect(() => {
    if (upcoming) api.checklists(upcoming.id).then((r) => setChecklist(r.items)).catch(() => {});
    else setChecklist([]);
  }, [upcoming?.id]);

  // 攻略笔记（首页聚合展示前几条；点击站内直看详情）
  useEffect(() => {
    api.guides().then((r) => setGuides(r.items)).catch(() => {});
  }, []);

  useEffect(() => {
    if (openGuide) api.guideDetail(openGuide.id).then(setOpenGuide).catch(() => {});
  }, [openGuide?.id]);

  async function toggleCheck(id: number) {
    setChecklist((prev) => prev.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
    try {
      await api.toggleChecklist(id);
    } catch {
      setChecklist((prev) => prev.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
    }
  }

  function markLiked(id: number) {
    const next = new Set(likedIds);
    next.add(id);
    setLikedIds(next);
    localStorage.setItem('tuban-liked-guides', JSON.stringify([...next]));
  }

  function unmarkLiked(id: number) {
    const next = new Set(likedIds);
    next.delete(id);
    setLikedIds(next);
    localStorage.setItem('tuban-liked-guides', JSON.stringify([...next]));
  }

  async function likeGuide(g: GuideRow) {
    try {
      const r = await api.likeGuide(g.id, clientId());
      if (r.liked) markLiked(g.id);
      else unmarkLiked(g.id);
      setGuides((prev) => prev.map((x) => (x.id === g.id ? { ...x, likes: r.likes } : x)));
    } catch (e) {
      alert(`点赞失败：${(e as Error).message}`);
    }
  }

  // 清单卡片（并入首页；分组支持自定义，这里展示前6条）

  return (
    <>
      {/* 问候区：点头像进入“我的”（PRD 7.1：我的退出导航栏收进首页头像） */}
      <div className="card greet-card">
        <div style={{ cursor: 'pointer' }} onClick={() => setTab('mine')}>
          <div className="greet-title">{greeting()}{user ? `，${user.nickname || '旅行者'}` : ''}</div>
          <div className="greet-sub">{todayStr()}</div>
        </div>
        <button className="home-avatar" title="我的" onClick={() => setTab('mine')}>
          {user?.avatar_url
            ? <img src={user.avatar_url} alt="头像" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
            : '🧳'}
        </button>
      </div>

      {/* 待出行行程卡 */}
      {upcoming && detail ? (
        <div className="card trip-hero">
          <div className="trip-hero-top">
            <span className="src-badge src-template">待出行</span>
            {countdown !== null && <span className="countdown">{countdown === 0 ? '今天出发' : `倒计时 ${countdown} 天`}</span>}
          </div>
          <div className="trip-hero-title">{detail.title}</div>
          <div className="muted">{detail.start_date} 出发 · {detail.days}天 · 预估 ¥{detail.total_est_cost}</div>
        </div>
      ) : (
        <div className="card"><div className="empty">还没有待出行的行程，去「发现」看看榜单和攻略吧</div></div>
      )}

      {/* 清单卡片（行前准备/购物清单，并入首页；无行程时空态仍提供入口） */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="day-title" style={{ marginTop: 0 }}>出行清单</div>
          <button className="btn ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => setTab('checklist')}>查看全部</button>
        </div>
        {checklist.length > 0 ? (
          checklist.slice(0, 6).map((r) => (
            <label className="check-row" key={r.id}>
              <input type="checkbox" checked={r.checked} onChange={() => toggleCheck(r.id)} />
              <span className={r.checked ? 'checked-text' : ''}>{r.title}</span>
              {r.remind_days > 0 && <span className="remind-tag">提前{r.remind_days}天</span>}
            </label>
          ))
        ) : (
          <div className="muted">{upcoming ? '清单暂无条目' : '还没有行程，清单会随行程自动生成'}</div>
        )}
      </div>

      {/* 攻略笔记（图三式图左文右卡片；点击站内直看详情） */}
      <div className="card">
        <div className="day-title" style={{ marginTop: 0 }}>📓 攻略笔记</div>
        <div className="muted" style={{ marginBottom: 10 }}>来自真实用户的旅行笔记 · 点击卡片直接看</div>
        {guides.length === 0 && <div className="empty">暂无笔记，点底部「+」发布第一篇吧</div>}
        {guides.slice(0, 4).map((g) => (
          <div className={`note-card ${g.images?.length ? 'vertical' : ''}`} key={g.id}
               onClick={() => setOpenGuide({ ...g, content: g.summary, poi: null, report: '' })}>
            {g.images?.length
              ? <img className="note-cover wide" src={g.images[0]} alt="" loading="lazy" />
              : <span className="note-cover">{g.cover}</span>}
            <div className="note-main">
              <div className="note-title">{g.title}</div>
              <div className="note-why">{g.summary}</div>
              <div className="note-meta">
                <span>{g.author} · 关联：{g.poi_title}</span>
                <button type="button" className={`note-like ${likedIds.has(g.id) ? 'liked' : ''}`}
                        title={likedIds.has(g.id) ? '点击取消点赞' : '点赞'}
                        onClick={(e) => { e.stopPropagation(); likeGuide(g); }}>
                  {likedIds.has(g.id) ? '❤' : '♡'} {g.likes}{likedIds.has(g.id) ? ' 已赞' : ''}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 笔记详情弹层（站内直看，GN-02） */}
      {openGuide && (
        <div className="record-mask" onClick={() => setOpenGuide(null)}>
          <div className="record-page" onClick={(e) => e.stopPropagation()}>
            <div className="record-head">
              <span className="record-title">{openGuide.title}</span>
              <button className="record-close" onClick={() => setOpenGuide(null)}>✕</button>
            </div>
            <div className="muted">
              {openGuide.author} · {openGuide.created_at} · ❤ {openGuide.likes}
            </div>
            {(openGuide.images?.length || 0) > 0 && (
              <div className="pub-thumbs" style={{ marginTop: 10 }}>
                {openGuide.images.map((u, i) => (
                  <span className="pub-thumb" key={i}><img src={u} alt={`图片${i + 1}`} /></span>
                ))}
              </div>
            )}
            <div className="diary" style={{ margin: '10px 0' }}>{openGuide.content || openGuide.summary}</div>
            {openGuide.poi_title && (
              <div className="card" style={{ boxShadow: 'none', border: '1px solid var(--t-gray-200)', marginBottom: 10 }}>
                <div className="ttl">📍 {openGuide.poi_title}</div>
                <div className="sub muted">关联地点</div>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn ghost" style={{ padding: '6px 12px' }}
                          onClick={() => {
                            if (openGuide.poi) {
                              window.open(`https://uri.amap.com/navigation?to=${openGuide.poi.lng},${openGuide.poi.lat},${encodeURIComponent(openGuide.poi_title)}&mode=car&src=tuban`);
                            } else alert('该笔记暂无地点坐标');
                          }}>导航</button>
                </div>
              </div>
            )}
            <div className="hint">{openGuide.report || '如内容不实或违规，可通过举报通道反馈（Demo为演示入口）'}</div>
          </div>
        </div>
      )}
    </>
  );
}
