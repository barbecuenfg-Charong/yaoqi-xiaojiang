/* 腰旗小将 · 教学内容
 * 规则图鉴（CODEX）、规则课（LESSONS）、判罚片段（CLIPS）、小裁判题（QUIZ）、情景挑战（SCENARIOS）、专项训练（DRILLS）、
 * 教学局脚本（TUTORIAL）、教练条（TIPS）。
 * 犯规条目的码数、执行点、原文行号一律取自 js/core/rules.js（依据 reference/raw/ifaf/ifaf_b.txt），这里只写“怎么教”。
 */
(function () {
  const root = typeof window !== 'undefined' ? window : globalThis;
  const YQ = (root.YQ = root.YQ || {});
  const F = YQ.RULES.FOULS;

  /* ================= 规则图鉴 ================= */
  // 每条犯规的教法：口诀、场上练习、给教练的延伸。键 = rules.js 里的犯规 id。
  const COACH = {
    delay_of_pass: { motto: '七秒必须出手', drill: '四分卫听哨报数：开球后教练数到 7，出手慢了全组做 3 个开合跳。', more: '7 秒从开球算起，递球也算“出手”。判罚在开球线执行、损失一档，所以 7 秒没出手等于白打一档。' },
    illegal_run_qb: { motto: '四分卫不过线', drill: '四分卫脚下画一条线：持球时越过线就吹哨，重复 10 次。', more: '规则针对的是“没有经过别人手”的情况。递球、传球、被防守人碰到球之后，四分卫就可以往前跑。' },
    illegal_run_zone: { motto: '五码线内只传球', drill: '在 5 码线摆一排锥桶，全队只许打传球战术，跑球就停。', more: '判定看的是开球点：在对方 5 码线或以内开球，这一档必须是前传。接球后往回递、跑锋绕出再接都算传球战术。' },
    illegal_rush: { motto: '七码线外才能冲', drill: '地上拉一条 7 码线，站在线内的防守人做“不许过线”的影子练习。', more: '开球瞬间谁离球线不足 7 码，谁就不能冲四分卫；要等球递出、传出或被别人碰到以后才能过线。' },
    illegal_blitz_signal: { motto: '最多两人举手', drill: '冲传练习时先举手再冲，第三个人举手就吹。', more: '冲传者开球前要明确示意，最多 2 人；离线不足 7 码的人不能示意冲传。' },
    offside: { motto: '开球前不过线', drill: '“红绿灯”：听口令才能过线，抢跑的做 1 个折返。', more: '看开球线的中立区：开球前谁越过线谁犯规，防守 5 码。' },
    false_start: { motto: '不动才开球', drill: '中锋练“喊了才动”：有人提前动就重来。', more: '开球前进攻队员不能假装开球、突然启动或越过线。' },
    illegal_motion: { motto: '只许一人横移', drill: '开球前走一遍“谁在动”的检查。', more: '开球瞬间最多一人横向移动，而且不能朝对方端区方向。' },
    delay_of_game: { motto: '25 秒内开球', drill: '战术选好后 10 秒内站好位，教练掐表。', more: '裁判把球放好、示意后 25 秒内必须开球。游戏里可以打开“真实 25 秒”来练。' },
    illegal_snap: { motto: '开球要连贯', drill: '中锋练向后递球，不许停顿、不许旋转。', more: '开球必须是一个连贯的向后递传动作，不能自己把球拿起来。' },
    flag_guarding: { motto: '手不挡旗', drill: '两人一组拔旗，持球人双手举高高跑，习惯不用手挡。', more: '用身体或球去挡、甩手、加快用手遮挡都算。判罚 5 码并损失一档。' },
    jumping: { motto: '不跳', drill: '持球人绕锥桶跑，教练盯有没有跳。', more: '跳起来躲拔旗算护旗。转身、侧身、下蹲是允许的。' },
    diving: { motto: '不扑', drill: '在达阵区前 2 码放软垫，练“伸手进球”而不是扑地。', more: '上身前倾或扑出去躲拔旗算护旗；往达阵区里伸手是允许的（球在开球线后除外）。' },
    shielding: { motto: '不挡路', drill: '无球队员练习“跑开而不是挡住”，用影子防守走一遍。', more: '没拿球的进攻队员不能站在防守人的必经之路上，也不能张手挡人。' },
    illegal_flag_pull: { motto: '只拔持球人', drill: '三角传球中练“看清谁拿球再下手”。', more: '拔了没拿球的人的旗，5 码。所以拔旗前先确认球在谁手里。' },
    illegal_contact: { motto: '只拔旗，不撞人', drill: '“影子拔旗”：防守人只能追，不能碰到对方身体，碰到就重来。', more: '推、拉、撞、抱、伸脚、压人全都不行。10 码并自动首攻，是腰旗橄榄球里最重的常用判罚。' },
    dpi: { motto: '球在空中别碰人', drill: '一对一接球：防守人背手练，只许在球到手后拔旗。', more: '球在空中时，防守人通过接触影响了接球人接球就是传球干扰。抢球可以，推人不可以。' },
    unsport_flag: { motto: '拔旗要还', drill: '拔旗后把旗双手递还给对方，养成习惯。', more: '拔下的旗要立刻还给对方，或者放在拔旗的地方。扔走、带走都是 10 码。' },
    unsport_other: { motto: '不说脏话，不挑衅', drill: '每场结束两队握手击掌，输赢都一样。', more: '骂人、挑衅动作、不把球交还裁判，都罚 10 码；严重的可以直接罚出场。' },
    illegal_forward_pass: { motto: '过线不传，一档一传', drill: '四分卫脚踩开球线练习出手；跑锋练习“过了线就只能跑”。', more: '向前传球必须在开球线后；每一档只能向前传一次。' },
    illegal_handoff: { motto: '递球不过线，中锋不接', drill: '递球两人都站在开球线后练，中锋只做挡不开球后的接球。', more: '递球可以在开球线后任意次；但向前递给中锋不行，过了线再递也不行。' },
    illegal_touching: { motto: '自己传的不能自己接', drill: '传球打偏时，四分卫练习“不去追球”。', more: '传球人不能接自己没被防守人碰过的球；自己跑出界的队员也不能再碰球。' },
    illegal_backward_pass: { motto: '向后传也只能在线后', drill: '递球线路全部画在开球线后。', more: '向后传球只允许在开球线后、球权没变之前。' },
    illegal_kick: { motto: '不踢球', drill: '掉在地上的球用手捡。', more: '持球人故意踢球：5 码并损失一档。' },
    kick_pass: { motto: '不踢传球', drill: '传球落地就停，等裁判。', more: '谁都不能故意踢飞在空中的传球。' },
    illegal_participation: { motto: '场上最多 5 人', drill: '换人时“先下后上”，队长开球前数人数。', more: '场上每队最多 5 人；多于 5 人开球就是犯规。' },
    game_interference: { motto: '场下不碰球', drill: '替补席画一条线，所有人坐在后面。', more: '替补和教练不能碰球、碰场上的人或干扰裁判，10 码并自动首攻。' },
    sideline_interference: { motto: '待在球队区', drill: '教练和替补练习“三步之内不越线”。', more: '比赛进行时，教练和替补不能走出球队区。' },
  };
  // 不属于某条犯规的基础概念
  const CONCEPTS = [
    { id: 'k_flag', title: '腰旗就是“被摸到就停”', text: '每个队员腰上挂两面旗。防守人拔下持球人的旗，这一档就结束了。不能撞人、推人、抱人。', drill: '两人一组，10×10 码区域里互相拔旗，30 秒换人。', more: '这是腰旗橄榄球和撞式橄榄球最大的区别：所有身体接触都被“拔旗”替代。' },
    { id: 'k_downs', title: '四档推进', text: '进攻方有 4 档机会。把球推进到首攻线（黄线）就重新得 4 档；4 档都没到，球就交给对方。', drill: '用四个锥桶当“四档”，小组接力，第几档过线全组击掌。', more: '开球点在本方 5 码线，首攻线是中线；过中线后要推进到达阵区才算新一档。' },
    { id: 'k_mid', title: '中线首攻只有一次', text: '一轮进攻里，过中线只有第一次给首攻。过了中线之后，就要一路打到达阵。', drill: '在中线放一个标志桶，讲解“过线一次”。' },
    { id: 'k_turnover', title: '4 档失败：对方在本方 5 码线开始', text: '第 4 档没过首攻线，不是在死球点换球权，而是对方在本方 5 码线开始新一轮。', drill: '让队员口述“4 档失败会怎样”，说对再上场。' },
    { id: 'k_score', title: '达阵 6 分', text: '持球进入对方端区就是达阵，得 6 分，然后再打一次“附加分”。', drill: '接球后 5 码冲刺进端区，体会“到达阵才算”。' },
    { id: 'k_try', title: '附加分：1 分或 2 分', text: '达阵后可以选：在对方 5 码线打 1 分（只能传），或在 10 码线打 2 分。', drill: '分别从 5 码和 10 码线各打 5 次传球，统计成功率，再让队员自己选。' },
    { id: 'k_safety', title: '安全分 2 分', text: '持球人在自己的端区里被拔旗，对方得 2 分，还得回球权。', drill: '在本方端区前做“不许后退”练习：持球人只能向前或横着跑。' },
    { id: 'k_touchback', title: '回阵', text: '抄截后在本方端区里站住（单膝跪地），球放到本方 5 码线开始，对方不得分。', drill: '抄截练习：在端区抄到球就单膝跪地。' },
    { id: 'k_int', title: '抄截', text: '传球被防守人接住，立刻攻防互换，可以往回跑。被拔旗的地方就是新的开球点。', drill: '防守组练“接住球先想着跑回去”。' },
    { id: 'k_clock', title: '比赛时间', text: 'U10 比赛上下半场各 12 分钟不停表；官方比赛各 20 分钟，最后 2 分钟停表。每半场 2 次暂停。', drill: '最后 2 分钟演练：领先方怎么耗时间、落后方怎么省时间。' },
    { id: 'k_overtime', title: '平局怎么办', text: '可以打加时：猜硬币选先后，各从中场打一轮，得分多者赢；还是平就轮流打附加分。小组赛也允许直接记平局。', more: '加时没有暂停。' },
    { id: 'k_sub', title: '换人', text: '死球时可以随意换人；场上人数不能变。', drill: '换人练习：死球哨响后 10 秒内完成换人，队长开球前数人数。', more: '原文 L1463-1465：球死的时候可以换人。' },
    { id: 'k_equip', title: '装备', text: '腰旗要系在腰上、两面旗垂在两侧；球是青少年号。旗掉了（没被拔）这一档也算结束。', drill: '开球前互相检查旗带。' },
  ];

  const CODEX = [];
  for (const id of Object.keys(F)) {
    const f = F[id], c = COACH[id] || {};
    CODEX.push({ id, kind: 'foul', title: f.name, text: f.summary, penalty: f, motto: c.motto || '', drill: c.drill || '', more: c.more || '', teach: f.teach, cat: f.cat });
  }
  for (const k of CONCEPTS) CODEX.push(Object.assign({ kind: 'concept', teach: k.id === 'k_flag' || k.id === 'k_downs' || k.id === 'k_score' ? 'core' : 'extra' }, k));

  /* ================= 判罚片段 ================= */
  // 脚本格式见 js/sim/clips.js。expect 是测试断言：'foul:<id>' / 'none' / 'kind:<结果>'
  const CLIPS = {
    // —— 拔旗与接触 ——
    pull_ok: { title: '干净利落的拔旗', say: '拔下持球人的旗，这一档就结束——不用撞他。', los: 20, card: 'run_mid', def: 'man', human: ['O'], expect: 'kind:flagPull',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 1, my: 0.15, until: 6 }] },
    dodge_ok: { title: '转身变向都合法', say: '转身、侧身、下蹲都允许，只要不用手挡旗、不跳、不扑。', los: 22, card: 'run_sweep', def: 'man', human: ['O'], expect: 'none',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 0.3, my: -1, until: 2.3 }, { on: 'handoff', do: 'stick', who: 'O', mx: 0.9, my: 0.5, at: 2.3, until: 6 }] },
    contact_bad: { title: '直接撞倒对手', say: '腰旗橄榄球里不能推、撞、抱——只能拔旗。', los: 24, card: 'curl', def: 'man', human: ['O', 'D'], ctrlD: 'NB', expect: 'foul:illegal_contact',
      acts: [{ at: 0.6, do: 'aim', who: 'D', target: 'WR1', until: 6 }] },
    wrong_flag: { title: '拔了没拿球的人', say: '拔旗之前先看清球在谁手里。', los: 22, card: 'run_mid', def: 'man', human: [], expect: 'foul:illegal_flag_pull',
      acts: [{ at: 0.1, do: 'wrongFlag', who: 'CB2', victim: 'O_12' }] },
    toss_flag: { title: '拔了旗随手一扔', say: '拔旗有效，但旗要还给对方或放在原地。', los: 20, card: 'run_mid', def: 'man', human: ['O'], expect: 'dead:unsport_flag',
      acts: [{ at: 0, do: 'toss', who: 'LB' }, { at: 0, do: 'toss', who: 'NB' }, { at: 0, do: 'toss', who: 'CB1' }, { at: 0, do: 'toss', who: 'CB2' }, { at: 0, do: 'toss', who: 'S' },
        { on: 'handoff', do: 'stick', who: 'O', mx: 1, my: 0.15, until: 6 }] },

    // —— 四分卫的三条线 ——
    seven_bad: { title: '数到 7 还不出手', say: '开球后 7 秒内必须把球传出去或递出去。', los: 25, card: 'go_go', def: 'man', human: ['O'], expect: 'foul:delay_of_pass', acts: [] },
    throw_ok: { title: '7 秒内出手', say: '看一眼防守，找到空当就出手——这就是“读防守”。', los: 24, card: 'go_go', def: 'man', human: ['O'], expect: 'none',
      acts: [{ at: 1.5, do: 'throw', to: 'best' }] },
    qbrun_bad: { title: '四分卫自己冲过线', say: '球没经过别人手，四分卫不能带着球跑过开球线。', los: 25, card: 'quick_out', def: 'man', human: ['O'], expect: 'foul:illegal_run_qb',
      acts: [{ at: 0.05, do: 'stick', who: 'O', mx: 1, my: 0, until: 6 }] },
    qbrun_ok: { title: '递球之后，四分卫可以往前跑', say: '球到了跑锋手里以后，四分卫就是普通的无球队员，可以往前跑。', los: 22, card: 'run_mid', def: 'man', human: ['O'], expect: 'none',
      acts: [{ on: 'handoff', do: 'pin', who: 'QB', x: 'los+9', y: 'same' }, { on: 'handoff', do: 'stick', who: 'O', mx: 0.4, my: -1, until: 6 }] },
    norun_bad: { title: '在 5 码线里面跑球', say: '开球点在对方 5 码线或以内时，这一档必须打传球。', los: 46, card: 'run_mid', def: 'man', levels: { def: 1 }, human: ['O'], expect: 'foul:illegal_run_zone',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 0.75, my: -0.66, until: 6 }] },
    norun_ok: { title: '5 码线里传球', say: '同样的位置，换成传球就完全合法。', los: 46, card: 'quick_out', def: 'man', levels: { def: 1 }, human: ['O'], expect: 'none',
      acts: [{ at: 1.1, do: 'throw', to: 'best' }, { on: 'catch', do: 'stick', who: 'O', mx: 1, my: 0, until: 6 }] },

    // —— 防守的 7 码 ——
    rush_ok: { title: '从 7 码线外冲传', say: '开球时站在 7 码线以外的防守人可以直接冲四分卫——这叫冲传。', los: 25, card: 'go_go', def: 'man_blitz', human: ['O'], expect: 'kind:flagPull', acts: [] },
    rush_bad: { title: '站得太近还冲过去', say: '开球时离球线不足 7 码的防守人，要等球出手以后才能过线。', los: 25, card: 'quick_out', def: 'man', human: ['O', 'D'], ctrlD: 'CB1', expect: 'foul:illegal_rush',
      acts: [{ at: 0.05, do: 'stick', who: 'D', mx: -0.94, my: -0.34, until: 6 }] },
    offside: { title: '开球前越过开球线', say: '开球之前，谁都不能越过开球线。', los: 25, card: 'quick_out', def: 'man', human: [], expect: 'foul:offside',
      pre: [{ who: 'CB1', x: 'los-0.7', y: 'same' }] },
    false_start: { title: '开球前抢跑', say: '没人喊开球，进攻队员先动就是假启动。', los: 25, card: 'quick_out', def: 'man', human: [], expect: 'foul:false_start', preTeam: 'O',
      pre: [{ who: 'C', x: 'los+0.8', y: 'same' }], preFoul: 'false_start' },

    // —— 持球人不护旗 ——
    guard_bad: { title: '用手挡住腰旗', say: '用手、胳膊或球挡旗，叫护旗。', los: 22, card: 'run_mid', def: 'man', human: ['O'], expect: 'foul:flag_guarding',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 1, my: 0.1, until: 6 }, { on: 'handoff', do: 'act', who: 'RB', act: 'guard' }] },
    jump_bad: { title: '跳起来躲拔旗', say: '跳起来躲拔旗也算护旗。', los: 22, card: 'run_mid', def: 'man', human: ['O'], expect: 'foul:jumping',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 1, my: 0.1, until: 6 }, { on: 'handoff', do: 'act', who: 'RB', act: 'jump' }] },
    dive_bad: { title: '鱼跃前扑', say: '上身前倾、扑出去躲拔旗，同样算护旗。', los: 22, card: 'run_mid', def: 'man', human: ['O'], expect: 'foul:diving',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 1, my: 0.1, until: 6 }, { on: 'handoff', do: 'act', who: 'RB', act: 'dive' }] },

    // —— 传球与递球 ——
    fwdpass_bad: { title: '跑过开球线再往前传', say: '向前传球必须在开球线后面。', los: 22, card: 'run_mid', def: 'man', levels: { def: 1 }, human: ['O'], expect: 'foul:illegal_forward_pass',
      acts: [{ on: 'handoff', do: 'stick', who: 'O', mx: 0.75, my: -0.66, untilX: 'los+1.5' }, { on: 'handoff', do: 'want' }] },
    handoff_c: { title: '向前递给中锋', say: '开球的中锋不能接向前递的球。', los: 22, card: 'slants', def: 'man', levels: { def: 1 }, human: ['O'], expect: 'foul:illegal_handoff',
      acts: [{ at: 0, do: 'pin', who: 'C', x: 'los-0.3', y: 'same', now: true }, { at: 0.05, do: 'stick', who: 'O', mx: 1, my: 0, untilX: 'los-1.6' }, { at: 0.05, do: 'handoffNear', to: 'C' }] },
    dpi_bad: { title: '球在空中时撞接球人', say: '球飞在空中时碰到接球人、影响他接球，是传球干扰。', los: 24, card: 'curl', def: 'man', human: ['O'], expect: 'foul:dpi',
      acts: [{ at: 1.25, do: 'throw', to: 'WR1' }, { at: 1.4, do: 'contact', who: 'CB1', victim: 'O_11' }] },
    screen_bad: { title: '帮队友挡住冲传的人', say: '没拿球的人不能站在防守人的必经之路上。', los: 24, card: 'bunch_pop', def: 'man_blitz', human: ['O'], expect: 'foul:shielding',
      acts: [{ at: 0.05, do: 'screen', who: 'WR2', dx: 2.0 }] },

    // —— 概念 ——
    firstdown_ok: { title: '过中线，拿到首攻', say: '接球点过了中线：重新得 4 档，这次要一路打到达阵。', los: 23, card: 'slants', def: 'man', levels: { def: 1 }, human: ['O'], expect: 'none',
      acts: [{ at: 1.3, do: 'throw', to: 'best', minDepth: 3 }, { on: 'catch', do: 'stick', who: 'O', mx: 1, my: 0, until: 6 }] },
  };

  // 开球前的“小动作”演示需要的时间（秒），给回放器用
  const PRE_SECONDS = 1.4;

  /* ================= 小裁判题 ================= */
  const QUIZ = [];
  for (const id of Object.keys(CLIPS)) {
    const c = CLIPS[id];
    let answer = null, why = '';
    if (c.expect.startsWith('foul:')) { answer = c.expect.slice(5); why = F[answer].summary; }
    else if (c.expect.startsWith('dead:')) { answer = c.expect.slice(5); why = F[answer].summary; }
    else why = c.say;
    QUIZ.push({ id: 'q_' + id, clip: id, answer, why });
  }
  // 文字题：没有片段的规则
  const STILLS = [
    { id: 'q_delay', foul: 'delay_of_game', text: '裁判把球放好、做出示意后，进攻方过了 25 秒还没开球。' },
    { id: 'q_blitzsig', foul: 'illegal_blitz_signal', text: '开球前，三名防守队员同时举手示意要冲传。' },
    { id: 'q_touch', foul: 'illegal_touching', text: '四分卫传出的球没人碰到，落地的瞬间他自己扑上去把球按住。' },
    { id: 'q_backpass', foul: 'illegal_backward_pass', text: '跑锋已经跑过开球线 3 码，又把球向后递给了队友。' },
    { id: 'q_kick', foul: 'illegal_kick', text: '持球人跑动时球掉了，他顺势用脚把球向前踢了一下。' },
    { id: 'q_kickpass', foul: 'kick_pass', text: '传球飞在空中，一名队员故意伸脚去踢这个球。' },
    { id: 'q_six', foul: 'illegal_participation', text: '换人的时候一个人先上了场，另一个人还没下去，就开球了。' },
    { id: 'q_coach', foul: 'game_interference', text: '球滚到边线附近，教练伸手把球挡住了，没让队员碰到。' },
    { id: 'q_taunt', foul: 'unsport_other', text: '达阵之后，队员对着对方做鬼脸、大喊“你们太慢了”。' },
    { id: 'q_motion', foul: 'illegal_motion', text: '开球前，两名外接手同时横向移动。' },
    { id: 'q_snap', foul: 'illegal_snap', text: '中锋把球拿起来转了两圈，才递给四分卫。' },
    { id: 'q_sub', foul: 'sideline_interference', text: '比赛还在进行，替补队员走出了球队区，站在边线外面看。' },
    { id: 'q_none1', foul: null, text: '持球人被拔旗前转身侧身躲开了防守人，继续往前跑。' },
    { id: 'q_none2', foul: null, text: '开球时站在 8 码外的防守队员直接冲向四分卫，拔下了他的旗。' },
    { id: 'q_none3', foul: null, text: '跑锋接过递球后跑过开球线，又往回传给身后的四分卫。' },
    { id: 'q_none4', foul: null, text: '防守人在开球前左右晃动，但没有越过开球线，开球后才冲过去。' },
  ];
  for (const s of STILLS) QUIZ.push({ id: s.id, still: s.text, answer: s.foul, why: s.foul ? F[s.foul].summary : '这些动作都在规则允许范围内，比赛继续。' });

  /* ================= 规则课 ================= */
  const LESSONS = [
    { id: 'l_pull', no: 1, title: '拔旗就停', goal: '知道腰旗橄榄球怎么“拦住”对手：拔旗，不撞人。', rules: ['k_flag', 'illegal_contact', 'illegal_flag_pull'],
      pairs: [['pull_ok', 'contact_bad'], ['pull_ok', 'wrong_flag']], quiz: ['q_contact_bad', 'q_pull_ok', 'q_wrong_flag'], scenario: 'first_drive',
      points: ['防守只有一个任务：拔下持球人的旗。', '推、撞、抱、伸脚都犯规，罚 10 码还送对方首攻。', '拔旗前看清球在谁手里，拔错也犯规。'],
      drill: '影子拔旗：两人一组，10×10 码，防守人只能追、不能碰到身体，30 秒一轮。' },
    { id: 'l_qb', no: 2, title: '四分卫的三条线', goal: '记住 7 秒线、开球线、5 码线。', rules: ['delay_of_pass', 'illegal_run_qb', 'illegal_run_zone'],
      pairs: [['throw_ok', 'seven_bad'], ['qbrun_ok', 'qbrun_bad'], ['norun_ok', 'norun_bad']], quiz: ['q_seven_bad', 'q_qbrun_bad', 'q_norun_bad'], scenario: 'goal_line_pass',
      points: ['开球后 7 秒内必须出手（传球或递球）。', '球没经过别人手，四分卫不能跑过开球线。', '在对方 5 码线内开球，只能打传球。'],
      drill: '“三条线”折返：在开球线、7 秒位、5 码线各放标志，听口令跑到对应的线并说出规则。' },
    { id: 'l_rush', no: 3, title: '防守的 7 码', goal: '搞懂谁能冲、什么时候能冲。', rules: ['illegal_rush', 'offside', 'false_start'],
      pairs: [['rush_ok', 'rush_bad'], ['pull_ok', 'offside']], quiz: ['q_rush_bad', 'q_offside', 'q_false_start'], scenario: 'blitz_sack',
      points: ['开球时站在 7 码线外的防守人可以直接冲四分卫。', '离线不足 7 码的人，要等球出手才能过线。', '开球前谁都不能越过开球线。'],
      drill: '冲传计时：从 7 码线起跑，记录到拔旗的时间，目标 2.5 秒以内。' },
    { id: 'l_downs', no: 4, title: '四档与首攻线', goal: '看懂档数、首攻线和中线。', rules: ['k_downs', 'k_mid', 'k_turnover'],
      pairs: [['firstdown_ok', 'seven_bad']], quiz: ['q_firstdown_ok', 'q_none2', 'q_seven_bad'], scenario: 'third_and_2',
      points: ['4 档机会，过黄线就重新得 4 档。', '过中线只有第一次给首攻，之后要打到达阵。', '4 档失败，对方在本方 5 码线开始。'],
      drill: '锥桶四档：放 4 个桶，每过一次黄线就重新摆，让队员说出“第几档”。' },
    { id: 'l_guard', no: 5, title: '持球人不护旗', goal: '分清合法的躲闪和犯规的护旗。', rules: ['flag_guarding', 'jumping', 'diving'],
      pairs: [['dodge_ok', 'guard_bad'], ['dodge_ok', 'jump_bad'], ['dodge_ok', 'dive_bad']], quiz: ['q_guard_bad', 'q_jump_bad', 'q_dive_bad'], scenario: 'safety_escape',
      points: ['用手、胳膊、腿或球挡旗都算护旗。', '跳起来、鱼跃前扑也算护旗。', '转身、侧身、下蹲是允许的。'],
      drill: '拔旗 + 举双手：持球人双手举高跑动，逼自己不用手挡。' },
    { id: 'l_score', no: 6, title: '达阵之后', goal: '会算分、会选附加分。', rules: ['k_score', 'k_try', 'k_safety', 'k_touchback'],
      pairs: [['norun_ok', 'norun_bad']], quiz: ['q_norun_ok', 'q_none2', 'q_norun_bad'], scenario: 'pat_choice',
      points: ['达阵 6 分，然后选 1 分（5 码线，只能传）或 2 分（10 码线）。', '在本方端区被拔旗，对方得 2 分（安全分）。', '抄截后在端区站住，球放回本方 5 码线。'],
      drill: '附加分算术：让队员自己算“落后 2 分该选几分”，再到场上验证。' },
    { id: 'l_pass', no: 7, title: '传球与递球', goal: '知道什么时候能传、能递。', rules: ['illegal_forward_pass', 'illegal_handoff', 'dpi', 'shielding'],
      pairs: [['throw_ok', 'fwdpass_bad'], ['pull_ok', 'handoff_c'], ['pull_ok', 'dpi_bad'], ['pull_ok', 'screen_bad']], quiz: ['q_fwdpass_bad', 'q_dpi_bad', 'q_screen_bad'], scenario: 'long_third',
      points: ['向前传球必须在开球线后，一档只能传一次。', '递球不过线，中锋不能接向前递球。', '球在空中别碰接球人；无球队员不挡路。'],
      drill: '开球线出手：四分卫踩线练出手；无球队员练“跑开不挡人”。' },
    { id: 'l_respect', no: 8, title: '做个体面的球员', goal: '知道规则背后的礼貌和安全。', rules: ['unsport_flag', 'unsport_other', 'k_sub'],
      pairs: [['pull_ok', 'toss_flag']], quiz: ['q_toss_flag', 'q_taunt', 'q_sub'], scenario: 'goal_line_stand',
      points: ['拔下的旗要还，或者放在原地。', '不说脏话、不挑衅，比赛结束握手。', '换人在死球时进行，场上人数不能多。'],
      drill: '每场训练结束固定两队握手击掌；拔旗后双手递还腰旗。' },
  ];

  /* ================= 情景挑战 ================= */
  // side: 'O' 你进攻 / 'D' 你防守。goal: firstDown 拿首攻 / score 达阵或得分 / stop 防住这一轮 / sack 擒杀 / advance 推进码数 / hold 守住到结束
  const SCENARIOS = [
    { id: 'first_drive', no: 1, cat: '入门', title: '第一轮进攻', side: 'O', state: { half: 1, clock: 400, scores: { A: 0, B: 0 }, off: 'A', down: 1, yardline: 5, lineToGain: 25 }, goal: { type: 'firstDown', plays: 4 },
      desc: '从本方 5 码线开始，4 档之内拿一个首攻。', hint: '第一档不用急，先挑一个短传或递球稳稳拿几码。', teach: '首攻线是黄线，过线就重新得 4 档。' },
    { id: 'third_and_2', no: 2, cat: '进攻', title: '三档两码', side: 'O', state: { half: 1, clock: 300, scores: { A: 0, B: 6 }, off: 'A', down: 3, yardline: 20, lineToGain: 25 }, goal: { type: 'firstDown', plays: 2 },
      desc: '第三档，差 2 码。拿不到，下一档就要交球了。', hint: '只差 2 码：对方可能冲传，内切或递球都稳。', teach: '短码数优先保证接住，不贪长传。' },
    { id: 'goal_line_pass', no: 3, cat: '进攻', title: '三码线只能传', side: 'O', state: { half: 2, clock: 200, scores: { A: 6, B: 12 }, off: 'A', down: 1, yardline: 47, lineToGain: 50 }, goal: { type: 'score', plays: 3 },
      desc: '球在对方 3 码线，3 次机会达阵。这里是无跑区。', hint: '跑球卡被锁住了——用「双外切」或「扎堆散开」。', teach: '无跑区：开球点在对方 5 码线内，只能传。' },
    { id: 'fourth_short', no: 4, cat: '进攻', title: '四档一码', side: 'O', state: { half: 2, clock: 150, scores: { A: 12, B: 6 }, off: 'A', down: 4, yardline: 36, lineToGain: 37 }, goal: { type: 'firstDown', plays: 1 },
      desc: '第四档只差 1 码。失败的话，对方在本方 5 码线开始。', hint: '递球中路最稳；对方一定冲传，传球要快。', teach: '四档失败不是在原地换球权，对方从本方 5 码线开始。' },
    { id: 'long_third', no: 5, cat: '进攻', title: '三档长码', side: 'O', state: { half: 2, clock: 240, scores: { A: 6, B: 6 }, off: 'A', down: 3, yardline: 15, lineToGain: 25 }, goal: { type: 'firstDown', plays: 2 },
      desc: '第三档差 10 码，需要一次大码数。', hint: '防守会退着防短传，纵深和角路线有机会。', teach: '长码数别急着扔短的：接住也不够码。' },
    { id: 'two_minute', no: 6, cat: '进攻', title: '两分钟追分', side: 'O', state: { half: 2, clock: 110, scores: { A: 12, B: 18 }, off: 'A', down: 1, yardline: 20, lineToGain: 25 }, goal: { type: 'score', plays: 4 },
      desc: '落后 6 分，最后不到 2 分钟，4 档之内要达阵。', hint: '先过中线拿首攻，再想达阵；出界和未完成会停表。', teach: '时间少的时候，优先选能停表的打法（传球出界、未完成）。' },
    { id: 'no_timeout', no: 7, cat: '进攻', title: '没有暂停了', side: 'O', state: { half: 2, clock: 60, scores: { A: 13, B: 19 }, off: 'A', down: 2, yardline: 30, lineToGain: 33, timeouts: { A: 0, B: 2 } }, goal: { type: 'score', plays: 3 },
      desc: '落后 6 分，1 分钟，没有暂停，3 次机会。', hint: '递球被拔旗表不停；传球未完成才停表。', teach: 'U10 不停表时，每一秒都珍贵：别把时间耗在递球上。' },
    { id: 'protect_lead', no: 8, cat: '进攻', title: '领先耗时间', side: 'O', state: { half: 2, clock: 70, scores: { A: 18, B: 12 }, off: 'A', down: 1, yardline: 15, lineToGain: 25 }, goal: { type: 'hold', plays: 6 },
      desc: '领先 6 分，最后一分钟多，你持球。别丢球权，耗完时间。', hint: '递球中路最稳，不冒险传；不要出界（出界不一定停表，但别给对手机会）。', teach: '领先方的时间管理：稳拿码数，不送球权。' },
    { id: 'safety_escape', no: 9, cat: '进攻', title: '本方一米', side: 'O', state: { half: 2, clock: 400, scores: { A: 6, B: 6 }, off: 'A', down: 1, yardline: 1, lineToGain: 25 }, goal: { type: 'advance', yards: 6, plays: 2 },
      desc: '球在本方 1 码线。别退进端区（安全分），2 档之内推进 6 码。', hint: '四分卫别后撤太深；短传或递球赶紧离开端区。', teach: '持球人在本方端区被拔旗 = 对方得 2 分并拿回球权。' },
    { id: 'short_field', no: 10, cat: '进攻', title: '好的开始位置', side: 'O', state: { half: 2, clock: 180, scores: { A: 6, B: 12 }, off: 'A', down: 1, yardline: 30, lineToGain: 50 }, goal: { type: 'score', plays: 4 },
      desc: '球在对方 20 码线，4 档达阵。', hint: '已经过中线，没有中路首攻：每一档都要有产出。', teach: '过中线后没有首攻，要一路打到达阵。' },
    { id: 'pat_choice', no: 11, cat: '进攻', title: '附加分怎么选', side: 'O', state: { half: 2, clock: 30, scores: { A: 19, B: 20 }, off: 'A', isTry: true, tryValue: 2, yardline: 40 }, goal: { type: 'score', plays: 1 },
      desc: '刚达阵，现在 19:20。打 2 分成功就 21:20 获胜；打 1 分只是 20:20 平局。', hint: '2 分从 10 码线打；盯紧中间的接球人。', teach: '附加分：1 分在 5 码线（只能传），2 分在 10 码线。选哪个要看分差。' },
    { id: 'goal_line_stand', no: 12, cat: '防守', title: '门口守住', side: 'D', state: { half: 2, clock: 200, scores: { A: 12, B: 6 }, off: 'B', down: 1, yardline: 44, lineToGain: 50 }, goal: { type: 'stop', plays: 4 },
      desc: '对方在你方 6 码线开始，4 档守住。', hint: '无跑区，对方只能传：用“区域·冲传”压迫四分卫。', teach: '对方只能传，就派一个人冲、其他人守区域。' },
    { id: 'third_stop', no: 13, cat: '防守', title: '三档防传', side: 'D', state: { half: 2, clock: 240, scores: { A: 6, B: 6 }, off: 'B', down: 3, yardline: 30, lineToGain: 33 }, goal: { type: 'stop', plays: 1 },
      desc: '对方三档差 3 码。守住这一档就拿到球权。', hint: '对方要短传：区域防守不冲传，防住短路线。', teach: '短码数用区域，别贴太近给对方纵深机会。' },
    { id: 'blitz_sack', no: 14, cat: '防守', title: '冲传擒杀', side: 'D', state: { half: 2, clock: 300, scores: { A: 0, B: 0 }, off: 'B', down: 2, yardline: 22, lineToGain: 25 }, goal: { type: 'sack', plays: 2 },
      desc: '2 档之内，在四分卫出手前拔掉他的旗。', hint: '选“盯人·冲传”，开球后控制 7 码线外的那个人直接冲。', teach: '站在 7 码线外的防守人可以直接冲四分卫。' },
    { id: 'pat_def', no: 15, cat: '防守', title: '防住 2 分', side: 'D', state: { half: 2, clock: 10, scores: { A: 20, B: 18 }, off: 'B', isTry: true, tryValue: 2, yardline: 40 }, goal: { type: 'stop', plays: 1 },
      desc: '对方打 2 分附加分，防住就赢。', hint: '从 10 码线打，必须传球：盯紧接球人，别漏中间。', teach: '附加分只有一档；防守抄截回到达阵还能得 2 分。' },
    { id: 'red_zone_def', no: 16, cat: '防守', title: '守住最后 20 码', side: 'D', state: { half: 2, clock: 90, scores: { A: 12, B: 13 }, off: 'B', down: 1, yardline: 30, lineToGain: 50 }, goal: { type: 'stop', plays: 4 },
      desc: '落后 1 分，对方在你方 20 码线。守住就有机会。', hint: '盯人贴身，别让对方轻松接球起步。', teach: '落后时防守的首要任务是不丢达阵。' },
    { id: 'clock_kill_def', no: 17, cat: '防守', title: '把球权抢回来', side: 'D', state: { half: 2, clock: 50, scores: { A: 13, B: 7 }, off: 'B', down: 1, yardline: 15, lineToGain: 25 }, goal: { type: 'stop', plays: 4 },
      desc: '领先 6 分，对方持球，50 秒。别让他拿首攻。', hint: '三档四档大胆冲传，别让四分卫舒服出手。', teach: '领先方防守：用冲传逼迫对方仓促出手。' },
    { id: 'down_six', no: 18, cat: '防守', title: '落后一个达阵', side: 'D', state: { half: 2, clock: 80, scores: { A: 6, B: 12 }, off: 'B', down: 3, yardline: 35, lineToGain: 38 }, goal: { type: 'stop', plays: 2 },
      desc: '落后 6 分，对方三档。防下来还有一次进攻机会。', hint: '差 3 码：区域不冲传，贴住短路线。', teach: '时间不够时先想“怎么拿回球权”。' },
    { id: 'midfield_run', no: 19, cat: '进攻', title: '中线前四档', side: 'O', state: { half: 2, clock: 120, scores: { A: 6, B: 6 }, off: 'A', down: 4, yardline: 22, lineToGain: 25 }, goal: { type: 'firstDown', plays: 1 },
      desc: '第四档差 3 码到中线。中线首攻值得冒险吗？', hint: '只差 3 码：递球中路或快速内切。', teach: '中线首攻是“新的一轮”，值得争取。' },
    { id: 'tie_pat', no: 20, cat: '进攻', title: '稳稳拿一分', side: 'O', state: { half: 2, clock: 5, scores: { A: 25, B: 24 }, off: 'A', isTry: true, tryValue: 1, yardline: 45 }, goal: { type: 'score', plays: 1 },
      desc: '最后一攻刚达阵，25:24 领先。附加分选 1 分还是 2 分？', hint: '领先 1 分：选 1 分最稳（5 码线，只能传）。', teach: '附加分的选择要看分差：领先 1 分时 1 分就让对方必须达阵。' },
  ];
  for (const s of SCENARIOS) s.state.scores = Object.assign({ A: 0, B: 0 }, s.state.scores);

  /* ================= 专项训练 ================= */
  const DRILLS = [
    { id: 'qb_read', no: 1, name: '四分卫读防守', who: '你当四分卫', icon: 'eye', rounds: 8, unit: '次接住', goal: [3, 5, 6],
      desc: '8 次传球进攻。点一下接球人把球传给他，看他身边最近的防守人有多远。', tip: '接球人脚下有绿圈表示身边空。有人冲到面前时赶紧出手。' },
    { id: 'wr_route', no: 2, name: '跑出空当', who: '你当接球手', icon: 'run', rounds: 6, unit: '码', goal: [8, 16, 24],
      desc: '6 档，你控制 11 号接球手。跑出空当，电脑四分卫会把球传给你，接住后继续往前跑。', tip: '远离防守人跑动，别挤到队友旁边。' },
    { id: 'rb_move', no: 3, name: '跑锋找空当', who: '你当跑锋', icon: 'flash', rounds: 6, unit: '码', goal: [6, 14, 22],
      desc: '6 次递球，控制跑锋往前冲，累计码数。', tip: '斜着跑拉开追兵的角度；看到防守人贴上来就变向。' },
    { id: 'rush', no: 4, name: '冲传擒杀', who: '你当冲传手', icon: 'target', rounds: 6, unit: '次擒杀', goal: [1, 2, 3],
      desc: '6 档，你控制冲传手，在四分卫出手前拔掉他的旗。', tip: '直线冲向四分卫，别被他晃开；他一出手就不能再拔了。' },
    { id: 'cover', no: 5, name: '盯人防守', who: '你当角卫', icon: 'shield', rounds: 6, unit: '码（越少越好）', goal: [18, 10, 5], lowerBetter: true,
      desc: '6 档，你防守对方 11 号接球手，不让他接到球、少让他推进。', tip: '站在接球人和达阵区之间；球飞过来时去抢落点。' },
  ];

  /* ================= 教学局（新手引导）脚本 ================= */
  // 每一步：触发条件 + 教练条文字 + 需要完成的动作；完成条件满足后进入下一步
  const TUTORIAL = [
    { id: 'welcome', text: '欢迎来到腰旗小将！腰旗橄榄球最重要的一条规则：<b>拔下持球人的腰旗，他就停下来</b>，不能撞人、推人。跟我练两三分钟，传球、跑动、拔旗全会。', wait: 'tap' },
    { id: 'pick', text: '现在你进攻。先选一张战术卡——点<b>「双外切」</b>试试（小图画的就是跑位路线）。', only: 'quick_out' },
    { id: 'snap', text: '战术好了。点右下角橙色<b>「开球」</b>（或按 Enter、点右边「立即开球」）。', touchText: '战术好了。点右下角橙色<b>「开球」</b>，或点上方「立即开球」。' },
    { id: 'throw', text: '点一下接球人传球：点<b>脚下大光环的队友</b>（鼠标左键点他 / 按数字 <b>1</b> / 点右下号码按钮）。按住 <b>WASD</b> 还能边移动边传，球一离手就换你控制接球的人！', touchText: '点一下接球人传球：点<b>脚下大光环的队友</b>，或点右下号码按钮。左手<b>按住草地拖动</b>出摇杆还能边移动边传，球一离手就换你控制接球的人！' },
    { id: 'run', text: '接住了！现在控制拿球的人（白圈金箭头）：按 <b>WASD / 方向键</b> 或按住草地拖动往<b>黄线</b>冲！被逼急了点身后队友<b>横传</b>。', touchText: '接住了！现在控制拿球的人（白圈金箭头）：在草地上<b>按住拖动</b>往<b>黄线</b>冲！被逼急了点身后队友或右下号码按钮<b>横传</b>。' },
    { id: 'pulled', text: '这一档打完了：被拔旗（或者没接到球）就停下，接着打<b>第 {down} 档</b>。把球推过<b>黄线</b>就重新得 4 档。' },
    { id: 'seven', text: '小提示：四分卫头上数字是 <b>7 秒</b>倒计时，数到 0 不出手丢一档。这档自由发挥（可传、可横传、可跑），打完就换你练防守！' },
    { id: 'defpick', text: '换你防守了！选一张防守卡——先点<b>「盯人·不冲」</b>（选完即开球）。', only: 'man' },
    { id: 'deflive', text: '你控制防守队员（白圈金箭头）：按 <b>WASD / 方向键</b> 或按住草地拖动，跟着<b>金色弧线</b>追持球人，贴近<b>自动拔旗</b>。想换人防按 <b>Q / Tab</b> 或点右下「切人」。', touchText: '你控制防守队员（白圈金箭头）：在草地上<b>按住拖动</b>，跟着<b>金色弧线</b>追持球人，贴近<b>自动拔旗</b>。想换人防就<b>点一下其他防守人</b>或右下「换防」。' },
    { id: 'defdone', text: '干得好！防守的目标就是不让他拿到黄线：四档过不去，球权就是你的。' },
    { id: 'done', text: '教学局完成！以后遇到吹哨，会请你看回放当裁判。剩下的时间随便打。' },
  ];

  const TIPS = [
    '被拔旗就停，码数从拔旗的地方算。',
    '黄线是首攻线，过线就重新得 4 档。',
    '开球后 7 秒内必须出手，看四分卫头上的倒计时。',
    '球没经过别人手，四分卫不能自己跑过开球线。',
    '在对方 5 码线里开球只能传球，跑球卡会锁上。',
    '7 码线外的防守人才能直接冲四分卫。',
    '接球人脚下有绿圈 = 身边空，可以传。',
    '第四档过不了黄线，对方在本方 5 码线开始。',
    '达阵 6 分，附加分 1 分在 5 码线、2 分在 10 码线。',
    '防守只能拔旗，推撞抱都犯规。',
  ];

  const LADDER = ['没遇到', '见过', '会判', '会做', '稳'];

  YQ.LEARN = { CODEX, COACH, CONCEPTS, CLIPS, PRE_SECONDS, QUIZ, STILLS, LESSONS, SCENARIOS, DRILLS, TUTORIAL, TIPS, LADDER };
})();
