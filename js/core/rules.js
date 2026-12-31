/* 腰旗小将 · 规则常量、规则包、犯规目录
 * 依据：《国际腰旗橄榄球规则 2023》（IFAF Flag Football Rules 2023）原文，
 * 行号指 reference/raw/ifaf/ifaf_b.txt。中橄协 U 系列竞赛规程覆盖项见 reference/raw/cra/。
 * 规则包只包含 IFAF 允许组织者调整的条款（原文 L296-330），其余条款不开放修改（原文 L340）。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});

  const FIELD = {
    length: 50, // 场地长 50 码（L358）
    width: 25, // 宽 25 码（L358）
    endZone: 10, // 端区各 10 码（L358）
    noRun: 5, // 端区前 5 码无跑区（L372）
    rushDist: 7, // 离开球线 7 码以上才可冲传（L1225）
    passClock: 7, // 四分卫 7 秒（L1203）
    playClock: 25, // 25 秒内开球（L1172）
    startYard: 5, // 本方 5 码线开始（L951）
    tryMarks: { 1: 5, 2: 10 }, // 附加分：5 码线打 1 分，10 码线打 2 分（L1320-1321, L1343-1344）
  };

  // clockScale：活球时 1 现实秒折合多少比赛秒；huddle：每档之间固定走表的秒数。两者决定一局的真实时长。
  const PACKS = {
    u10: {
      id: 'u10',
      name: 'U10 赛事',
      halfMinutes: 12,
      stopClock: false, // 非决赛不停表（中橄协规程：上下半场各 12 分钟，持续计时）
      timeouts: 2,
      clockScale: 6,
      note: '中橄协 U 系列公开赛：2×12 分钟不停表',
    },
    official: {
      id: 'official',
      name: '官方标准',
      halfMinutes: 20,
      stopClock: true, // 每半场最后 2 分钟净时（L1013-1020）
      timeouts: 2,
      clockScale: 8,
      note: 'IFAF 官方：2×20 分钟，每半场最后 2 分钟停表',
    },
  };

  /* 犯规目录。字段：
   *  yards 码数 / lod 损失一档 / afd 防守犯规自动首攻 / spot 执行地点（SL 开球线、SF 犯规点、BS 基准点、DB 死球点）
   *  timing live（活球）| preSnap（开球前，球保持死球）| dead（死球后）
   *  teach core（U10 必学）| extra（进阶）| ref（只给裁判题）
   *  engine 是否在比赛引擎里自动判罚
   */
  const FOULS = {
    delay_of_pass: { name: '7 秒没出手', en: 'Delay of pass', signal: 'S21', ref: '7-1-3-g', lines: 'L1203-1205, L1229, L1861', yards: 0, lod: true, afd: false, spot: 'SL', timing: 'live', cat: 'qb', teach: 'core', engine: true, summary: '开球后 7 秒内必须传球或递球，否则在开球线损失一档。' },
    illegal_run_qb: { name: '四分卫带球过线', en: 'Illegal run', signal: 'S19', ref: '7-1-3-e', lines: 'L1195-1197, L1220, L1837', yards: 5, lod: true, afd: false, spot: 'SL', timing: 'live', cat: 'qb', teach: 'core', engine: true, summary: '四分卫不能自己带着球跑过开球线（球没经过别人手里）。' },
    illegal_run_zone: { name: '无跑区里跑球', en: 'Illegal run play', signal: 'S19', ref: '7-1-3-f', lines: 'L1198-1202, L1837', yards: 5, lod: true, afd: false, spot: 'SL', timing: 'live', cat: 'qb', teach: 'core', engine: true, summary: '在对方 5 码线或以内开球，必须打传球战术。' },
    illegal_rush: { name: '非法冲传', en: 'Illegal rush', signal: 'S18', ref: '7-1-4-f', lines: 'L1229-1233, L1852', yards: 5, lod: false, afd: false, spot: 'SL', timing: 'live', cat: 'def', teach: 'core', engine: true, summary: '开球瞬间离开球线不足 7 码的防守者，必须等球递出或传出后才能过线。' },
    illegal_blitz_signal: { name: '非法冲传示意', en: 'Illegal blitzer signal', signal: 'S18', ref: '7-1-4-d', lines: 'L1220-1224, L1851', yards: 5, lod: false, afd: false, spot: 'DB', timing: 'preSnap', cat: 'def', teach: 'extra', engine: false, summary: '最多 2 人举手示意冲传，离线不足 7 码的人不能示意。' },
    offside: { name: '越位', en: 'Offside', signal: 'S18', ref: '7-1-4-a', lines: 'L1207-1208, L1851', yards: 5, lod: false, afd: false, spot: 'DB', timing: 'preSnap', cat: 'def', teach: 'core', engine: false, summary: '开球前防守队员不能越过开球线。' },
    false_start: { name: '假启动 / 提前移动', en: 'False start / Encroachment', signal: 'S19', ref: '7-1-3-a,c', lines: 'L1185-1190, L1849', yards: 5, lod: false, afd: false, spot: 'DB', timing: 'preSnap', cat: 'off', teach: 'extra', engine: false, summary: '开球前进攻队员不能突然假装开球或越过开球线。' },
    illegal_motion: { name: '非法移动', en: 'Illegal shift / motion', signal: 'S19', ref: '7-1-3-d', lines: 'L1191-1194, L1850', yards: 5, lod: false, afd: false, spot: 'SL', timing: 'live', cat: 'off', teach: 'ref', engine: false, summary: '开球时最多一人横向移动，不能朝对方端区方向动。' },
    delay_of_game: { name: '拖延比赛', en: 'Delay of game', signal: 'S21', ref: '7-1-1-b', lines: 'L1172-1174, L1847', yards: 5, lod: false, afd: false, spot: 'DB', timing: 'preSnap', cat: 'off', teach: 'extra', engine: true, summary: '裁判示意后 25 秒内必须开球。' },
    illegal_snap: { name: '开球不规范', en: 'Illegal snap', signal: 'S19', ref: '7-1-2', lines: 'L1175-1182, L1846', yards: 5, lod: false, afd: false, spot: 'DB', timing: 'preSnap', cat: 'off', teach: 'ref', engine: false, summary: '开球必须是一个连贯的向后递传动作。' },
    flag_guarding: { name: '护旗', en: 'Flag guarding', signal: 'S52', ref: '9-2-2-c', lines: 'L894-899, L1434-1435, L1843', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'runner', teach: 'core', engine: false, summary: '持球人不能用手、胳膊、腿或球挡住腰旗，也不能朝防守人甩手。' },
    jumping: { name: '跳跃躲拔旗', en: 'Jumping', signal: 'S51', ref: '9-2-2-b', lines: 'L908-911, L1432-1433, L1842', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'runner', teach: 'core', engine: false, summary: '持球人跳起来让腰旗够不着，算护旗的一种。' },
    diving: { name: '鱼跃（前扑）', en: 'Diving', signal: 'S51', ref: '9-2-2-b', lines: 'L920-923, L1432-1433, L1842', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'runner', teach: 'core', engine: false, summary: '持球人上身前倾或扑出去躲拔旗，算护旗的一种。' },
    shielding: { name: '掩护挡人', en: 'Shielding', signal: 'S43', ref: '9-2-2-a', lines: 'L1430-1431, L1853', yards: 5, lod: false, afd: false, spot: 'BS', timing: 'live', cat: 'off', teach: 'extra', engine: false, summary: '没拿球的进攻队员不能站在防守人的必经之路上挡路。' },
    illegal_flag_pull: { name: '拔错旗', en: 'Illegal flag pull', signal: 'S52', ref: '9-2-2-d', lines: 'L1436-1438, L1854', yards: 5, lod: false, afd: false, spot: 'BS', timing: 'live', cat: 'def', teach: 'extra', engine: false, summary: '只能拔持球人的旗，不能拔没拿球的人的旗。' },
    illegal_contact: { name: '非法接触（推、撞、抱）', en: 'Illegal contact', signal: 'S38', ref: '9-1-1', lines: 'L1393-1411, L1831', yards: 10, lod: true, afd: true, spot: 'BS', timing: 'live', cat: 'contact', teach: 'core', engine: true, summary: '不能推、拉、撞、抱对手，也不能伸脚绊人。只能拔旗。' },
    dpi: { name: '传球干扰', en: 'Pass interference', signal: 'S33', ref: '7-3-3', lines: 'L1293-1305, L1830', yards: 10, lod: true, afd: true, spot: 'BS', timing: 'live', cat: 'contact', teach: 'extra', engine: false, summary: '球在空中的时候碰到接球人、影响他接球，就是传球干扰。' },
    unsport_flag: { name: '拔了旗不还', en: 'Unsportsmanlike act', signal: 'S27', ref: '9-2-1-c', lines: 'L1423-1428, L1834', yards: 10, lod: false, afd: false, spot: 'DB', timing: 'dead', cat: 'conduct', teach: 'core', engine: false, summary: '拔下的旗要立刻还给对方，或者放在拔旗的地方。扔走或带走要罚 10 码。' },
    unsport_other: { name: '非体育道德行为', en: 'Unsportsmanlike conduct', signal: 'S27', ref: '9-2-1-a,b', lines: 'L1420-1428, L1834', yards: 10, lod: false, afd: false, spot: 'DB', timing: 'dead', cat: 'conduct', teach: 'extra', engine: false, summary: '骂人、做挑衅动作、不把球放回原地，都罚 10 码。' },
    illegal_forward_pass: { name: '非法向前传球', en: 'Illegal forward pass', signal: 'S35', ref: '7-3-2', lines: 'L1286-1292, L1841', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'pass', teach: 'core', engine: true, summary: '向前传球必须在开球线后，而且每一档只能传一次。' },
    illegal_handoff: { name: '非法递球', en: 'Illegal hand-off', signal: 'S19', ref: '7-1-5', lines: 'L1234-1239, L1838', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'pass', teach: 'extra', engine: false, summary: '递球双方都要在开球线后，而且不能向前递给开球的中锋。' },
    illegal_touching: { name: '自己传自己接', en: 'Illegal touching', signal: 'S19', ref: '7-2-5-a,b', lines: 'L1270-1276, L1862', yards: 0, lod: true, afd: false, spot: 'SL', timing: 'live', cat: 'pass', teach: 'ref', engine: false, summary: '传球人不能接自己没被防守碰过的球；自己跑出界的队员也不能再碰球。' },
    illegal_backward_pass: { name: '过线后向后传', en: 'Illegal backward pass', signal: 'S35', ref: '7-2-1', lines: 'L1242-1245, L1839', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'pass', teach: 'ref', engine: true, summary: '向后传球只能在开球线后、球权没变之前。' },
    illegal_kick: { name: '故意踢球', en: 'Illegal kick by runner', signal: 'S19', ref: '6-1-1', lines: 'L1148-1152, L1836', yards: 5, lod: true, afd: false, spot: 'SF', timing: 'live', cat: 'runner', teach: 'ref', engine: false, summary: '持球人不能故意踢球。' },
    kick_pass: { name: '故意踢传球', en: 'Illegal kicking a pass', signal: 'S19', ref: '9-2-2-e', lines: 'L1439-1441, L1855', yards: 5, lod: false, afd: false, spot: 'BS', timing: 'live', cat: 'conduct', teach: 'ref', engine: false, summary: '谁都不能故意去踢飞在空中的传球。' },
    illegal_participation: { name: '场上多于 5 人', en: 'Illegal participation', signal: 'S22', ref: '9-2-2-f', lines: 'L1449-1451, L1856', yards: 5, lod: false, afd: false, spot: 'SL', timing: 'live', cat: 'procedure', teach: 'ref', engine: false, summary: '场上每队最多 5 人。' },
    game_interference: { name: '场外人员干扰', en: 'Game interference', signal: 'S38', ref: '9-1-2', lines: 'L1413-1417, L1832', yards: 10, lod: true, afd: true, spot: 'BS', timing: 'live', cat: 'procedure', teach: 'ref', engine: false, summary: '替补和教练不能碰球、碰场上的人或干扰裁判。' },
    sideline_interference: { name: '离开球队区', en: 'Side line interference', signal: 'S27', ref: '9-2-2-g', lines: 'L1452-1454, L1857', yards: 5, lod: false, afd: false, spot: 'SL', timing: 'live', cat: 'procedure', teach: 'ref', engine: false, summary: '比赛进行时，教练和替补不能走出球队区。' },
  };

  // 裁判手势（原文 L1877-1916 的图注，中文名为暂译）
  const SIGNALS = {
    S1: '准备开球', S2: '开表', S3: '停表', S5: '达阵', S6: '安全分', S8: '首攻', S9: '损失一档', S10: '传球未完成',
    S14: '半场结束', S18: '越位 / 非法冲传', S19: '假启动 / 程序犯规', S21: '拖延比赛 / 7 秒未出手', S22: '人数 / 换人犯规',
    S27: '非体育道德行为', S33: '传球干扰', S35: '非法向前或向后传球', S38: '非法接触', S43: '掩护挡人', S47: '取消资格',
    S51: '跳跃 / 鱼跃', S52: '护旗 / 非法拔旗',
  };

  YQ.RULES = { FIELD, PACKS, FOULS, SIGNALS };
})();
