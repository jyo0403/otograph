/**
 * analyzer.js - 楽曲データの分析 & おすすめ選定モジュール（村上担当）
 *
 * おすすめ選定の改善点:
 * - ジャンル / 年代の一致点は「登録曲に占める比率」で重み付けする
 *   （好みの強さがスコアに反映される）
 * - 同一アーティストはおすすめ枠の中で最大2曲までに制限し、偏りを防ぐ
 * - 4曲中1曲は「新しい出会い枠」として、未登録ジャンルから
 *   年代・アーティスト傾向に近い曲を選ぶ
 * - 理由文に比率などの具体的な数字を入れる
 */
export const Analyzer = {
  analyze(registeredTracks) {
    if (!registeredTracks || registeredTracks.length === 0) {
      return null;
    }

    const genreCounts = {};
    const eraCounts = {};
    const artistCounts = {};

    registeredTracks.forEach(track => {
      genreCounts[track.genre] = (genreCounts[track.genre] || 0) + 1;

      const era = `${Math.floor(track.year / 10) * 10}年代`;
      eraCounts[era] = (eraCounts[era] || 0) + 1;

      artistCounts[track.artist] = (artistCounts[track.artist] || 0) + 1;
    });

    const total = registeredTracks.length;
    const toRatios = counts => Object.entries(counts)
      .map(([name, count]) => ({ name, count, ratio: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const topGenres = toRatios(genreCounts);
    const topEras = toRatios(eraCounts);
    const topArtists = Object.entries(artistCounts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);

    return { totalCount: total, topGenres, topEras, topArtists };
  },

  getRecommendations(registeredTracks, allCandidates, limit = 4) {
    if (!registeredTracks || registeredTracks.length === 0) return [];

    const regIds = new Set(registeredTracks.map(t => t.id));
    const analysis = this.analyze(registeredTracks);
    const genreRatio = new Map(analysis.topGenres.map(g => [g.name, g.ratio]));
    const eraRatio = new Map(analysis.topEras.map(e => [e.name, e.ratio]));
    const knownArtists = new Set(analysis.topArtists);

    const scored = allCandidates
      .filter(t => !regIds.has(t.id))
      .map(track => {
        let score = 0;
        const reasons = [];

        // ジャンル: 比率で重み付け（最大40点）
        const gRatio = genreRatio.get(track.genre) || 0;
        if (gRatio > 0) {
          score += 40 * (gRatio / 100);
          reasons.push(`登録曲の${gRatio}%を占める「${track.genre}」の楽曲`);
        }

        // 同一アーティスト: 35点（従来の50点から抑制）
        if (knownArtists.has(track.artist)) {
          score += 35;
          reasons.push(`登録曲にある「${track.artist}」の別楽曲`);
        }

        // 年代: 比率で重み付け（最大20点）
        const trackEra = `${Math.floor(track.year / 10) * 10}年代`;
        const eRatio = eraRatio.get(trackEra) || 0;
        if (eRatio > 0) {
          score += 20 * (eRatio / 100);
          reasons.push(`よく聴く${trackEra}（登録曲の${eRatio}%）のリリース曲`);
        }

        return {
          ...track,
          _rawScore: score,
          _isNewGenre: gRatio === 0,
          matchScore: Math.round(Math.min(score + 30, 98)),
          reason: reasons.length > 0
            ? reasons.join(' / ') + ' に基づきマッチしました。'
            : 'あなたの好みの傾向に近い一曲です。'
        };
      })
      .sort((a, b) => b._rawScore - a._rawScore || a.title.localeCompare(b.title));

    // 同一アーティスト最大2曲までで上位を選ぶ
    const picked = [];
    const artistPickCount = {};
    for (const track of scored) {
      if (picked.length >= limit - 1) break;
      if ((artistPickCount[track.artist] || 0) >= 2) continue;
      artistPickCount[track.artist] = (artistPickCount[track.artist] || 0) + 1;
      picked.push(track);
    }

    // 最後の1枠は「新しい出会い枠」: 未登録ジャンルで最もスコアが高い曲。
    // 該当がなければ通常の上位曲で埋める。
    const pickedIds = new Set(picked.map(t => t.id));
    const discovery = scored.find(t => t._isNewGenre && !pickedIds.has(t.id))
      || scored.find(t => !pickedIds.has(t.id));
    if (discovery && picked.length < limit) {
      if (discovery._isNewGenre) {
        discovery.reason = `新しい出会い枠：まだ登録のない「${discovery.genre}」から、あなたの年代傾向に近い一曲です。`;
      }
      picked.push(discovery);
    }

    return picked.map(({ _rawScore, _isNewGenre, ...track }) => track);
  }
};
