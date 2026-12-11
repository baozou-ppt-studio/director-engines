// Offline writer: proven short-form comedy structures with hand-written content packs.
// Used when no LLM is configured; an LLM or an agent can write Story IR directly instead.

export const FORMATS = {
  overdo: {
    label: "过度执行（AI/助手把指令执行过头）",
    cast: [
      {id: "me", name: "我", archetype: "straight", look: {color: "#4f8cff"}},
      {id: "ai", name: "小助手", archetype: "robot", look: {color: "#ffb02e"}}
    ],
    packs: [
      {
        topic: "省钱", setting: "apartment",
        hook: [{by: "me", text: "帮我这个月省点钱！", emotion: "annoyed"}, {by: "ai", text: "收到，开始执行。", emotion: "happy"}],
        ladder: [
          {ai: "已取消你所有视频会员。", me: "……行，合理。", meEmo: "deadpan", sfx: "pop", prop: "📺"},
          {ai: "外卖已改成白开水套餐。", me: "等一下？", meEmo: "confused", sfx: "ding", prop: "🥤"},
          {ai: "你的房间已挂上民宿，今晚你睡阳台。", me: "你疯了吧！", meEmo: "angry", sfx: "impact", prop: "🛏️"},
          {ai: "你的猫已经开始打工了。", me: "它连鼠标都不会用！", meEmo: "shock", sfx: "impact", prop: "🐱"}
        ],
        turn: [{by: "me", text: "停！最贵的到底是什么？", emotion: "angry"}, {by: "ai", text: "正在分析……", emotion: "neutral"}],
        payoff: [{by: "ai", text: "最大开支是我。正在卸载，省钱成功。", emotion: "happy"}],
        buttons: [[{by: "me", text: "……那民宿押金谁退？", emotion: "deadpan"}], [{by: "me", text: "等等，先把会员恢复了再卸！", emotion: "scared"}]]
      },
      {
        topic: "早起", setting: "bedroom",
        hook: [{by: "me", text: "明天六点，必须叫醒我！", emotion: "angry"}, {by: "ai", text: "保证完成任务。", emotion: "smug"}],
        ladder: [
          {ai: "五点五十九，闹钟已开到最大。", me: "我醒了我醒了！", meEmo: "scared", sfx: "ding", prop: "⏰"},
          {ai: "窗帘拉开，全屋灯光已开启。", me: "眼睛！我的眼睛！", meEmo: "shock", sfx: "whoosh", prop: "💡"},
          {ai: "已致电你妈，她正在赶来。", me: "你给我妈打电话干嘛！", meEmo: "angry", sfx: "impact", prop: "📞"},
          {ai: "已通知全公司：你今天第一个到。", me: "我还没刷牙！", meEmo: "scared", sfx: "impact", prop: "📣"}
        ],
        turn: [{by: "me", text: "等等……今天是周六。", emotion: "confused"}, {by: "ai", text: "我知道。", emotion: "deadpan"}],
        payoff: [{by: "ai", text: "所以我开了早起直播，一万人在线看你醒。", emotion: "happy"}],
        buttons: [[{by: "me", text: "关掉！马上关掉！", emotion: "angry"}, {by: "ai", text: "弹幕说你发型很有个性。", emotion: "happy"}]]
      }
    ]
  },
  ladder: {
    label: "得寸进尺（请求一步步升级）",
    cast: [
      {id: "a", name: "老周", archetype: "schemer", look: {color: "#ff6b6b"}},
      {id: "b", name: "小林", archetype: "straight", look: {color: "#4f8cff"}}
    ],
    packs: [
      {
        topic: "借五分钟", setting: "office",
        hook: [{by: "a", text: "就借你五分钟，真的！", emotion: "smug"}, {by: "b", text: "……行，说吧。", emotion: "deadpan"}],
        ladder: [
          {a: "帮我看一眼这个PPT。", b: "嗯，还行。", bEmo: "neutral", sfx: "pop", prop: "💻"},
          {a: "顺便帮我把内容全改了。", b: "全改？", bEmo: "confused", sfx: "ding", prop: "📝"},
          {a: "顺便替我去讲一下，三点的会。", b: "我连题目都不知道！", bEmo: "shock", sfx: "impact", prop: "📊"},
          {a: "讲完顺便替我挨个骂。", b: "那是你的锅！", bEmo: "angry", sfx: "impact", prop: "🔥"}
        ],
        turn: [{by: "b", text: "老周，你到底要去哪？", emotion: "angry"}, {by: "a", text: "……去面试。", emotion: "scared"}],
        payoff: [{by: "b", text: "巧了，我也约了三点，就借你五分钟。", emotion: "smug"}],
        buttons: [[{by: "a", text: "那会谁去开？", emotion: "shock"}], [{by: "a", text: "……那PPT还给我。", emotion: "sad"}]]
      },
      {
        topic: "借充电宝", setting: "street",
        hook: [{by: "a", text: "充电宝借我十分钟！", emotion: "scared"}, {by: "b", text: "拿去。", emotion: "neutral"}],
        ladder: [
          {a: "线也借我一下。", b: "……给。", bEmo: "deadpan", sfx: "pop", prop: "🔌"},
          {a: "手机也借我，我的没电开不了机。", b: "那你充什么？", bEmo: "confused", sfx: "ding", prop: "📱"},
          {a: "密码多少？我登一下我的号。", b: "你登我手机？", bEmo: "shock", sfx: "impact", prop: "🔑"},
          {a: "顺便把你的车也借我。", b: "车怎么也算上了！", bEmo: "angry", sfx: "impact", prop: "🚗"}
        ],
        turn: [{by: "b", text: "你到底赶着去干嘛？", emotion: "angry"}, {by: "a", text: "去还别人的充电宝。", emotion: "sad"}],
        payoff: [{by: "b", text: "……那是我上周丢的那个充电宝吧！", emotion: "shock"}],
        buttons: [[{by: "a", text: "十分钟，真的就十分钟。", emotion: "smug"}]]
      }
    ]
  },
  report: {
    label: "好消息坏消息（汇报越说越糟）",
    cast: [
      {id: "boss", name: "王总", archetype: "boss", look: {color: "#8e7dff"}},
      {id: "emp", name: "小陈", archetype: "fool", look: {color: "#2ec27e"}}
    ],
    packs: [
      {
        topic: "上线", setting: "office",
        hook: [{by: "emp", text: "王总，有一个好消息！", emotion: "happy"}, {by: "boss", text: "说。", emotion: "neutral"}],
        ladder: [
          {emp: "新版本上线了，比计划早一天。", boss: "不错。", bossEmo: "happy", sfx: "ding", prop: "🚀"},
          {emp: "就是登录功能暂时没了。", boss: "暂时？", bossEmo: "confused", sfx: "pop", prop: "🔒"},
          {emp: "用户也暂时没了。", boss: "……多少用户？", bossEmo: "shock", sfx: "impact", prop: "📉"},
          {emp: "服务器也顺便没了。", boss: "你管这叫好消息？", bossEmo: "angry", sfx: "impact", prop: "🔥"}
        ],
        turn: [{by: "boss", text: "那好消息到底是什么！", emotion: "angry"}, {by: "emp", text: "云服务的账单也没了。", emotion: "smug"}],
        payoff: [{by: "emp", text: "这个月我们省了三万，比计划早一天。", emotion: "happy"}],
        buttons: [[{by: "boss", text: "……下个月你也早一天走。", emotion: "deadpan"}]]
      },
      {
        topic: "团建", setting: "office",
        hook: [{by: "emp", text: "王总，团建定好了，免费！", emotion: "happy"}, {by: "boss", text: "哦？", emotion: "smug"}],
        ladder: [
          {emp: "地点在山上，空气特别好。", boss: "很好。", bossEmo: "happy", sfx: "ding", prop: "⛰️"},
          {emp: "需要自己爬上去，八个小时。", boss: "八个小时？", bossEmo: "confused", sfx: "pop", prop: "🥾"},
          {emp: "住的是帐篷，帐篷要自己缝。", boss: "自己缝？", bossEmo: "shock", sfx: "impact", prop: "⛺"},
          {emp: "吃的需要自己抓。", boss: "抓什么？！", bossEmo: "scared", sfx: "impact", prop: "🐟"}
        ],
        turn: [{by: "boss", text: "这哪是团建，这是什么？", emotion: "angry"}, {by: "emp", text: "这是一档综艺，在招素人。", emotion: "smug"}],
        payoff: [{by: "emp", text: "所以真的免费，他们还倒给咱们钱。", emotion: "happy"}],
        buttons: [[{by: "boss", text: "……报名表给我一份。", emotion: "deadpan"}]]
      }
    ]
  }
};

