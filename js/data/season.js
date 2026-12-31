/* 腰旗小将 · 赛季与徽章
 * 赛季：三级阶梯（新手赛 → 城市赛 → 全国赛），每级 4 队单循环，前两名晋级。
 * 积分按中橄协 U 系列竞赛规程：胜 3 分、平 2 分、负 1 分、弃权 0 分（reference/raw/cra/cra_tianjin.txt L157-158、cra_suqian.txt L146-147）；
 * 同分依次比：相互胜负 → 相互净胜分 → 全部净胜分 → 总得分（同上 L168-177）。
 * 球队风格 bias 乘在电脑防守的冲传 / 区域概率上（见 ai.js pickDefenseCall），只对电脑防守生效。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  const TIERS = [
    { id: 'rookie', name: '新手赛', sub: '刚学规则的小球队', teams: ['dolphin', 'squirrel', 'penguin'], cup: '🐟' },
    { id: 'city', name: '城市赛', sub: '会冲传、会区域了', teams: ['fox', 'whale', 'cheetah'], cup: '🏙️' },
    { id: 'national', name: '全国赛', sub: '会记你的习惯', teams: ['rhino', 'eagle', 'wolf', 'qilin'], cup: '🏆' },
  ];

  const TEAMS = {
    dolphin: { name: '小海豚', abbr: '豚', color: '#2aa7c4', color2: '#e2f6fa', level: 1, bias: {}, tip: '慢悠悠，几乎不冲传。放心短传。' },
    squirrel: { name: '小松鼠', abbr: '鼠', color: '#b5762f', color2: '#f8ead8', level: 1, bias: { blitz: 0.6 }, tip: '不爱冲传，但盯人很紧。' },
    penguin: { name: '小企鹅', abbr: '鹅', color: '#2f4f8f', color2: '#e6ecf9', level: 2, bias: { zone: 1.4 }, tip: '常常守区域：别在原地等球。' },
    fox: { name: '红狐狸', abbr: '狐', color: '#e5484d', color2: '#fde6e7', level: 2, bias: { blitz: 1.6 }, tip: '爱冲传：三档四档要快出手。' },
    whale: { name: '蓝鲸', abbr: '鲸', color: '#1f5fbf', color2: '#e1ecfb', level: 2, bias: { zone: 1.5, blitz: 0.8 }, tip: '区域防守：交叉路线和停球好使。' },
    cheetah: { name: '猎豹', abbr: '豹', color: '#e0a010', color2: '#fdf3d3', level: 3, bias: { blitz: 1.3 }, tip: '速度快、会冲传，别在原地站太久。' },
    rhino: { name: '黑犀', abbr: '犀', color: '#3b3b48', color2: '#e8e8ee', level: 3, bias: { zone: 1.5, blitz: 1.2 }, tip: '会区域也会记你的习惯：多换战术。' },
    eagle: { name: '金鹰', abbr: '鹰', color: '#c9891a', color2: '#fbeed6', level: 3, bias: { blitz: 1.7 }, tip: '冲传很多：留一个短传随时出手。' },
    wolf: { name: '银狼', abbr: '狼', color: '#7d8ba1', color2: '#eef1f5', level: 4, bias: { zone: 1.4 }, tip: '区域贴得紧，接球后马上有人来拔旗。' },
    qilin: { name: '麒麟', abbr: '麟', color: '#7a5af5', color2: '#ece6fd', level: 4, bias: { blitz: 1.2, zone: 1.2 }, tip: '什么都会：只有真的读懂防守才能赢。' },
  };

  const BADGES = [
    { id: 'b_tutor', name: '教学局毕业', desc: '完成教学局', icon: '🎓', cat: '成长' },
    { id: 'b_first', name: '第一场胜利', desc: '赢下第一场比赛', icon: '🥇', cat: '成长' },
    { id: 'b_50', name: '百档小将', desc: '累计打满 100 档', icon: '💯', cat: '成长' },
    { id: 'b_ref1', name: '见习裁判', desc: '小裁判一轮 10 题对 6 题', icon: '📯', cat: '裁判' },
    { id: 'b_ref2', name: '国家级裁判', desc: '小裁判一轮 10 题对 8 题', icon: '🎖️', cat: '裁判' },
    { id: 'b_ref3', name: '国际级裁判', desc: '小裁判一轮 10 题全对', icon: '🏅', cat: '裁判' },
    { id: 'b_allrules', name: '规则通', desc: '核心规则全部达到“会判”', icon: '📖', cat: '裁判' },
    { id: 'b_rule_pass', name: '七秒出手达人', desc: '7 秒规则达到“稳”', icon: '⏱️', cat: '规则' },
    { id: 'b_rule_zone', name: '无跑区明白人', desc: '无跑区规则达到“稳”', icon: '🚫', cat: '规则' },
    { id: 'b_rule_rush', name: '七码线守门员', desc: '冲传规则达到“稳”', icon: '🧱', cat: '规则' },
    { id: 'b_rule_guard', name: '不护旗', desc: '护旗规则达到“稳”', icon: '🙌', cat: '规则' },
    { id: 'b_rule_contact', name: '只拔旗', desc: '非法接触规则达到“稳”', icon: '🤝', cat: '规则' },
    { id: 'b_rule_flag', name: '还旗小绅士', desc: '“拔旗要还”达到“会做”', icon: '🟡', cat: '规则' },
    { id: 'b_4th', name: '第四档勇士', desc: '四档转换成功一次', icon: '4️⃣', cat: '比赛' },
    { id: 'b_comeback', name: '逆转王', desc: '下半场落后 8 分以上反超获胜', icon: '🔄', cat: '比赛' },
    { id: 'b_clean', name: '零犯规之战', desc: '一场比赛（8 档以上）没有犯规', icon: '✨', cat: '比赛' },
    { id: 'b_long', name: '纵深射手', desc: '一次 25 码以上的传球达阵', icon: '🎯', cat: '比赛' },
    { id: 'b_int', name: '抄截高手', desc: '在比赛里抄截一次', icon: '🖐️', cat: '比赛' },
    { id: 'b_pull5', name: '追跑角度王', desc: '一场比赛亲手拔旗 5 次', icon: '🏁', cat: '比赛' },
    { id: 'b_season1', name: '新手赛出线', desc: '新手赛打进前两名', icon: '🐟', cat: '赛季' },
    { id: 'b_season2', name: '城市赛出线', desc: '城市赛打进前两名', icon: '🏙️', cat: '赛季' },
    { id: 'b_champ', name: '全国赛冠军', desc: '全国赛小组第一', icon: '🏆', cat: '赛季' },
    { id: 'b_drill_all', name: '五项全能', desc: '五项专项训练都拿到两星以上', icon: '🏋️', cat: '训练' },
    { id: 'b_scen10', name: '情景达人', desc: '通过 10 个情景挑战', icon: '🧩', cat: '训练' },
    { id: 'b_shake', name: '礼仪之星', desc: '赛后握手致谢', icon: '🤝', cat: '成长' },
    { id: 'b_daily7', name: '七日不断', desc: '连续 7 天完成每日挑战', icon: '📅', cat: '训练' },
  ];
  const badgeById = {};
  for (const b of BADGES) badgeById[b.id] = b;

  // 把核心规则映射到对应徽章
  const RULE_BADGE = { delay_of_pass: 'b_rule_pass', illegal_run_zone: 'b_rule_zone', illegal_rush: 'b_rule_rush', flag_guarding: 'b_rule_guard', illegal_contact: 'b_rule_contact', unsport_flag: 'b_rule_flag' };

  YQ.SEASON = { TIERS, TEAMS, BADGES, badgeById, RULE_BADGE, POINTS: { win: 3, draw: 2, loss: 1, forfeit: 0 } };
})();
