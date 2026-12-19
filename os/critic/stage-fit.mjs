// "Can this stage actually shoot it?" — scores a story against a stage's capability card.
export function stageFit(story, caps) {
  const notes = [];
  let score = 1;
  const settings = caps.settings || [];
  if (story.setting?.id && settings.length && !settings.includes(story.setting.id)) { score -= 0.25; notes.push(`stage: ${caps.id} 没有 ${story.setting.id} 场景`); }
  if (story.cast.length > (caps.performance?.maxCast || 2)) { score -= 0.3; notes.push(`stage: ${caps.id} 最多 ${caps.performance.maxCast} 个演员`); }
  const emos = new Set(caps.performance?.emotions || []);
  const used = new Set(story.beats.flatMap((b) => [...(b.lines || []).map((l) => l.emotion), b.reaction?.emotion]).filter((e) => e && e !== "neutral"));
  const missing = [...used].filter((e) => !emos.has(e));
  if (used.size && missing.length) {
    const reactionHeavy = story.beats.filter((b) => b.reaction).length;
    score -= Math.min(0.35, 0.05 * missing.length + 0.03 * reactionHeavy);
    notes.push(`stage: ${caps.id} 演不出表情 ${missing.join("/")}，笑点要靠镜头和后期`);
  }
  const actions = new Set(caps.performance?.actions || []);
  const badActions = story.beats.map((b) => b.action).filter((a) => a && !actions.has(a));
  if (badActions.length) { score -= 0.1; notes.push(`stage: ${caps.id} 不支持动作 ${[...new Set(badActions)].join("/")}`); }
  return {score: Math.max(0, Number(score.toFixed(2))), notes};
}
