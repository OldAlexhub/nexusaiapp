import { create } from 'zustand';
export type Session = {
  baseUrl: string;
  token: string;
  ownerId: string;
  name: string;
};
export const useApp = create<{
  session: Session | null;
  ready: boolean;
  offline: boolean;
  pending: number;
  language: 'en' | 'ar' | 'ar-EG';
  theme: 'system' | 'light' | 'dark';
  set: (
    v: Partial<{
      session: Session | null;
      ready: boolean;
      offline: boolean;
      pending: number;
      language: 'en' | 'ar' | 'ar-EG';
      theme: 'system' | 'light' | 'dark';
    }>,
  ) => void;
}>(set => ({
  session: null,
  ready: false,
  offline: false,
  pending: 0,
  language: 'en',
  theme: 'system',
  set,
}));