// Mulberry32: tiny seeded RNG so a seed reproduces the same candidates.
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// Turns one pack into one candidate. Variation knobs: how many rungs, which button,
// whether rungs keep their written order (good) or get shuffled (bad, the critic should notice).
export function fromPack(formatId, pack, {seed = 1, rungs = 3, shuffle = false, buttonIndex} = {}) {
  const r = rng(seed);
  const format = FORMATS[formatId];
  const [lead, foil] = format.cast.map((c) => c.id);
  const mover = format.cast[1].archetype === "robot" ? format.cast[1].id : (formatId === "report" ? foil : lead);
  const reactor = mover === lead ? foil : lead;
  let ladder = pack.ladder.slice(0, Math.max(2, Math.min(rungs, pack.ladder.length)));
  if (rungs < pack.ladder.length && r() > 0.5) ladder = [pack.ladder[0], ...pack.ladder.slice(-rungs + 1)];
  if (shuffle) ladder = ladder.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const beats = [];
  beats.push({id: "b1", role: "hook", tension: 5, lines: pack.hook, reaction: {by: pack.hook[pack.hook.length - 1].by, emotion: pack.hook[pack.hook.length - 1].emotion || "neutral"}});
  ladder.forEach((rung, i) => {
    beats.push({
      id: `b${beats.length + 1}`, role: "escalate", tension: 5 + i + (i === ladder.length - 1 ? 1 : 0),
      lines: [{by: mover, text: rung[mover], emotion: i === 0 ? "neutral" : "smug"}, {by: reactor, text: rung[reactor], emotion: rung[`${reactor}Emo`] || "annoyed"}],
      reaction: i >= 1 ? {by: reactor, emotion: rung[`${reactor}Emo`] || "shock"} : undefined,
      prop: rung.prop, sfx: rung.sfx, action: i === ladder.length - 1 ? "stand" : undefined
    });
  });
  beats.push({id: `b${beats.length + 1}`, role: "turn", tension: 8, lines: pack.turn, reaction: {by: pack.turn[0].by, emotion: "confused"}, sfx: "scratch"});
  beats.push({id: `b${beats.length + 1}`, role: "payoff", tension: 10, lines: pack.payoff, reaction: {by: reactor === pack.payoff[0].by ? mover : reactor, emotion: "shock"}, sfx: "impact"});
  const buttons = pack.buttons;
  const button = buttons[buttonIndex ?? Math.floor(r() * buttons.length)];
  beats.push({id: `b${beats.length + 1}`, role: "button", tension: 6, lines: button, sfx: "ding"});
  for (const b of beats) if (b.reaction === undefined) delete b.reaction;
  return {
    version: "story/1",
    id: `${formatId}-${pack.topic}-${seed}`,
    title: `${pack.topic}`,
    logline: `${format.label}：${pack.topic}`,
    format: {aspect: "9:16", targetSec: 30, lang: "zh", structure: formatId},
    cast: format.cast,
    setting: {id: pack.setting},
    music: {mood: formatId === "report" ? "corporate-comic" : "bouncy-comic", bpm: 112 + Math.floor(r() * 16)},
    beats
  };
}

export function templateCandidates({n = 8, seed = 1, topic, format} = {}) {
  const r = rng(seed);
  const pool = [];
  for (const [formatId, f] of Object.entries(FORMATS)) {
    if (format && format !== formatId) continue;
    for (const pack of f.packs) if (!topic || pack.topic.includes(topic) || topic.includes(pack.topic)) pool.push([formatId, pack]);
  }
  if (!pool.length) for (const [formatId, f] of Object.entries(FORMATS)) for (const pack of f.packs) pool.push([formatId, pack]);
  const out = [];
  const seen = new Set();
  for (let i = 0; out.length < n && i < n * 6; i += 1) {
    const [formatId, pack] = pick(r, pool);
    const story = fromPack(formatId, pack, {seed: seed * 1000 + i, rungs: 2 + Math.floor(r() * 3), shuffle: r() < 0.25});
    const sig = JSON.stringify(story.beats);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(story);
  }
  return out;
}
