import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import KeyPad from '../components/KeyPad';
import { api } from '../services/api';
import type { ExpenseList, PhotoSuggestion } from '../types';

const CATEGORIES: Array<{ name: string; icon: string }> = [
  { name: '餐饮', icon: '🍜' },
  { name: '购物', icon: '🛍️' },
  { name: '交通', icon: '🚌' },
  { name: '住宿', icon: '🏨' },
  { name: '门票', icon: '🎫' },
  { name: '其他', icon: '📦' },
];
// 分类色映射（引用 tokens 马卡龙分类色，圆环/色块统一取色）
const CAT_BG: Record<string, string> = {
  餐饮: 'var(--t-cat-food-bg)',
  购物: 'var(--t-cat-shop-bg)',
  交通: 'var(--t-cat-transport-bg)',
  住宿: 'var(--t-cat-stay-bg)',
  门票: 'var(--t-cat-ticket-bg)',
  其他: 'var(--t-cat-other-bg)',
};
const RING_COLOR: Record<string, string> = {
  餐饮: 'var(--t-cat-food)',
  购物: 'var(--t-cat-shop)',
  交通: 'var(--t-cat-transport)',
  住宿: 'var(--t-cat-stay)',
  门票: 'var(--t-cat-ticket)',
  其他: 'var(--t-cat-other)',
};
const WEEK = '日一二三四五六';

