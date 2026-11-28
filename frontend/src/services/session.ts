export interface UserInfo {
  id: number;
  phone: string;
  nickname: string;
  avatar_url: string;
  token?: string | null;
}

const KEY = 'tuban_user';

export const session = {
  get: (): UserInfo | null => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null') as UserInfo | null;
    } catch {
      return null;
    }
  },
  save: (u: UserInfo) => {
    localStorage.setItem(KEY, JSON.stringify(u));
    window.dispatchEvent(new Event('tuban-user'));
  },
  clear: () => {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event('tuban-user'));
  },
};
