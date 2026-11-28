import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api';
import type { UserInfo } from '../services/session';
import type { RankItem } from '../types';

const CITIES = ['成都', '北京', '杭州', '上海'];
const MAX_IMAGES = 9; // PRD 5.9 GN-04：选图至多9张
const DRAFT_KEY = 'tuban-pub-draft';

const svgProps = {
  width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const;

function PinIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}
function CameraIcon() {
  return (
    <svg {...svgProps} width={20} height={20}>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg {...svgProps} width={14} height={14}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

// 发布器（PRD 5.9 GN-03/04：全App唯一发布入口=中央+号；图四式：顶部存草稿/发布+话题行+拍摄信息行）
export default function Publish({ user, onPublished, onClose }: {
  user: UserInfo | null;
  onPublished?: () => void;
  onClose?: () => void;
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [city, setCity] = useState(() => localStorage.getItem(`${DRAFT_KEY}:city`) || '成都');
  const [pois, setPois] = useState<RankItem[]>([]);
  const [poiTitle, setPoiTitle] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; status: string; verified: boolean; message: string } | null>(null);
  const [draftTip, setDraftTip] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const savedTitle = localStorage.getItem(`${DRAFT_KEY}:title`);
    const savedContent = localStorage.getItem(`${DRAFT_KEY}:content`);
    if (savedTitle) setTitle(savedTitle);
    if (savedContent) setContent(savedContent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPoiTitle('');
    Promise.all([api.rank(city, '景点', 10), api.rank(city, '美食', 10)])
      .then(([a, b]) => setPois([...a.items, ...b.items]))
      .catch(() => setPois([]));
  }, [city]);

  // 话题推荐（按城市生成；点选追加进正文，随笔记一起提交）
  const topicList = useMemo(() => ([
    `#${city}周末去哪浪`,
    `#${city}行程路线推荐`,
    `#${city}美食探店`,
    `#${city}小众玩法`,
  ]), [city]);

  function addTopic(t: string) {
    if (content.includes(t)) {
      setContent(content.replace(t, '').replace(/\s{2,}/g, ' ').trim());
      return;
    }
    setContent((c) => (c.trim() ? `${c.trimEnd()} ${t}` : t));
  }

  function pickImages(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.size <= 5 * 1024 * 1024);
    const oversize = Array.from(list).length - picked.length;
    setFiles((prev) => [...prev, ...picked].slice(0, MAX_IMAGES));
    setPreviews((prev) => [...prev, ...picked.map((f) => URL.createObjectURL(f))].slice(0, MAX_IMAGES));
    if (oversize > 0) alert(`${oversize}张图片超过5MB已跳过`);
  }

  function removeImage(idx: number) {
    URL.revokeObjectURL(previews[idx]);
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => prev.filter((_, i) => i !== idx));
  }

  // 存草稿：标题/正文/城市存本机，图片不落盘（刷新后可续写）
  function saveDraft() {
    localStorage.setItem(`${DRAFT_KEY}:title`, title);
    localStorage.setItem(`${DRAFT_KEY}:content`, content);
    localStorage.setItem(`${DRAFT_KEY}:city`, city);
    setDraftTip(`草稿已保存${title || content ? '（标题/正文/地点设置）' : ''}`);
    setTimeout(() => setDraftTip(''), 2500);
  }

  function clearDraftStorage() {
    ['title', 'content', 'city'].forEach((k) => localStorage.removeItem(`${DRAFT_KEY}:${k}`));
  }

  async function submit() {
    if (!title.trim() || !content.trim()) {
      alert('请填写标题、正文，并至少关联一个地点'); return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      // 逐张上传图片得URL（GN-04），再提交笔记
      const urls: string[] = [];
      for (const f of files) {
        const r = await api.uploadImage(f);
        urls.push(r.url);
      }
      const r = await api.addGuide({
        title, content, cover: '🏞️', images: urls,
        poi_title: poiTitle, poi_city: city,
        author: user?.nickname || '旅行者',
      });
      setResult(r);
      if (r.ok) {
        setTitle(''); setContent(''); setFiles([]); setPreviews([]);
        clearDraftStorage();
        onPublished?.();
      }
    } catch (e) {
      alert(`发布失败：${(e as Error).message}`);
    }
    setSubmitting(false);
  }

  const today = new Date();
  const shotDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <div className="pub-page">
      {/* 顶栏：返回 + 存草稿/发布（图四式） */}
      <div className="pub-topbar">
        <button className="pub-close" title="关闭并返回" onClick={() => onClose?.()}>‹</button>
        <div className="pub-top-actions">
          <button className="pub-draft-txt" onClick={saveDraft}>存草稿</button>
          <button className="pub-publish-pill" onClick={submit} disabled={submitting || uploading}>
            {submitting ? '发布中…' : '发布'}
          </button>
        </div>
      </div>

      {/* 标题 + 正文（平铺，图四式） */}
      <input className="pub-title-plain" value={title} maxLength={50}
             onChange={(e) => setTitle(e.target.value)}
             placeholder="添加标题" />
      <textarea className="pub-content-plain" value={content} maxLength={1000}
                onChange={(e) => setContent(e.target.value)}
                placeholder="选此刻的碎片放在首位，再添加一个恰当的标题，你的笔记会更容易被推荐哦~" />
      <div className="pub-opt-hint">写文字，有机会评为优选笔记</div>

      {/* 图片行：缩略图 + 添加块 */}
      <div className="pub-thumbs" style={{ marginBottom: 14 }}>
        {previews.map((p, i) => (
          <span className="pub-thumb" key={i}>
            <img src={p} alt={`图片${i + 1}`} />
            <button className="pub-thumb-del" title="删除" onClick={() => removeImage(i)}>✕</button>
          </span>
        ))}
        {files.length < MAX_IMAGES && (
          <button className="pub-add-tile" onClick={() => fileRef.current?.click()}>
            ＋
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple
             style={{ display: 'none' }}
             onChange={(e) => { pickImages(e.target.files); e.target.value = ''; }} />

      {/* 你在哪（地点）行 */}
      <div className="pub-field">
        <span className="pub-field-ico"><PinIcon /></span>
        <select value={city} onChange={(e) => setCity(e.target.value)} style={{ flex: '0 0 72px' }} title="城市">
          {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={poiTitle} onChange={(e) => setPoiTitle(e.target.value)} style={{ paddingLeft: 2 }}>
          <option value="">你在哪（选填·从榜单地点中选）</option>
          {pois.map((p, i) => <option key={i} value={p.name}>{p.name}</option>)}
        </select>
        <span className="arr">›</span>
      </div>

      {/* 添加话题行 + 推荐话题（点选追加进正文） */}
      <button type="button" className="pub-field" onClick={() => setTopicsOpen(!topicsOpen)}>
        <span className="pub-field-ico">#</span>
        <span className="pub-field-label">添加话题<span className="sub">（推荐）</span></span>
        <span className="arr">{topicsOpen ? '⌄' : '›'}</span>
      </button>
      {topicsOpen && (
        <div className="pub-topics">
          {topicList.map((t) => (
            <button key={t} className={`pub-topic-chip ${content.includes(t) ? 'on' : ''}`}
                    onClick={() => addTopic(t)}>
              {t}
            </button>
          ))}
        </div>
      )}

      {/* 拍摄信息行（图四式） */}
      <div className="pub-meta">
        <span className="pub-meta-date">📷 拍摄于 {shotDate}</span>
        <button onClick={() => alert('定时发布即将上线，敬请期待')}>
          <ClockIcon /> 前往设定
        </button>
        <button onClick={() => alert('水印功能即将上线，敬请期待')}>⊕ 添加水印</button>
      </div>

      {result && (
        <div className="issues" style={{ marginTop: 12 }}>
          {result.ok ? '✓ ' : '⚠ '}{result.message}
          {result.ok && (result.verified
            ? ' · 系统数据验证到访，已授予「已验证到访」徽章（PRD 5.8）'
            : ' · 暂无到访数据凭证，标记为「用户自述」')}
        </div>
      )}
      {draftTip && <div className="hint" style={{ marginTop: 10 }}>{draftTip}</div>}
    </div>
  );
}