const svgProps = {
  width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const;

function SearchIcon() {
  return <svg {...svgProps}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
}
function CameraIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
function EyeIcon() {
  return (
    <svg {...svgProps} width={16} height={16}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg {...svgProps}>
      <rect x="4" y="5.5" width="16" height="15" rx="2.5" />
      <path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4" />
    </svg>
  );
}
function TrashIcon() {
  return (
    <svg {...svgProps} width={20} height={20}>
      <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
    </svg>
  );
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function monthLabel(mk: string): string {
  const [y, m] = mk.split('-');
  return `${y}年${Number(m)}月`;
}

export default function Expense() {
  const [data, setData] = useState<ExpenseList | null>(null);

  // 记一笔全屏页状态（图三式：简洁，无行程关联/商户）
  const [recOpen, setRecOpen] = useState(false);
  const [recType, setRecType] = useState<'支出' | '收入'>('支出');
  const [category, setCategory] = useState('餐饮');
  const [currency] = useState('CNY');
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [tip, setTip] = useState('');
  const [photoSug, setPhotoSug] = useState<PhotoSuggestion | null>(null);
  const [editingSug, setEditingSug] = useState<PhotoSuggestion | null>(null);

  // 参考图式页面状态：查看月份（'all'=全部）、金额隐藏、关键字过滤
  const [month, setMonth] = useState(() => monthKeyOf(new Date()));
  const [hideAmt, setHideAmt] = useState(false);
  const [kw, setKw] = useState('');
  const [kwOpen, setKwOpen] = useState(false);
  // 日历弹层：选择年月直达
  const [calOpen, setCalOpen] = useState(false);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());

  // 左滑删除状态
  const [openId, setOpenId] = useState<number | null>(null);
  const [offsets, setOffsets] = useState<Record<number, number>>({});
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const dragRef = useRef<{ id: number; startX: number; base: number } | null>(null);

  useEffect(() => {
    api.expenses().then(setData).catch(() => {});
  }, []);

  // 继续上滑查看上月账单：列表滚到底自动翻上一月（向上回滚后重新触发）
  const armRef = useRef(true);
  const lastYRef = useRef(0);
  const lastFlipRef = useRef(0);
  useEffect(() => {
    function onScroll() {
      const y = window.scrollY;
      if (y < lastYRef.current - 40) armRef.current = true;
      lastYRef.current = y;
      if (!armRef.current) return;
      if (Date.now() - lastFlipRef.current < 800) return;
      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 60;
      if (nearBottom && month !== 'all') {
        armRef.current = false;
        lastFlipRef.current = Date.now();
        const [yy, mm] = month.split('-').map(Number);
        setMonth(monthKeyOf(new Date(yy, mm - 2, 1)));
      }
    }
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, [month]);

  function shiftMonth(delta: number) {
    const [y, m] = month.split('-').map(Number);
    setMonth(monthKeyOf(new Date(y, m - 1 + delta, 1)));
  }

  function openRecord() {
    setRecType('支出');
    setCategory('餐饮');
    setAmount('');
    setNote('');
    setRecOpen(true);
  }

  async function submit() {
    if (!Number(amount)) { setTip('请先输入金额'); setTimeout(() => setTip(''), 2500); return; }
    setSubmitting(true);
    try {
      const r = await api.addExpense({
        trip_id: null, amount: Number(amount), currency,
        category: recType === '收入' ? '其他' : category, merchant: '', note,
      });
      setRecOpen(false);
      setTip(r.associated_poi ? `已入账 ¥${r.amount_cny} · 关联：${r.associated_poi}` : `已入账 ¥${r.amount_cny}`);
      setData(await api.expenses());
      setTimeout(() => setTip(''), 4000);
    } catch (e) {
      alert(`记账失败：${(e as Error).message}`);
    }
    setSubmitting(false);
  }

  async function uploadPhoto(file: File) {
    try {
      const s = await api.photoExpense(file);
      setPhotoSug(s);
      setEditingSug(s.ok ? { ...s } : null);
    } catch (e) { alert(`识别失败：${(e as Error).message}`); }
  }

  async function confirmPhoto() {
    if (!editingSug) return;
    await api.addExpense({
      trip_id: null, amount: Number(editingSug.amount) || 0, currency: 'CNY',
      category: editingSug.category || '餐饮', merchant: editingSug.merchant, note: '拍照记账',
    });
    setPhotoSug(null); setEditingSug(null);
    setData(await api.expenses());
  }

  async function removeExpense(id: number) {
    try {
      await api.deleteExpense(id);
      setData(await api.expenses());
    } catch (e) {
      alert(`删除失败：${(e as Error).message}`);
    }
  }

  // 左滑删除手势（Pointer事件：触屏/鼠标拖拽都支持）
  function onSwipeStart(id: number, e: ReactPointerEvent<HTMLDivElement>) {
    if (openId !== null && openId !== id) { setOpenId(null); setOffsets({}); }
    dragRef.current = { id, startX: e.clientX, base: offsets[id] ?? 0 };
    setDraggingId(id);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onSwipeMove(id: number, e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.id !== id) return;
    const next = Math.max(-76, Math.min(0, d.base + (e.clientX - d.startX)));
    setOffsets((prev) => ({ ...prev, [id]: next }));
  }
  function onSwipeEnd(id: number) {
    const d = dragRef.current;
    setDraggingId(null);
    if (!d || d.id !== id) return;
    dragRef.current = null;
    const cur = offsets[id] ?? 0;
    if (cur < -38) { setOpenId(id); setOffsets((prev) => ({ ...prev, [id]: -76 })); }
    else { setOpenId(null); setOffsets((prev) => ({ ...prev, [id]: 0 })); }
  }
  function onSwipeDelete(id: number) {
    setOpenId(null);
    setOffsets({});
    removeExpense(id);
  }

  // 按月份/关键字过滤后的视图（收支块、圆环、账单列表同源）
  const view = useMemo(() => {
    const rows = (data?.items || []).filter((i) => {
      if (month !== 'all' && (i.created_at || '').slice(0, 7) !== month) return false;
      if (kw.trim()) {
        const k = kw.trim();
        const hit = [i.category, i.merchant, i.note, i.poi_title].some((s) => (s || '').includes(k));
        if (!hit) return false;
      }
      return true;
    });
    const total = rows.reduce((a, i) => a + i.amount_cny, 0);
    const sums: Record<string, number> = {};
    rows.forEach((i) => { sums[i.category] = (sums[i.category] || 0) + i.amount_cny; });
    // 日期分组（倒序：新日期在前）
    const map = new Map<string, typeof rows>();
    [...rows]
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
      .forEach((i) => {
        const key = (i.created_at || '').slice(0, 10) || '未知';
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(i);
      });
    const groups = [...map.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, items]) => {
        const d = new Date(`${key}T00:00:00`);
        const label = Number.isNaN(d.getTime())
          ? key
          : `${d.getDate()}日 / 周${WEEK[d.getDay()]}`;
        const daySum = items.reduce((a, i) => a + i.amount_cny, 0);
        return { key, label, daySum, items };
      });
    return { rows, total, sums, groups };
  }, [data, month, kw]);

  // 分类占比圆环（conic-gradient 引用分类色令牌）
  const ring = useMemo(() => {
    const entries = Object.entries(view.sums).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (!total) return 'var(--t-gray-100)';
    let acc = 0;
    const parts = entries.map(([k, v]) => {
      const from = (acc / total) * 100;
      acc += v;
      const to = (acc / total) * 100;
      return `${RING_COLOR[k] || RING_COLOR.其他} ${from.toFixed(1)}% ${to.toFixed(1)}%`;
    });
    return `conic-gradient(${parts.join(', ')})`;
  }, [view]);

  const amt = (n: number) => n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const curMonth = monthKeyOf(new Date());
  const pillText = month === 'all' ? '全部账单' : month === curMonth ? '本月账单' : `${monthLabel(month)}账单`;

  return (
    <>
      {/* 顶栏：月份切换 + 搜索/回本月（参考图式） */}
      <div className="exp-top">
        <div className="exp-month-nav">
          <button title="上一月" onClick={() => { if (month === 'all') setMonth(curMonth); else shiftMonth(-1); }}>‹</button>
          <span>{month === 'all' ? '全部账单' : monthLabel(month)}</span>
          <button title="下一月" onClick={() => { if (month === 'all') setMonth(curMonth); else shiftMonth(1); }}>›</button>
        </div>
        <div className="exp-list-ops">
          <button className="icon-btn" title="搜索账单"
                  onClick={() => { setKwOpen(!kwOpen); if (kwOpen) setKw(''); }}>
            <SearchIcon />
          </button>
          <button className="icon-btn" title="选择月份" onClick={() => setCalOpen(!calOpen)}>
            <CalendarIcon />
          </button>
        </div>
      </div>
      {calOpen && (
        <>
          <div className="cal-mask" onClick={() => setCalOpen(false)} />
          <div className="cal-pop">
            <div className="cal-pop-head">
              <button title="上一年" onClick={() => setCalYear(calYear - 1)}>‹</button>
              <b>{calYear}年</b>
              <button title="下一年" onClick={() => setCalYear(calYear + 1)}>›</button>
            </div>
            <div className="cal-grid">
              {Array.from({ length: 12 }, (_, idx) => {
                const mk = `${calYear}-${pad(idx + 1)}`;
                return (
                  <button key={mk} className={`cal-cell ${month === mk ? 'on' : ''}`}
                          onClick={() => { setMonth(mk); setCalOpen(false); armRef.current = true; }}>
                    {idx + 1}月
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
      {kwOpen && (
        <input type="text" value={kw} onChange={(e) => setKw(e.target.value)}
               placeholder="搜分类 / 商户 / 备注…" style={{ margin: '0 0 10px' }} />
      )}

      {/* 黄色收支块：本月支出 + 收入/结余（参考图式） */}
      <div className="exp-hero-block">
        <div className="exp-main-line">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="exp-sum-head">
              <span className="exp-sum-label">{month === 'all' ? '累计支出' : '本月支出'}</span>
              <button className="exp-eye" title={hideAmt ? '显示金额' : '隐藏金额'} onClick={() => setHideAmt(!hideAmt)}>
                <EyeIcon />
              </button>
            </div>
            <div className="exp-amount">
              {hideAmt
                ? <span className="int">****</span>
                : <>
                    <span className="int">{amt(view.total).split('.')[0]}</span>
                    <span className="dec">.{amt(view.total).split('.')[1]}</span>
                  </>}
            </div>
            <div className="exp-cny">CNY</div>
          </div>
          <div className="exp-donut" style={{ background: ring }} title="分类占比">
            <span className="exp-donut-hole">⭐</span>
          </div>
        </div>
        <div className="exp-io-cols">
          <div className="exp-io-col"><span>本月收入</span><b>{hideAmt ? '****' : amt(0)}</b></div>
          <div className="exp-io-col"><span>{month === 'all' ? '累计结余' : '本月结余'}</span><b>{hideAmt ? '****' : amt(Math.abs(-view.total))}</b></div>
        </div>
      </div>

      {/* 账单区头：范围胶囊 + 查看全部 + 记账入口 */}
      <div className="exp-bill-head">
        <span className="exp-bill-pill">{pillText}</span>
        <button className="exp-all-link" onClick={() => setMonth(month === 'all' ? curMonth : 'all')}>
          {month === 'all' ? '只看本月 ›' : '查看全部 ›'}
        </button>
        <label className="icon-btn" title="拍照记账" style={{ cursor: 'pointer' }}>
          <CameraIcon />
          <input type="file" accept="image/*" style={{ display: 'none' }}
                 onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); e.target.value = ''; }} />
        </label>
        <button className="exp-add-btn" onClick={() => openRecord()}>＋ 记一笔</button>
      </div>
      {tip && <div className="hint" style={{ margin: '0 2px 8px' }}>{tip}</div>}

      {/* 账单列表：日期分组 + 左滑删除（参考图式） */}
      <div className="card">
        {view.groups.map((g) => (
          <div key={g.key}>
            <div className="exp-day-head">
              <span className="d">{g.label.split(' / ')[0]}</span>
              <span className="w">/ {g.label.split(' / ')[1] || ''}</span>
              <span className="exp-day-sum">⊖ {amt(g.daySum)}</span>
            </div>
            {g.items.map((i) => {
              const cat = CATEGORIES.find((c) => c.name === i.category);
              const sub = i.merchant || i.poi_title || i.note;
              return (
                <div className="exp-swipe" key={i.id}>
                  <button className="exp-swipe-del" title="删除这笔账" onClick={() => onSwipeDelete(i.id)}>
                    <TrashIcon />
                  </button>
                  <div
                    className={`exp-swipe-content ${draggingId === i.id ? 'dragging' : ''}`}
                    style={{ transform: `translateX(${offsets[i.id] ?? 0}px)` }}
                    onPointerDown={(e) => onSwipeStart(i.id, e)}
                    onPointerMove={(e) => onSwipeMove(i.id, e)}
                    onPointerUp={() => onSwipeEnd(i.id)}
                    onPointerCancel={() => onSwipeEnd(i.id)}
                  >
                    <div className="exp-row">
                      <span className="exp-row-ico" style={{ background: CAT_BG[i.category] || CAT_BG.其他 }}>
                        {cat?.icon || '📦'}
                      </span>
                      <span className="exp-row-main">
                        <div className="exp-row-name">{i.category}</div>
                        {sub && <div className="exp-row-sub">{sub}</div>}
                      </span>
                      <span className="exp-row-right">
                        <div className="exp-row-amt">-{amt(i.amount_cny)}</div>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {view.rows.length === 0
          ? <div className="empty">该范围暂无账单，点右上角「记一笔」吧</div>
          : month !== 'all'
            ? <div className="exp-end">⇅ 继续上滑可查看上月账单</div>
            : <div className="exp-end">~ 没有更多啦 ~</div>}
      </div>

      {/* 拍照识别待确认 */}
      {photoSug && (
        <div className="card">
          <div className="day-title" style={{ marginTop: 0 }}>小票识别{photoSug.ok ? '成功 · 请确认' : ''}</div>
          <div className="muted">{photoSug.message}</div>
          {editingSug && photoSug.ok && (
            <>
              <div className="row" style={{ marginTop: 8 }}>
                <input type="text" value={editingSug.merchant}
                       onChange={(e) => setEditingSug({ ...editingSug, merchant: e.target.value })} placeholder="商户" />
                <input type="number" value={editingSug.amount}
                       onChange={(e) => setEditingSug({ ...editingSug, amount: Number(e.target.value) })} placeholder="金额" />
              </div>
              <button className="btn green" onClick={confirmPhoto}>确认入账</button>
            </>
          )}
        </div>
      )}

      {/* ── 记一笔全屏页（图三式：取消/圆形分类/大金额/备注/键盘） ── */}
      {recOpen && (
        <div className="record-mask">
          <div className="record-page">
            <div className="rec-head2">
              <span style={{ width: 40 }} />
              <span className="rec-title">记一笔</span>
              <button className="rec-cancel" onClick={() => setRecOpen(false)}>取消</button>
            </div>

            <div className="record-type" style={{ justifyContent: 'center' }}>
              <span className={`type-tab ${recType === '支出' ? 'on' : ''}`} onClick={() => setRecType('支出')}>支出</span>
              <span className="type-tab" title="即将上线" onClick={() => alert('收入记账即将上线，敬请期待')}>收入</span>
            </div>

            <div className="rec-cats">
              {CATEGORIES.map((c) => (
                <button key={c.name} className={`rec-cat ${category === c.name ? 'on' : ''}`}
                        onClick={() => setCategory(c.name)}>
                  <span className="rec-cat-ico">{c.icon}</span>
                  <span className="lbl">{c.name}</span>
                </button>
              ))}
            </div>

            <div className="rec-amount-row">
              <span className="muted">{currency} · {recType === '收入' ? '其他' : category}</span>
              <span className="rec-amount">{amount || '0.00'}</span>
            </div>
            <div className="rec-note">
              <span className="muted">备注</span>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
                     placeholder="点击填写备注" maxLength={30} />
            </div>

            <KeyPad value={amount} onChange={setAmount} onDone={submit} disabled={submitting} />
          </div>
        </div>
      )}
    </>
  );
}
