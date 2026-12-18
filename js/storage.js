/**
 * storage.js - LocalStorage 管理モジュール
 */
const STORAGE_KEYS = {
  GEMINI_KEY: 'otograph_gemini_api_key',
  SPOTIFY_TOKEN: 'otograph_spotify_token',
  REGISTERED_TRACKS: 'otograph_registered_tracks'
};

const Storage = {
  getApiKey() {
    return localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || '';
  },
  setApiKey(key) {
    localStorage.setItem(STORAGE_KEYS.GEMINI_KEY, String(key || '').trim());
  },
  getRegisteredTracks() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.REGISTERED_TRACKS);
      if (!data) return [];
      const parsed = JSON.parse(data);
      // 壊れたデータ（配列でない・要素が曲でない）で落ちないよう検証する
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(track =>
        track && typeof track === 'object' &&
        typeof track.id === 'string' &&
        typeof track.title === 'string' &&
        typeof track.artist === 'string');
    } catch (e) {
      return [];
    }
  },
  saveRegisteredTracks(tracks) {
    localStorage.setItem(STORAGE_KEYS.REGISTERED_TRACKS, JSON.stringify(tracks));
  }
};
