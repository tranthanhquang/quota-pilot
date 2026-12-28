import type { Identity, QuotaSnapshot } from '../types/index.js';

export interface QuotaProvider {
  login(onUrl: (url: string, userCode?: string) => void, deviceAuth?: boolean): Promise<Identity>;
  identity(): Promise<Identity>;
  quota(): Promise<QuotaSnapshot>;
  test(): Promise<string>;
  logout(): Promise<void>;
  close(): Promise<void>;
}

export type ProviderFactory = (profile: string) => Promise<QuotaProvider>;
