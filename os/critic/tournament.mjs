// Pairwise knockout: "which of these two would you rather post?" A judge returns 0 or 1.
// Default judge is the critic score; an LLM judge can be passed in (see writer/llm.mjs).
export async function tournament(entries, judge = async (a, b) => (b.score.total > a.score.total ? 1 : 0)) {
  let round = entries.slice();
  const log = [];
  while (round.length > 1) {
    const next = [];
    for (let i = 0; i < round.length; i += 2) {
      if (i + 1 >= round.length) { next.push(round[i]); continue; }
      const w = await judge(round[i], round[i + 1]);
      const [win, lose] = w ? [round[i + 1], round[i]] : [round[i], round[i + 1]];
      log.push({winner: win.story.id, loser: lose.story.id});
      next.push(win);
    }
    round = next;
  }
  return {winner: round[0], log};
}
