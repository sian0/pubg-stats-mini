const { fetchPlayer } = require('../../utils/api.js');
const { SHARDS, banLabel, buildSeasonView, buildMatchView } = require('../../utils/format.js');

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value || '');
  } catch (e) {
    return String(value || '');
  }
}

Page({
  data: {
    name: '',
    shard: 'steam',
    shardLabel: '',
    loading: true,
    error: '',
    player: null,
    seasonTabs: [],
    activeTab: 0,
    activeSeason: null,
    matches: [],
    fetchedAt: '',
  },

  onLoad(options) {
    const name = safeDecode(options.name).trim();
    const shard = options.shard || 'steam';
    const meta = SHARDS.find((item) => item.value === shard);

    this.setData({ name, shard, shardLabel: meta ? meta.label : shard });
    wx.setNavigationBarTitle({ title: name ? `${name} 的战绩` : '玩家战绩' });
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },

  load() {
    this.setData({ loading: true, error: '' });
    return fetchPlayer({ name: this.data.name, shard: this.data.shard, limit: 3 })
      .then((data) => {
        const seasonView = buildSeasonView(data.season);
        const player = data.player || {};
        const displayName = player.name || this.data.name;
        this.setData({
          loading: false,
          error: '',
          player: {
            name: displayName,
            initial: displayName.slice(0, 1).toUpperCase(),
            banLabel: banLabel(player.banType),
            banOk: player.banType === 'Innocent',
            clanId: player.clanId || '',
            accountId: player.id || '',
            shardLabel: data.shardLabel || this.data.shardLabel,
          },
          seasonTabs: seasonView.tabs,
          activeTab: 0,
          activeSeason: seasonView.active,
          matches: buildMatchView(data.matches),
          fetchedAt: formatTime(data.fetchedAt),
        });
      })
      .catch((err) => {
        this.setData({
          loading: false,
          error: (err && err.message) || '查询失败，请稍后再试',
        });
      });
  },

  onRetry() {
    this.load();
  },

  onTabTap(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({
      activeTab: index,
      activeSeason: this.data.seasonTabs[index] || null,
    });
  },

  onCopyAccountId() {
    if (!this.data.player || !this.data.player.accountId) return;
    wx.setClipboardData({ data: this.data.player.accountId });
  },
});
