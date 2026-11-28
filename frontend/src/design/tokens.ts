// 途伴设计令牌 · TS常量（与tokens.css一一对应，供组件/图表内联样式引用）
// 规则：禁止在组件里硬编码色值，一律引用此处或CSS变量（设计规范9章）

export const COLORS = {
  primary: '#FFD93D',
  primaryDeep: '#F5C518',
  primaryText: '#A67B00',
  primarySoft: '#FDE974',
  accentBrown: '#8A6D1A',

  bgGradient: 'linear-gradient(180deg, #FDF3D0 0%, #FEFBF2 30%, #FDFDFD 100%)',
  surface: '#FFFFFF',
  bgSub: '#FDF6E0',

  gray900: '#1F1F1F',
  gray600: '#666666',
  gray400: '#999999',
  gray300: '#BFBFBF',
  gray200: '#EEEEEE',
  gray100: '#F5F5F5',

  income: '#81A023',
  incomeDeep: '#5F8520',
  incomeSoft: '#EAF2DC',
  expense: '#F4663C',
  warning: '#FF9800',
  danger: '#E53935',
} as const;

export const CATEGORY_COLORS = {
  餐饮: { bg: '#FFF6D9', main: '#F7C948' },
  交通: { bg: '#E3F2FD', main: '#64B5F6' },
  住宿: { bg: '#F3E5F5', main: '#BA68C8' },
  门票: { bg: '#E8F5E9', main: '#81C784' },
  购物: { bg: '#FCE4EC', main: '#F06292' },
  其他: { bg: '#F5F5F5', main: '#BDBDBD' },
} as const;

export const RADIUS = {
  card: 20,
  icon: 16,
  tag: 8,
  pill: 999,
} as const;

export const SPACING = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 20, s6: 24, s8: 32 } as const;

export const TYPE = {
  size: { display: 36, h1: 28, h2: 22, h3: 18, bodyLg: 16, body: 14, caption: 12, label: 11 },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
  lineHeight: { amount: 1.2, title: 1.3, body: 1.55 },
  family:
    '"PingFang SC", "MiSans", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
} as const;

export const SHADOW = {
  card: '0 4px 16px rgba(89, 74, 0, 0.06)',
  float: '0 6px 20px rgba(89, 74, 0, 0.12)',
} as const;
