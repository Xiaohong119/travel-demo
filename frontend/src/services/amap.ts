// 高德JS API共享加载器：MapTab画图与发现页PlaceSearch补图共用，避免重复注入
let amapKey = '';

export function setAmapKey(key: string) {
  amapKey = key;
}

export function loadAMap(): Promise<any> {
  const w = window as any;
  if (w.AMap) return Promise.resolve(w.AMap);
  if (!amapKey) return Promise.reject(new Error('未配置高德Key'));
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://webapi.amap.com/maps?v=1.4.15&key=${amapKey}`;
    s.onload = () => resolve(w.AMap);
    s.onerror = () => reject(new Error('高德JS脚本加载失败'));
    document.head.appendChild(s);
  });
}
