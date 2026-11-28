import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { session, type UserInfo } from '../services/session';
import type { ExpenseList, TripSummary } from '../types';
import type { TabKey } from './Home';

// 我的页（PRD 5.7：手机号+验证码登录；图三式资料头卡+服务宫格；点击登录弹出图五式全屏登录页）
export default function Mine({ onUser, setTab }: {
  onUser?: (u: UserInfo | null) => void;
  setTab?: (t: TabKey) => void;
}) {
  const [user, setUser] = useState<UserInfo | null>(() => session.get());
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [sending, setSending] = useState(false);
  const [logging, setLogging] = useState(false);
  const [err, setErr] = useState('');
  const [loginOpen, setLoginOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  // 图三式数据行：行程数 / 记账笔数 / 累计支出
  const [tripCount, setTripCount] = useState(0);
  const [billCount, setBillCount] = useState(0);
  const [totalSpend, setTotalSpend] = useState(0);

  useEffect(() => {
    api.trips().then((r: TripSummary[]) => setTripCount(r.length)).catch(() => {});
    api.expenses().then((r: ExpenseList) => {
      setBillCount(r.items.length);
      setTotalSpend(r.total_cny);
    }).catch(() => {});
  }, []);

  function saveUser(u: UserInfo | null) {
    if (u) session.save(u); else session.clear();
    setUser(u);
    onUser?.(u);
  }

  async function requestCode() {
    setErr('');
    if (!/^1\d{10}$/.test(phone)) { setErr('请输入11位手机号'); return; }
    setSending(true);
    try {
      const r = await api.requestCode(phone);
      setDemoCode(r.demo_code);
    } catch (e) {
      setErr((e as Error).message);
    }
    setSending(false);
  }

  async function login() {
    setErr('');
    if (!demoCode) { setErr('请先获取验证码'); return; }
    setLogging(true);
    try {
      const u = await api.login(phone, code);
      saveUser(u);
      setLoginOpen(false);
      setDemoCode(''); setCode(''); setPhone('');
    } catch (e) {
      setErr((e as Error).message);
    }
    setLogging(false);
  }

  function closeLogin() {
    setLoginOpen(false);
    setErr(''); setCode(''); setDemoCode('');
  }

  async function saveNickname() {
    if (!user?.token || !nickname.trim()) { setEditing(false); return; }
    try {
      const u = await api.updateMe(nickname.trim(), user.token);
      saveUser(u);
    } catch (e) {
      alert(`昵称保存失败：${(e as Error).message}`);
    }
    setEditing(false);
  }

  async function uploadAvatar(file: File) {
    if (!user?.token) return;
    setUploading(true);
    try {
      const u = await api.uploadAvatar(file, user.token);
      saveUser(u);
    } catch (e) {
      alert(`头像上传失败：${(e as Error).message}`);
    }
    setUploading(false);
  }

  async function logout() {
    if (user?.token) { try { await api.logout(user.token); } catch { /* 忽略 */ } }
    saveUser(null);
    setDemoCode(''); setCode(''); setPhone('');
  }

  async function invite() {
    const link = `${location.origin}/ · 途伴，你的AI旅行管家`;
    try {
      await navigator.clipboard.writeText(link);
      alert('邀请链接已复制，快去分享给小伙伴吧！');
    } catch {
      alert(`复制链接这串发给他：${link}`);
    }
  }

  const services: Array<{ icon: string; name: string; tab: TabKey }> = [
    { icon: '✏️', name: '记一笔', tab: 'expense' },
    { icon: '📓', name: '发笔记', tab: 'publish' },
    { icon: '🏆', name: '看榜单', tab: 'discover' },
    { icon: '🗺️', name: '我的行程', tab: 'home' },
  ];

  return (
    <>
      {/* 资料头卡（图三式：头像+昵称+更新资料chip） */}
      <div className="mine-hero">
        <div className="mine-hero-top">
          <button className="mine-avatar" title={user ? '点击更换头像' : '点击登录'}
                  onClick={() => (user ? fileRef.current?.click() : setLoginOpen(true))} disabled={uploading}>
            {uploading
              ? <span className="muted">…</span>
              : user?.avatar_url
                ? <img src={user.avatar_url} alt="头像" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : '🧳'}
          </button>
          <div>
            {user ? (
              editing ? (
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  <input type="text" value={nickname} maxLength={12} style={{ width: 130 }} autoFocus
                         onChange={(e) => setNickname(e.target.value)}
                         onKeyDown={(e) => e.key === 'Enter' && saveNickname()} />
                  <button className="btn" style={{ padding: '4px 12px' }} onClick={saveNickname}>保存</button>
                </span>
              ) : (
                <div className="mine-name" style={{ cursor: 'pointer' }} title="点击修改昵称"
                     onClick={() => { setNickname(user.nickname); setEditing(true); }}>
                  {user.nickname || '未设置昵称'} ✎
                </div>
              )
            ) : (
              <div className="mine-name">登录 / 注册</div>
            )}
            <div className="mine-sub">{user ? user.phone.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2') : '登录后同步你的行程与账本'}</div>
          </div>
          <button className="mine-update-chip" onClick={() => (user ? fileRef.current?.click() : setLoginOpen(true))}>
            {user ? '更新资料 ›' : '立即登录 ›'}
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
               onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); e.target.value = ''; }} />
        <div className="mine-stats">
          <div className="mine-stat"><b>{tripCount}</b><span>全部行程</span></div>
          <div className="mine-stat"><b>{billCount}</b><span>记账笔数</span></div>
          <div className="mine-stat"><b>¥{Math.round(totalSpend).toLocaleString('zh-CN')}</b><span>累计支出</span></div>
        </div>
      </div>

      {/* 渐变邀请横幅（图三式） */}
      <div className="mine-banner">
        <span aria-hidden="true" style={{ fontSize: 26 }}>🎁</span>
        <div>
          <div className="mine-banner-title">邀请好友 · 一起途伴</div>
          <div className="mine-banner-sub">把这场旅行的快乐分享给小伙伴</div>
        </div>
        <button onClick={invite}>立即邀请</button>
      </div>

      {/* 我的服务宫格（图三式，点按直达各功能） */}
      <div className="mine-section-title">我的服务</div>
      <div className="card">
        <div className="grid4">
          {services.map((s) => (
            <button key={s.name} className="grid-item" onClick={() => setTab?.(s.tab)}>
              <span className="grid-ico">{s.icon}</span>
              <span className="grid-name">{s.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 设置与关于（图三式列表行） */}
      <div className="mine-section-title">设置与关于</div>
      <div className="card">
        {user && (
          <div className="setting-row danger-row">
            <span>退出登录</span>
            <button className="btn ghost" style={{ padding: '4px 12px', fontSize: 12 }} onClick={logout}>退出</button>
          </div>
        )}
        <div className="setting-row">
          <span>字体大小</span>
          <select defaultValue="标准" style={{ width: 120 }} disabled>
            <option>标准</option>
          </select>
        </div>
        <div className="setting-row">
          <span>清除本地缓存</span>
          <button className="btn ghost" style={{ padding: '4px 12px', fontSize: 12 }}
                  onClick={() => alert('Demo版暂无可清理的缓存')}>清除</button>
        </div>
        <div className="setting-row"><span>版本</span><span className="muted">途伴Demo V0.3.0（PRD V1.4）</span></div>
        <div className="setting-row"><span>设计规范</span><span className="muted">温暖治愈系 V1.0</span></div>
        <div className="setting-row"><span>致谢</span><span className="muted">hello-agents · 高德开放平台</span></div>
        <div className="setting-row"><span>隐私</span><span className="muted">头像/位置/相册仅用于当前功能，不做他用</span></div>
      </div>

      {/* ── 全屏登录页（图五式：手机验证码登录） ── */}
      {loginOpen && (
        <div className="login-mask">
          <div className="login-page">
            <button className="login-back" title="返回" onClick={closeLogin}>‹</button>
            <div className="login-title">手机验证码登录</div>
            <div className="login-sub">未注册的账号验证通过后将自动注册</div>
            <div className="login-phone">
              <span className="pre">+86</span>
              <input type="tel" value={phone} maxLength={11} placeholder="请输入手机号"
                     onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
            </div>
            <button className="login-btn" onClick={requestCode} disabled={sending}>
              {sending ? '发送中…' : '获取验证码'}
            </button>
            {demoCode && (
              <>
                <div className="login-phone">
                  <span className="pre">验证码</span>
                  <input type="text" value={code} maxLength={6} placeholder="请输入验证码"
                         onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                </div>
                <button className="login-btn" onClick={login} disabled={logging}>
                  {logging ? '登录中…' : '登录'}
                </button>
                <div className="muted" style={{ marginBottom: 10 }}>
                  演示验证码：<b>{demoCode}</b>（5分钟内有效，生产接短信服务）
                </div>
              </>
            )}
            {err && <div className="hint" style={{ color: 'var(--t-color-expense)', marginBottom: 8 }}>{err}</div>}
            <div className="login-agree">
              <span className="ok">✓</span> 已阅读并同意《用户协议》《隐私政策》
            </div>
          </div>
        </div>
      )}
    </>
  );
}
