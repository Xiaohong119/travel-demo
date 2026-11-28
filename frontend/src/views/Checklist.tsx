import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import type { ChecklistRow } from '../types';

// 历史分类键 → 展示名（用户自定义分组后，category即分组名本身）
const LEGACY_NAMES: Record<string, string> = {
  prep: '行前准备（要带的）',
  plan: '行程安排',
  shopping: '购物清单（要买的）',
};
const rawOfDisplay = (display: string) =>
  Object.keys(LEGACY_NAMES).find((k) => LEGACY_NAMES[k] === display) || display;

// 清单页（图二式扁平待办；分组名可自定义：＋新增时填写、编辑态可改名）
export default function Checklist() {
  const [tripId, setTripId] = useState<number | null>(null);
  const [items, setItems] = useState<ChecklistRow[]>([]);
  const [editing, setEditing] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [groupText, setGroupText] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addCat, setAddCat] = useState('');
  const [addTitle, setAddTitle] = useState('');

  useEffect(() => {
    // 自动定位第一条进行中行程（无进行中则取最近一条）
    api.trips().then((ts) => {
      const first = ts.find((t) => t.status === 'confirmed') || ts[0];
      if (first) setTripId(first.id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (tripId) api.checklists(tripId).then((r) => setItems(r.items)).catch(() => {});
    else setItems([]);
  }, [tripId]);

  // 分组按条目聚合（category即分组名），顺序按该组第一条的id
  const groups = useMemo(() => {
    const map = new Map<string, ChecklistRow[]>();
    items.forEach((i) => {
      if (!map.has(i.category)) map.set(i.category, []);
      map.get(i.category)!.push(i);
    });
    return [...map.entries()]
      .sort((a, b) => (a[1][0]?.id ?? 0) - (b[1][0]?.id ?? 0))
      .map(([raw, rows]) => ({ raw, name: LEGACY_NAMES[raw] || raw, rows }));
  }, [items]);

  async function toggle(id: number) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
    try {
      await api.toggleChecklist(id);
    } catch {
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, checked: !i.checked } : i)));
      alert('勾选失败，已回退');
    }
  }

  function openAdd() {
    if (!tripId) { alert('还没有行程，无法添加清单项'); return; }
    setAddCat(groups[0]?.name || '行前准备（要带的）');
    setAddTitle('');
    setAddOpen(true);
  }

  async function saveAdd() {
    const title = addTitle.trim();
    const display = addCat.trim();
    if (!title) { alert('请先填写清单项内容'); return; }
    if (!display) { alert('请填写分组名称'); return; }
    if (!tripId) { alert('还没有行程，无法添加'); return; }
    try {
      await api.addChecklist({ trip_id: tripId, category: rawOfDisplay(display), title });
      setAddOpen(false);
      setAddTitle('');
      const r = await api.checklists(tripId);
      setItems(r.items);
    } catch (e) {
      alert(`新增失败：${(e as Error).message}`);
    }
  }

  async function removeRow(id: number) {
    try {
      await api.deleteChecklist(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (e) {
      alert(`删除失败：${(e as Error).message}`);
    }
  }

  function startEdit(r: ChecklistRow) {
    setEditingId(r.id);
    setEditText(r.title);
  }

  async function saveEdit(id: number) {
    const title = editText.trim();
    if (!title) { setEditingId(null); return; }
    try {
      await api.editChecklist(id, title);
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, title } : i)));
    } catch (e) {
      alert(`修改失败：${(e as Error).message}`);
    }
    setEditingId(null);
  }

  function startGroupRename(g: { raw: string; name: string }) {
    setRenamingGroup(g.raw);
    setGroupText(g.name);
  }

  async function saveGroupRename(raw: string) {
    const to = groupText.trim();
    if (!to || !tripId) { setRenamingGroup(null); return; }
    try {
      await api.renameChecklistGroup(tripId, raw, to);
      const r = await api.checklists(tripId);
      setItems(r.items);
    } catch (e) {
      alert(`分组改名失败：${(e as Error).message}`);
    }
    setRenamingGroup(null);
  }

  // PRD V1.4：进度百分比可视化全部移除，保留纯勾选（无进度条、无完成计数）

  return (
    <>
      <div className="cl-head">
        <span className="cl-head-title">出行清单</span>
        <span className="cl-head-ops">
          <button className={`cl-op-txt ${editing ? 'on' : ''}`}
                  onClick={() => { setEditing(!editing); setEditingId(null); setRenamingGroup(null); }}>
            {editing ? '完成' : '编辑'}
          </button>
          <button className="cl-op-round" title="新增清单项" onClick={openAdd}>＋</button>
        </span>
      </div>
      {items.length === 0 && (
        <div className="card"><div className="empty">还没有行程，清单会随行程自动生成</div></div>
      )}
      {groups.map((g) => (
        <div className="cl-group" key={g.raw}>
          {renamingGroup === g.raw ? (
            <span className="cl-edit-box" style={{ margin: '2px 4px 10px' }}>
              <input value={groupText} autoFocus maxLength={16}
                     onChange={(e) => setGroupText(e.target.value)}
                     onKeyDown={(e) => e.key === 'Enter' && saveGroupRename(g.raw)} />
              <button className="btn" style={{ padding: '4px 12px' }} onClick={() => saveGroupRename(g.raw)}>保存</button>
              <button className="btn ghost" style={{ padding: '4px 12px' }} onClick={() => setRenamingGroup(null)}>取消</button>
            </span>
          ) : (
            <div className="cl-group-title">
              <span>{g.name}</span>
              {editing && (
                <button className="cl-group-edit" title="修改分组名" onClick={() => startGroupRename(g)}>✎</button>
              )}
            </div>
          )}
          <div className="card">
            {g.rows.map((r) => (
              <div className="cl-row" key={r.id}>
                {editingId === r.id ? (
                  <span className="cl-edit-box">
                    <input value={editText} autoFocus maxLength={40}
                           onChange={(e) => setEditText(e.target.value)}
                           onKeyDown={(e) => e.key === 'Enter' && saveEdit(r.id)} />
                    <button className="btn" style={{ padding: '4px 12px' }} onClick={() => saveEdit(r.id)}>保存</button>
                    <button className="btn ghost" style={{ padding: '4px 12px' }} onClick={() => setEditingId(null)}>取消</button>
                  </span>
                ) : (
                  <>
                    <label className="cl-row-check">
                      <input type="checkbox" className="cl-check" checked={r.checked} onChange={() => toggle(r.id)} />
                      <span className="cl-circle" aria-hidden="true">✓</span>
                    </label>
                    <span className={`cl-row-text ${r.checked ? 'checked-text' : ''}`}>{r.title}</span>
                    {r.remind_days > 0 && <span className="remind-tag">提前{r.remind_days}天</span>}
                    {editing && (
                      <>
                        <button className="cl-edit-btn" title="修改名称"
                                onClick={(e) => { e.preventDefault(); startEdit(r); }}>
                          ✎
                        </button>
                        <button className="cl-del-btn" title="删除这一项"
                                onClick={(e) => { e.preventDefault(); removeRow(r.id); }}>
                          🗑
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* 新增清单项底部面板：分组为手填名称（可新建分组） */}
      {addOpen && (
        <div className="record-mask" onClick={() => setAddOpen(false)}>
          <div className="record-page" onClick={(e) => e.stopPropagation()}>
            <div className="record-head">
              <span className="record-title">新增清单项</span>
              <button className="record-close" onClick={() => setAddOpen(false)}>✕</button>
            </div>
            <input type="text" value={addCat} maxLength={16} placeholder="分组名称，如：行前准备"
                   style={{ marginBottom: 8 }}
                   onChange={(e) => setAddCat(e.target.value)} />
            <input type="text" value={addTitle} maxLength={40} placeholder="写点什么，如：转换插头"
                   style={{ marginBottom: 10 }}
                   onChange={(e) => setAddTitle(e.target.value)}
                   onKeyDown={(e) => e.key === 'Enter' && saveAdd()} />
            <button className="btn" style={{ width: '100%' }} onClick={saveAdd}>保存</button>
          </div>
        </div>
      )}
    </>
  );
}
