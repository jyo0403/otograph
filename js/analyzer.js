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
 * - "R&B / J-Pop" のような複合ジャンルは分割して集計・マッチさせる
 */

// "R&B / J-Pop" -> ["R&B", "J-Pop"] のように複合ジャンルを分割する
function splitGenres(genre) {
  return String(genre || '')
    .split(/[/／,、]/)
    .map(g => g.trim())
    .filter(Boolean);
}

const Analyzer = {
  analyze(registeredTracks) {
    if (!registeredTracks || registeredTracks.length === 0) {
      return null;
    }

    const genreCounts = {};
    const eraCounts = {};
    const artistCounts = {};

    registeredTracks.forEach(track => {
      splitGenres(track.genre).forEach(genre => {
        genreCounts[genre] = (genreCounts[genre] || 0) + 1;
      });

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

    const analysis = { totalCount: total, topGenres, topEras, topArtists };
    analysis.commonPoints = this.commonPoints(analysis, registeredTracks);
    return analysis;
  },

  // 登録曲たちの共通点を箇条書き用テキストとして生成する（APIキー不要）
  commonPoints(analysis, registeredTracks) {
    const points = [];
    const top = analysis.topGenres[0];
    if (top) {
      points.push(`ジャンルは「${top.name}」が中心（登録曲の${top.ratio}%）`);
    }
    if (analysis.topGenres[1]) {
      const second = analysis.topGenres[1];
      points.push(`次点は「${second.name}」（${second.ratio}%）で、好みに幅がある`);
    }
    const era = analysis.topEras[0];
    if (era) {
      points.push(`リリース年代は${era.name}に集中（${era.ratio}%）`);
    }
    // 複数曲あるアーティストは共通点として明示する
    const artistCounts = {};
    registeredTracks.forEach(t => {
      artistCounts[t.artist] = (artistCounts[t.artist] || 0) + 1;
    });
    Object.entries(artistCounts)
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .forEach(([artist, count]) => {
        points.push(`「${artist}」の楽曲が${count}曲あり、繰り返し聴く傾向`);
      });
    if (points.length === 0) {
      points.push('まだ共通点を見つけるには曲数が少ない状態');
    }
    return points;
  },

  // 登録曲をメインジャンルでクラスタリングし、グループ名を
  // 「ジャンル × 中心年代」から生成する
  clusterTracks(registeredTracks) {
    if (!registeredTracks || registeredTracks.length === 0) return [];

    const groups = new Map();
    registeredTracks.forEach(track => {
      const genre = splitGenres(track.genre)[0] || 'その他';
      if (!groups.has(genre)) groups.set(genre, []);
      groups.get(genre).push(track);
    });

    return [...groups.entries()]
      .map(([genre, tracks]) => {
        const eraCounts = {};
        tracks.forEach(t => {
          const era = `${Math.floor(t.year / 10) * 10}年代`;
          eraCounts[era] = (eraCounts[era] || 0) + 1;
        });
        const mainEra = Object.entries(eraCounts)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
        return {
          name: `${genre} × ${mainEra}クラスター`,
          genre,
          era: mainEra,
          tracks,
          ratio: Math.round((tracks.length / registeredTracks.length) * 100)
        };
      })
      .sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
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

        // ジャンル: 複合ジャンルを分割し、最も比率の高い一致で
        // 比率重み付け（最大40点）
        let gRatio = 0;
        let matchedGenre = null;
        splitGenres(track.genre).forEach(genre => {
          const ratio = genreRatio.get(genre) || 0;
          if (ratio > gRatio) {
            gRatio = ratio;
            matchedGenre = genre;
          }
        });
        if (gRatio > 0) {
          score += 40 * (gRatio / 100);
          reasons.push(`登録曲の${gRatio}%を占める「${matchedGenre}」の楽曲`);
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
