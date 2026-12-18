/**
 * main.js - 全体制御・イベント設定（室岡担当）
 *
 * file:// で index.html を直接開いても動くよう、ESモジュール
 * （type="module" は file:// ではCORSでブロックされる）ではなく
 * 通常スクリプトとして読み込む。各モジュールは index.html で
 * このファイルより前に読み込まれ、グローバルに定義される。
 */
document.addEventListener('DOMContentLoaded', async () => {
  let registeredTracks = Storage.getRegisteredTracks();

  // 要素取得
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  const registeredContainer = document.getElementById('registered-tracks');
  const recommendContainer = document.getElementById('recommendations');
  const clusterContainer = document.getElementById('clusters');
  const playlistContainer = document.getElementById('playlist');

  const apiKeyModal = document.getElementById('api-key-modal');
  const apiKeyBtn = document.getElementById('open-api-modal-btn');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const saveKeyBtn = document.getElementById('save-key-btn');
  const apiKeyInput = document.getElementById('api-key-input');

  // 初期化
  apiKeyInput.value = Storage.getApiKey();
  await SpotifyAPI.init();

  // AI要約は追加/削除のたびに即呼ばず、操作が落ち着いてから1回だけ呼ぶ。
  // シーケンス番号で、古い応答が新しい表示を上書きしないようにする。
  let aiTimer = null;
  let aiSeq = 0;

  function scheduleAiSummary(analysis) {
    const seq = ++aiSeq;
    clearTimeout(aiTimer);
    aiTimer = setTimeout(async () => {
      const aiResult = await AIProvider.generateSummary(analysis, Storage.getApiKey());
      if (seq !== aiSeq) return; // より新しい更新があるので捨てる
      UI.renderAnalysis(analysis, aiResult);
    }, 600);
  }

  // 更新処理
  async function updateApp() {
    Storage.saveRegisteredTracks(registeredTracks);
    const registeredIds = registeredTracks.map(t => t.id);

    // 1. 検索結果更新
    const query = searchInput.value;
    const searchList = await SpotifyAPI.searchTracks(query);
    UI.renderSearchResults(searchResults, searchList, registeredIds, handleAddTrack);

    // 2. 登録楽曲リスト更新
    UI.renderRegisteredTracks(registeredContainer, registeredTracks, handleRemoveTrack);

    // 3. 分析処理（グラフは即時、AI要約はデバウンス）
    const analysis = Analyzer.analyze(registeredTracks);
    if (analysis) {
      UI.renderAnalysis(analysis, null);
      scheduleAiSummary(analysis);

      // 4. おすすめ曲の生成
      const allCandidates = await SpotifyAPI.getAllCandidates();
      const recommendations = Analyzer.getRecommendations(registeredTracks, allCandidates);
      UI.renderRecommendations(recommendContainer, recommendations);

      // 5. クラスタリングとプレイリスト（セトリ）
      UI.renderClusters(clusterContainer, Analyzer.clusterTracks(registeredTracks));
      UI.renderPlaylist(playlistContainer, registeredTracks, recommendations);
    } else {
      aiSeq++; // 進行中のAI応答を無効化
      clearTimeout(aiTimer);
      UI.renderAnalysis(null, null);
      UI.renderRecommendations(recommendContainer, []);
      UI.renderClusters(clusterContainer, []);
      UI.renderPlaylist(playlistContainer, [], []);
    }
  }

  // イベントハンドラ
  function handleAddTrack(track) {
    if (!registeredTracks.some(t => t.id === track.id)) {
      registeredTracks.push(track);
      updateApp();
    }
  }

  function handleRemoveTrack(trackId) {
    registeredTracks = registeredTracks.filter(t => t.id !== trackId);
    updateApp();
  }

  let searchSeq = 0;
  searchInput.addEventListener('input', async () => {
    const seq = ++searchSeq;
    const query = searchInput.value;
    const searchList = await SpotifyAPI.searchTracks(query);
    if (seq !== searchSeq) return;
    UI.renderSearchResults(searchResults, searchList, registeredTracks.map(t => t.id), handleAddTrack);
  });

  // モーダル制御（ボタン・背景クリック・Escキーで閉じられる）
  function closeModal() {
    apiKeyModal.classList.remove('active');
  }
  apiKeyBtn.addEventListener('click', () => apiKeyModal.classList.add('active'));
  closeModalBtn.addEventListener('click', closeModal);
  apiKeyModal.addEventListener('click', (event) => {
    if (event.target === apiKeyModal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && apiKeyModal.classList.contains('active')) {
      closeModal();
    }
  });
  saveKeyBtn.addEventListener('click', () => {
    Storage.setApiKey(apiKeyInput.value);
    closeModal();
    updateApp();
  });

  // 初回描画
  updateApp();
});
