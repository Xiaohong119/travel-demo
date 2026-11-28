import { useEffect, useState } from 'react';
import type { Health } from './types';
import { api } from './services/api';
import { setAmapKey } from './services/amap';
import { session, type UserInfo } from './services/session';
import Home, { type TabKey } from './views/Home';
import MapTab from './views/MapTab';
import Checklist from './views/Checklist';
import Discover from './views/Discover';
import Expense from './views/Expense';
import Mine from './views/Mine';
import Assistant from './views/Assistant';
import Publish from './views/Publish';

// 五Tab+中央发布键（PRD 7.1）：首页/地图/➕/发现/记账；清单并入首页、我的收进首页头像
const TABS = [
  { key: 'home', name: '首页' },
  { key: 'map', name: '地图' },
  { key: 'discover', name: '发现' },
  { key: 'expense', name: '记账' },
] as const;

// 线性SVG图标（stroke继承currentColor，选中态由CSS color切换）
const ICON_PROPS = {
  width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const;

const TAB_ICONS: Record<(typeof TABS)[number]['key'], JSX.Element> = {
  home: (
    <svg {...ICON_PROPS}>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M9 22V12h6v10" />
    </svg>
  ),
  map: (
    <svg {...ICON_PROPS}>
      <path d="M14.1 5.6a2 2 0 0 0 1.8 0l3.6-1.9a1 1 0 0 1 1.5.9v12.8a1 1 0 0 1-.5.9l-4.6 2.3a2 2 0 0 1-1.8 0l-4.2-2.1a2 2 0 0 0-1.8 0l-3.6 1.9a1 1 0 0 1-1.5-.9V6.6a1 1 0 0 1 .5-.9l4.6-2.3a2 2 0 0 1 1.8 0z" />
      <path d="M15 5.8v15" />
      <path d="M9 3.2v15" />
    </svg>
  ),
  discover: (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="m15.9 8.1-1.9 5.9-5.9 1.9 1.9-5.9z" />
    </svg>
  ),
  expense: (
    <svg {...ICON_PROPS}>
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4z" />
    </svg>
  ),
};

export default function App() {
  const [tab, setTab] = useState<TabKey>('home');
  const [health, setHealth] = useState<Health | null>(null);
  const [guidesVersion, setGuidesVersion] = useState(0);
  const [user, setUser] = useState<UserInfo | null>(() => session.get());

  useEffect(() => {
    api.health().then((h) => { setHealth(h); setAmapKey(h.amap_key || ''); }).catch(() => setHealth(null));
    const sync = () => setUser(session.get());
    window.addEventListener('tuban-user', sync);
    return () => window.removeEventListener('tuban-user', sync);
  }, []);

  // 沉浸页隐藏悬浮球（PRD 6.1：发布器内自动隐藏，避免打断关键操作）
  const fabHidden = tab === 'publish' || tab === 'assistant';
  // 发布页/记账页/我的页隐藏全局页头（沉浸式页面）
  const headerHidden = tab === 'publish' || tab === 'expense' || tab === 'mine';

  return (
    <div id="app">
      {!headerHidden && (
        <header>
          <h1>途伴 · 你的AI旅行管家</h1>
          <p>一个App，装下整场旅行 —— 看榜单 / 找攻略 / 记清单 / 记账</p>
        </header>
      )}

      <main>
        {tab === 'home' && <Home setTab={setTab} user={user} />}
        {tab === 'map' && <MapTab health={health} />}
        {tab === 'checklist' && <Checklist />}
        {tab === 'discover' && <Discover key={guidesVersion} health={health} />}
        {tab === 'expense' && <Expense />}
        {tab === 'mine' && <Mine onUser={setUser} setTab={setTab} />}
        {tab === 'assistant' && <Assistant />}
        {tab === 'publish' && <Publish user={user} onPublished={() => setGuidesVersion((v) => v + 1)} onClose={() => setTab('home')} />}
      </main>

      {/* 悬浮球AI助手（PRD 6.1 A-08：全局常驻，可唤起对话页） */}
      {!fabHidden && (
        <button className="fab" title="途伴AI助手" onClick={() => setTab('assistant')}>🤖</button>
      )}

      <nav className="tabs">
        {TABS.slice(0, 2).map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            <span className="ico">{TAB_ICONS[t.key]}</span>
            {t.name}
          </button>
        ))}
        {/* 中央发布键：全App唯一发布入口（PRD 5.9 GN-03） */}
        <button
          className={`tab-plus ${tab === 'publish' ? 'active' : ''}`}
          title="发布攻略笔记（唯一发布入口）"
          onClick={() => setTab('publish')}
        >
          <span className="tab-plus-disc">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M12 4.5v15" />
              <path d="M4.5 12h15" />
            </svg>
          </span>
        </button>
        {TABS.slice(2).map((t) => (
          <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
            <span className="ico">{TAB_ICONS[t.key]}</span>
            {t.name}
          </button>
        ))}
      </nav>
    </div>
  );
}
