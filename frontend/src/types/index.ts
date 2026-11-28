// 类型定义：与后端Pydantic模型一一对应（hello-agents第13章"自底向上数据建模"思想）
export interface PlanItem {
  time_slot: string;
  title: string;
  type: string;
  est_cost: number;
  transport: string;
  note: string;
  poi_id: string;
  lng?: number;
  lat?: number;
}

export interface PlanDay {
  day_index: number;
  items: PlanItem[];
}

export interface PlanResponse {
  ok?: boolean;
  message?: string;
  source: string; // ai / template / blocked
  degraded: boolean;
  params: Record<string, unknown>;
  destination: string;
  days: PlanDay[];
  total_est_cost: number;
  issues: string[];
}

export interface TripSummary {
  id: number;
  title: string;
  destination: string;
  start_date: string;
  days: number;
  companions: string;
  status: string;
  total_budget: number;
  total_est_cost: number;
  spent_cny: number;
}

export interface TripDetailItem extends PlanItem {
  day_index: number;
}

export interface TripDetail extends TripSummary {
  diary_text: string;
  items: TripDetailItem[];
  checklist: ChecklistRow[];
}

export interface ChecklistRow {
  id: number;
  category: string;
  title: string;
  checked: boolean;
  remind_days: number;
}

export interface ExpenseRow {
  id: number;
  trip_id: number;
  amount: number;
  currency: string;
  amount_cny: number;
  category: string;
  merchant: string;
  poi_title: string;
  note: string;
  created_at: string;
}

export interface ExpenseList {
  ok: boolean;
  total_cny: number;
  category_sums: Record<string, number>;
  items: ExpenseRow[];
}

export interface PoiOption {
  poi_id: string;
  title: string;
  lng: number;
  lat: number;
  open: string;
  est_cost: number;
  source: string; // amap / seed
}

export interface PhotoSuggestion {
  ok: boolean;
  message: string;
  merchant: string;
  amount: number;
  category: string;
  expense_date: string;
}

export interface RankItem {
  name: string;
  address: string;
  rating: number | null;
  lng: number;
  lat: number;
  image?: string; // 高德photos字段，缺失时前端用分类兜底占位图（RNK-02）
}

export interface GuideRow {
  id: number;
  title: string;
  summary: string;
  cover: string;
  images: string[]; // 上传图片URL，封面取第一张（GN-04）
  poi_title: string;
  poi_city: string;
  author: string;
  verified: boolean;
  likes: number;
  created_at: string;
}

export interface GuideDetail extends GuideRow {
  content: string;
  poi: { lng: number; lat: number } | null;
  report: string;
}

export interface AssembleItemIn {
  poi_id?: string;
  title: string;
  type: string; // sight / meal
  lng?: number;
  lat?: number;
  est_cost?: number;
  open?: string;
}

export interface AssistantResp {
  ok: boolean;
  intent: string; // plan/rank/expenses/chat/blocked/quota
  reply: string;
  plan?: PlanResponse;
  rank?: { ok: boolean; realtime: boolean; city: string; items: RankItem[] };
  expenses?: { total_cny: number; category_sums: Record<string, number> };
  quota_left: number;
}

export interface Health {
  status: string;
  app: string;
  llm_configured: boolean;
  amap_configured: boolean;
  amap_key: string;
  db: string;
}
