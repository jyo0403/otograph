/**
 * ui.js - 画面描画 & インタラクションモジュール（秋永担当）
 */

// innerHTML に差し込む文字列は必ずここを通す（XSS対策）。
// 曲名・アーティスト名・AI生成文など、外部由来の文字列が
// そのまま HTML として解釈されないようにする。
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ジャケット画像が読み込めないときの代替画像（外部ファイル不要のSVG）
const COVER_FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">' +
  '<rect width="100%" height="100%" fill="#2a2a3e"/>' +
  '<text x="50%" y="54%" font-size="96" text-anchor="middle">🎵</text></svg>'
);

function coverImg(track) {
  return `<img src="${escapeHtml(track.cover)}" class="track-cover" alt="cover"
    onerror="this.onerror=null;this.src='${COVER_FALLBACK}'">`;
}

const UI = {
  renderSearchResults(container, tracks, registeredIds, onAdd) {
    container.innerHTML = '';
    if (tracks.length === 0) {
      container.innerHTML = '<p class="track-meta">該当する楽曲が見つかりませんでした。</p>';
      return;
    }

    tracks.forEach(track => {
      const isAdded = registeredIds.includes(track.id);
      const card = document.createElement('div');
      card.className = 'track-card';
      card.innerHTML = `
        ${coverImg(track)}
        <div class="track-info">
          <div class="track-title">${escapeHtml(track.title)}</div>
          <div class="track-meta">${escapeHtml(track.artist)} • ${escapeHtml(track.year)}</div>
        </div>
        <span class="badge">${escapeHtml(track.genre)}</span>
        <button class="btn-add" ${isAdded ? 'disabled style="opacity:0.3;"' : ''}>
          ${isAdded ? '✓' : '＋'}
        </button>
      `;

      if (!isAdded) {
        card.querySelector('.btn-add').addEventListener('click', () => onAdd(track));
      }
      container.appendChild(card);
    });
  },

  renderRegisteredTracks(container, tracks, onRemove) {
    container.innerHTML = '';
    if (tracks.length === 0) {
      container.innerHTML = '<p class="track-meta">楽曲がまだ登録されていません。左の検索から追加してください。</p>';
      return;
    }

    tracks.forEach(track => {
      const card = document.createElement('div');
      card.className = 'track-card';
      card.innerHTML = `
        ${coverImg(track)}
        <div class="track-info">
          <div class="track-title">${escapeHtml(track.title)}</div>
          <div class="track-meta">${escapeHtml(track.artist)}</div>
        </div>
        <span class="badge">${escapeHtml(track.genre)}</span>
        <button class="btn-remove">✕</button>
      `;
      card.querySelector('.btn-remove').addEventListener('click', () => onRemove(track.id));
      container.appendChild(card);
    });
  },

  renderAnalysis(analysis, aiResult) {
    const aiBox = document.getElementById('ai-result-box');
    const genreContainer = document.getElementById('genre-bars');
    const eraContainer = document.getElementById('era-bars');
    const commonContainer = document.getElementById('common-points');

    if (!analysis) {
      aiBox.innerHTML = '<p class="track-meta">楽曲を登録すると、好みの分析結果とAIキャッチコピーが表示されます。</p>';
      genreContainer.innerHTML = '';
      eraContainer.innerHTML = '';
      if (commonContainer) commonContainer.innerHTML = '';
      return;
    }

    // 楽曲たちの共通点（箇条書き）
    if (commonContainer) {
      commonContainer.innerHTML = (analysis.commonPoints || [])
        .map(point => `<li>${escapeHtml(point)}</li>`)
        .join('');
    }

    // AI言語化の表示（生成文もエスケープする）。
    // aiResult が null のときは生成待ち表示にして古い結果を残さない。
    if (aiResult) {
      aiBox.innerHTML = `
        <div class="ai-catchphrase">${escapeHtml(aiResult.catchphrase)}</div>
        <div class="ai-description">${escapeHtml(aiResult.description)}</div>
      `;
    } else {
      aiBox.innerHTML = '<p class="track-meta">好みを分析しています…</p>';
    }

    // ジャンルバー描画
    genreContainer.innerHTML = analysis.topGenres.slice(0, 3).map(g => `
      <div class="bar-item">
        <div class="bar-label"><span>${escapeHtml(g.name)}</span><span>${escapeHtml(g.ratio)}%</span></div>
        <div class="bar-bg"><div class="bar-fill" style="width: ${escapeHtml(g.ratio)}%;"></div></div>
      </div>
    `).join('');

    // 年代バー描画
    eraContainer.innerHTML = analysis.topEras.slice(0, 3).map(e => `
      <div class="bar-item">
        <div class="bar-label"><span>${escapeHtml(e.name)}</span><span>${escapeHtml(e.ratio)}%</span></div>
        <div class="bar-bg"><div class="bar-fill" style="width: ${escapeHtml(e.ratio)}%;"></div></div>
      </div>
    `).join('');
  },

  renderRecommendations(container, recommendations) {
    container.innerHTML = '';
    if (recommendations.length === 0) {
      container.innerHTML = '<p class="track-meta">楽曲を登録すると、おすすめ曲が表示されます。</p>';
      return;
    }

    recommendations.forEach(rec => {
      const card = document.createElement('div');
      card.className = 'recommend-card';
      card.innerHTML = `
        <div class="track-card" style="background:transparent; padding:0;">
          ${coverImg(rec)}
          <div class="track-info">
            <div class="track-title">${escapeHtml(rec.title)}</div>
            <div class="track-meta">${escapeHtml(rec.artist)} • ${escapeHtml(rec.year)}</div>
          </div>
          <span class="badge" style="background:rgba(236,72,153,0.2); color:#f472b6;">マッチ度 ${escapeHtml(rec.matchScore)}%</span>
        </div>
        <div class="reason-box">💡 <b>選出理由:</b> ${escapeHtml(rec.reason)}</div>
      `;
      container.appendChild(card);
    });
  }
,
  // ジャンル×年代クラスターのグループ表示
  renderClusters(container, clusters) {
    if (!container) return;
    container.innerHTML = '';
    if (!clusters || clusters.length === 0) {
      container.innerHTML = '<p class="track-meta">楽曲を登録すると、好みのグループ分けが表示されます。</p>';
      return;
    }
    clusters.forEach(cluster => {
      const card = document.createElement('div');
      card.className = 'recommend-card';
      card.innerHTML = `
        <div class="track-title">${escapeHtml(cluster.name)}
          <span class="badge">${escapeHtml(cluster.tracks.length)}曲 / ${escapeHtml(cluster.ratio)}%</span>
        </div>
        ${cluster.tracks.map(track => `
          <div class="track-card" style="background:transparent; padding:4px 0;">
            ${coverImg(track)}
            <div class="track-info">
              <div class="track-title">${escapeHtml(track.title)}</div>
              <div class="track-meta">${escapeHtml(track.artist)} • ${escapeHtml(track.year)}</div>
            </div>
          </div>`).join('')}
      `;
      container.appendChild(card);
    });
  },

  // 入力曲＋おすすめ曲のプレイリスト（セトリ）表示
  renderPlaylist(container, registeredTracks, recommendations) {
    if (!container) return;
    container.innerHTML = '';
    const items = [
      ...registeredTracks.map(track => ({ track, isRecommendation: false })),
      ...(recommendations || []).map(track => ({ track, isRecommendation: true }))
    ];
    if (items.length === 0) {
      container.innerHTML = '<p class="track-meta">楽曲を登録すると、入力曲とおすすめ曲をまとめたプレイリストが表示されます。</p>';
      return;
    }
    items.forEach(({ track, isRecommendation }, index) => {
      const card = document.createElement('div');
      card.className = 'track-card';
      card.innerHTML = `
        <span class="badge">${index + 1}</span>
        ${coverImg(track)}
        <div class="track-info">
          <div class="track-title">${escapeHtml(track.title)}</div>
          <div class="track-meta">${escapeHtml(track.artist)} • ${escapeHtml(track.year)}</div>
        </div>
        ${isRecommendation
          ? '<span class="badge" style="background:rgba(236,72,153,0.2); color:#f472b6;">おすすめ</span>'
          : '<span class="badge">入力曲</span>'}
      `;
      container.appendChild(card);
    });
  }
};
