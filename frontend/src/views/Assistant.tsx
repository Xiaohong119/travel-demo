import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import PlanDraft from '../components/PlanDraft';
import type { AssistantResp, PlanResponse, RankItem, TripSummary } from '../types';

const CHIPS = [
  '国庆带爸妈去成都玩三天，不想太累，想看熊猫',
  '成都美食榜推荐',
  '这个月花了多少',
  '带孩子去北京有什么要注意的',
];

// 统一AI助手（PRD 6.1 A-08）：全局悬浮球+独立对话页，技能路由（规划/查榜/查账/闲聊）
export default function Assistant() {
  const [msgs, setMsgs] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    { role: 'assistant', text: '我是途伴助手。可以帮你：规划行程、查目的地榜单、查账单花销，也可以直接问我旅行建议。' },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState<PlanResponse | null>(null);
  const [rankItems, setRankItems] = useState<{ city: string; items: RankItem[] } | null>(null);
  const [expenses, setExpenses] = useState<{ total_cny: number; category_sums: Record<string, number> } | null>(null);
  const [quota, setQuota] = useState<number | null>(null);
  const [tripId, setTripId] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.trips().then((ts: TripSummary[]) => {
      const active = ts.find((t) => t.status === 'confirmed');
      if (active) setTripId(active.id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs.length, sending]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;
    setMsgs((prev) => [...prev, { role: 'user', text: message }]);
    setInput('');
    setSending(true);
    setDraft(null);
    setRankItems(null);
    setExpenses(null);
    try {
      const r: AssistantResp = await api.assistant(message, tripId);
      setMsgs((prev) => [...prev, { role: 'assistant', text: r.reply }]);
      setQuota(r.quota_left);
      if (r.plan) setDraft(r.plan);
      if (r.rank) setRankItems({ city: r.rank.city, items: r.rank.items });
      if (r.expenses) setExpenses(r.expenses);
    } catch (e) {
      setMsgs((prev) => [...prev, { role: 'assistant', text: `请求失败：${(e as Error).message}` }]);
    }
    setSending(false);
  }

  return (
    <div className="chat-page">
      <div className="chat-head">
        <span className="chat-title">🤖 途伴助手</span>
        {quota !== null && <span className="muted">今日剩余额度 {quota}</span>}
      </div>

      <div className="chat-body">
        {msgs.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`}>
            {m.role === 'assistant' && <span className="chat-avatar">🐣</span>}
            <div className="chat-bubble">{m.text}</div>
          </div>
        ))}
        {sending && (
          <div className="chat-msg assistant">
            <span className="chat-avatar">🐣</span>
            <div className="chat-bubble">思考中…</div>
          </div>
        )}

        {draft && <PlanDraft res={draft} onSaved={(_id, title) => {
          setMsgs((prev) => [...prev, { role: 'assistant', text: `已保存：${title}。清单和预算已自动生成，祝旅途愉快！` }]);
          setDraft(null);
        }} />}

        {rankItems && rankItems.items.length > 0 && (
          <div className="card">
            <div className="day-title" style={{ marginTop: 0 }}>🏆 {rankItems.city}榜单</div>
            {rankItems.items.map((it, k) => (
              <div className="rank-item" key={k}>
                <span className={`rank-badge ${k < 3 ? `top-${k + 1}` : ''}`}>{k + 1}</span>
                <span style={{ flex: 1 }}>
                  <span className="ttl">{it.name}</span>
                  {it.rating != null && <span className="rating">★ {it.rating}</span>}
                </span>
                <button className="btn ghost" style={{ padding: '3px 10px', fontSize: 12 }}
                        onClick={() => window.open(`https://uri.amap.com/navigation?to=${it.lng},${it.lat},${encodeURIComponent(it.name)}&mode=car&src=tuban`)}>
                  导航
                </button>
              </div>
            ))}
            <div className="muted">完整榜单与攻略笔记在发现Tab</div>
          </div>
        )}

        {expenses && (
          <div className="card">
            <div className="day-title" style={{ marginTop: 0 }}>💰 账单概览</div>
            <div className="total"><span>累计支出</span><span>¥{expenses.total_cny}</span></div>
            {Object.entries(expenses.category_sums).map(([k, v]) => (
              <div className="item" key={k}><span className="ttl">{k}</span><span className="cost">¥{v}</span></div>
            ))}
            <div className="muted">完整报表在记账Tab</div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-foot">
        <div className="chips" style={{ margin: '0 0 8px' }}>
          {CHIPS.map((c) => <button key={c} className="chip" onClick={() => send(c)}>{c}</button>)}
        </div>
        <div className="row" style={{ marginBottom: 0 }}>
          <input type="text" value={input} onChange={(e) => setInput(e.target.value)}
                 placeholder="对助手说：带爸妈成都玩三天 / 查成都美食榜 / 花了多少"
                 onKeyDown={(e) => e.key === 'Enter' && send(input)} />
          <button className="btn" style={{ flex: '0 0 auto', padding: '8px 18px' }}
                  onClick={() => send(input)} disabled={sending}>发送</button>
        </div>
      </div>
    </div>
  );
}
