declare global {
  interface Window {
    STUDY_HUB_API_URL?: string;
  }
}

const configuredApiUrl = typeof window === 'undefined'
  ? undefined
  : window.STUDY_HUB_API_URL;

export const API_BASE_URL = (configuredApiUrl?.trim() || 'http://127.0.0.1:8000')
  .replace(/\/+$/, '');
