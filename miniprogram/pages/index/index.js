const { SHARDS } = require('../../utils/format.js');

const HISTORY_KEY = 'pubg_recent_queries';
const HISTORY_MAX = 8;

Page({
  data: {
    name: '',
    shardIndex: 0,
    shards: SHARDS,
    history: [],
  },

  onShow() {
    this.loadHistory();
  },

  loadHistory() {
    const history = wx.getStorageSync(HISTORY_KEY);
    this.setData({ history: Array.isArray(history) ? history : [] });
  },

  onNameInput(e) {
    this.setData({ name: e.detail.value });
  },

  onShardChange(e) {
    this.setData({ shardIndex: Number(e.detail.value) });
  },

  submit(nameArg, shardArg) {
    const name = String(nameArg !== undefined ? nameArg : this.data.name).trim();
    if (!name) {
      wx.showToast({ title: '请输入玩家昵称', icon: 'none' });
      return;
    }
    if (name.length > 64) {
      wx.showToast({ title: '昵称最长 64 个字符', icon: 'none' });
      return;
    }

    const shard = shardArg || this.data.shards[this.data.shardIndex].value;
    const shardMeta = this.data.shards.find((item) => item.value === shard) || this.data.shards[0];

    const entry = { name, shard, label: shardMeta.label, key: `${shard}:${name.toLowerCase()}` };
    const history = [entry]
      .concat(this.data.history.filter((item) => item.key !== entry.key))
      .slice(0, HISTORY_MAX);
    wx.setStorageSync(HISTORY_KEY, history);
    this.setData({ history });

    wx.navigateTo({
      url: `/pages/player/player?name=${encodeURIComponent(name)}&shard=${shard}`,
    });
  },

  onSubmit() {
    this.submit();
  },

  onTapHistory(e) {
    const item = this.data.history[Number(e.currentTarget.dataset.index)];
    if (!item) return;
    const shardIndex = this.data.shards.findIndex((s) => s.value === item.shard);
    this.setData({ name: item.name, shardIndex: shardIndex >= 0 ? shardIndex : 0 });
    this.submit(item.name, item.shard);
  },

  onClearHistory() {
    wx.removeStorageSync(HISTORY_KEY);
    this.setData({ history: [] });
  },
});
