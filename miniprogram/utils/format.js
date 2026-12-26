const SHARDS = [
  { value: 'steam', label: 'PC / Steam' },
  { value: 'psn', label: 'PlayStation' },
  { value: 'xbox', label: 'Xbox' },
  { value: 'kakao', label: 'Kakao' },
];

const MODE_LABELS = {
  solo: '单排',
  duo: '双排',
  squad: '四排',
  'solo-fpp': '单排 FPP',
  'duo-fpp': '双排 FPP',
  'squad-fpp': '四排 FPP',
};

const MAP_LABELS = {
  Baltic_Main: '艾伦格',
  Desert_Main: '米拉玛',
  Savage_Main: '萨诺',
  DihorOtok_Main: '维寒迪',
  Heaven_Main: '帕拉莫',
  Tiger_Main: '泰戈',
  Kiki_Main: '基基',
  Deston_Main: '帝斯顿',
  Rondo_Main: '荣都',
};

const BAN_LABELS = {
  Innocent: '状态正常',
  TemporarilyBanned: '临时封禁',
  PermanentBan: '永久封禁',
};

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function modeLabel(mode) {
  return MODE_LABELS[mode] || mode || '未知模式';
}

function mapLabel(mapName) {
  return MAP_LABELS[mapName] || mapName || '未知地图';
}

function banLabel(banType) {
  return BAN_LABELS[banType] || banType || '未知状态';
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)} 分 ${pad2(total % 60)} 秒`;
}

function formatMatchTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Turns the backend season stats into rows and cards ready for the template. */
function buildSeasonView(season) {
  const gameModeStats = (season && season.gameModeStats) || {};
  const keys = Object.keys(gameModeStats).filter((key) => (gameModeStats[key].roundsPlayed || 0) > 0);
  if (!keys.length) return { tabs: [], active: null };

  const tabs = keys.map((key) => {
    const s = gameModeStats[key];
    const rounds = s.roundsPlayed || 0;
    const wins = s.wins || 0;
    const kills = s.kills || 0;
    const deaths = s.deaths || 0;
    return {
      key,
      label: modeLabel(key),
      cards: [
        { label: '场次', value: `${rounds}` },
        { label: '吃鸡', value: `${wins}` },
        { label: '吃鸡率', value: `${rounds ? ((wins / rounds) * 100).toFixed(1) : '0.0'}%` },
        { label: 'K/D', value: (deaths ? kills / deaths : kills).toFixed(2) },
      ],
      rows: [
        { label: '前十率', value: `${rounds ? (((s.top10s || 0) / rounds) * 100).toFixed(1) : '0.0'}%` },
        { label: '场均伤害', value: (rounds ? (s.damageDealt || 0) / rounds : 0).toFixed(1) },
        { label: '场均击杀', value: (rounds ? kills / rounds : 0).toFixed(2) },
        { label: '最长击杀', value: `${(s.longestKill || 0).toFixed(1)} m` },
        { label: '场均存活', value: formatDuration(rounds ? (s.timeSurvived || 0) / rounds : 0) },
      ],
    };
  });

  return { tabs, active: tabs[0] };
}

function buildMatchView(matches) {
  return (matches || []).map((m) => ({
    matchId: m.matchId,
    place: m.winPlace || '-',
    placeClass: m.winPlace === 1 ? 'place place-win' : 'place',
    mapName: mapLabel(m.mapName),
    mode: modeLabel(m.gameMode),
    matchType: m.matchType === 'ranked' ? '竞技' : '匹配',
    kda: `${m.kills || 0} / ${m.assists || 0} / ${m.deaths || 0}`,
    damage: `${Math.round(m.damageDealt || 0)}`,
    survived: formatDuration(m.timeSurvived || 0),
    time: formatMatchTime(m.createdAt),
  }));
}

module.exports = {
  SHARDS,
  modeLabel,
  mapLabel,
  banLabel,
  formatDuration,
  formatMatchTime,
  buildSeasonView,
  buildMatchView,
};
