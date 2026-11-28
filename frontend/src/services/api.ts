import type {
  AssembleItemIn, AssistantResp, ChecklistRow, ExpenseList, GuideDetail, GuideRow, Health,
  PhotoSuggestion, PlanResponse, PoiOption,
  RankItem, TripDetail, TripSummary,
} from '../types';
import type { UserInfo } from './session';

// BASE为空时走Vite代理（开发）；部署时经VITE_API_BASE指向公网后端
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '';

async function unwrap<T>(r: Response): Promise<T> {
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error((body as { detail?: string }).detail || `HTTP ${r.status}`);
  }
  return r.json() as Promise<T>;
}

async function get<T>(path: string): Promise<T> {
  return unwrap<T>(await fetch(`${BASE}${path}`));
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  return unwrap<T>(await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

async function put<T>(path: string, body?: unknown): Promise<T> {
  return unwrap<T>(await fetch(`${BASE}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

export const api = {
  health: () => get<Health>('/api/health'),
  plan: (query: string) => post<PlanResponse>('/api/plan', { query }),
  saveTrip: (payload: {
    destination: string; start_date: string; days: number; companions: string;
    total_budget: number; total_est_cost: number; source: string;
    plan: PlanResponse['days'];
  }) => post<{ ok: boolean; trip_id: number; title: string }>('/api/trips', payload),
  trips: () => get<TripSummary[]>('/api/trips'),
  tripDetail: (id: number) => get<TripDetail>(`/api/trips/${id}`),
  finishTrip: (id: number) =>
    post<{ ok: boolean; status: string; diary_text: string }>(`/api/trips/${id}/finish`),
  expenses: (tripId?: number | null) =>
    get<ExpenseList>(`/api/expenses${tripId ? `?trip_id=${tripId}` : ''}`),
  addExpense: (payload: {
    trip_id: number | null; amount: number; currency: string;
    category: string; merchant: string; note: string;
  }) => post<{ ok: boolean; amount_cny: number; associated_poi: string }>('/api/expenses', payload),
  photoExpense: async (file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return unwrap<PhotoSuggestion>(await fetch(`${BASE}/api/expenses/photo`, { method: 'POST', body: fd }));
  },
  deleteExpense: (id: number) =>
    fetch(`${BASE}/api/expenses/${id}`, { method: 'DELETE' }).then((r) => unwrap<{ ok: boolean; id: number }>(r)),
  alternatives: (city: string, type: string, exclude: string) =>
    get<{ ok: boolean; realtime: boolean; items: PoiOption[] }>(
      `/api/poi/alternatives?city=${encodeURIComponent(city)}&type=${type}&exclude=${encodeURIComponent(exclude)}`,
    ),
  poiSearch: (city: string, keyword: string) =>
    get<{ ok: boolean; realtime: boolean; items: PoiOption[] }>(
      `/api/poi/search?city=${encodeURIComponent(city)}&keyword=${encodeURIComponent(keyword)}`,
    ),
  rank: (city: string, type = '景点', count = 6) =>
    get<{ ok: boolean; realtime: boolean; city: string; items: RankItem[] }>(
      `/api/rank?city=${encodeURIComponent(city)}&type=${encodeURIComponent(type)}&count=${count}`,
    ),
  guides: (city?: string) =>
    get<{ ok: boolean; items: GuideRow[] }>(
      `/api/guides${city ? `?city=${encodeURIComponent(city)}` : ''}`,
    ),
  guideDetail: (id: number) => get<GuideDetail>(`/api/guides/${id}`),
  addGuide: (payload: {
    title: string; content: string; cover: string; images: string[];
    poi_title: string; poi_city: string; author: string;
  }) => post<{ ok: boolean; guide_id: number; status: string; verified: boolean; message: string }>('/api/guides', payload),
  likeGuide: (id: number, clientId: string) =>
    post<{ ok: boolean; liked: boolean; likes: number }>(`/api/guides/${id}/like`, { client_id: clientId }),
  assemble: (payload: { destination: string; days: number; companions: string; pois: AssembleItemIn[] }) =>
    post<PlanResponse>('/api/itineraries/assemble', payload),
  assistant: (message: string, tripId?: number | null) =>
    post<AssistantResp>('/api/assistant/chat', { message, trip_id: tripId ?? null }),
  requestCode: (phone: string) =>
    post<{ ok: boolean; message: string; demo_code: string }>('/api/auth/request-code', { phone }),
  login: (phone: string, code: string) =>
    post<UserInfo>('/api/auth/login', { phone, code }),
  me: (token: string) => get<UserInfo>(`/api/auth/me?token=${encodeURIComponent(token)}`),
  logout: (token: string) => post<{ ok: boolean }>(`/api/auth/logout?token=${encodeURIComponent(token)}`),
  updateMe: (nickname: string, token: string) =>
    put<UserInfo>(`/api/users/me?token=${encodeURIComponent(token)}`, { nickname }),
  uploadAvatar: async (file: File, token: string) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return unwrap<UserInfo>(await fetch(`${BASE}/api/users/avatar?token=${encodeURIComponent(token)}`, {
      method: 'POST', body: fd,
    }));
  },
  uploadImage: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return unwrap<{ ok: boolean; url: string }>(await fetch(`${BASE}/api/upload`, {
      method: 'POST', body: fd,
    }));
  },
  checklists: (tripId: number) =>
    get<{ ok: boolean; items: ChecklistRow[] }>(`/api/checklists?trip_id=${tripId}`),
  toggleChecklist: (itemId: number) =>
    fetch(`${BASE}/api/checklists/${itemId}/toggle`, {
      method: 'PUT',
    }).then((r) => unwrap<{ ok: boolean; id: number; checked: boolean }>(r)),
  addChecklist: (payload: { trip_id: number; category: string; title: string; remind_days?: number }) =>
    post<{ ok: boolean; id: number; category: string; title: string; checked: boolean; remind_days: number }>(
      '/api/checklists', payload),
  editChecklist: (itemId: number, title: string) =>
    fetch(`${BASE}/api/checklists/${itemId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }),
    }).then((r) => unwrap<{ ok: boolean; id: number; title: string }>(r)),
  deleteChecklist: (itemId: number) =>
    fetch(`${BASE}/api/checklists/${itemId}`, { method: 'DELETE' })
      .then((r) => unwrap<{ ok: boolean; id: number }>(r)),
  renameChecklistGroup: (tripId: number, fromName: string, toName: string) =>
    put<{ ok: boolean; updated: number; group: string }>(
      `/api/trips/${tripId}/checklist-groups`, { from_name: fromName, to_name: toName }),
  addTripItem: (tripId: number, payload: {
    title: string; day_index: number; time_slot: string;
    type?: string; lng?: number; lat?: number; est_cost?: number;
  }) =>
    post<{ ok: boolean; item_id: number; day_index: number; time_slot: string; title: string }>(
      `/api/trips/${tripId}/items`, payload),
};
