import type { MdApi } from '@shared/ipcContract';

declare global {
  interface Window {
    mdApi: MdApi;
  }
}

export {};
