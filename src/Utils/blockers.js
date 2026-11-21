// Blockers: the answers to the important (highlight) questions, like "Is anything blocking you?".
// Plain functions (no Slack, no database), so the reports, /ourpulse blockers, the weekly summary and Home all agree

// Answers that mean "nothing is blocking me". Compared after trimming, lowercasing and dropping end punctuation
const NOTHING = new Set([
  "no", "nope", "none", "nothing", "n/a", "na", "-", "--", "—", "no blockers", "no blocker", "nothing blocking",
  "all good", "not really", "لا", "لأ", "لاء", "مفيش", "مافيش", "ولا حاجة", "لا يوجد", "لايوجد",
]);

/** Does this answer say "nothing"? An empty answer does too */
export function isNothing(text = "") {
  const clean = text.trim().toLowerCase().replace(/[\s.!،,👍🙂😊✅]+$/u, "");
  return clean === "" || NOTHING.has(clean);
}

/** The highlight questions' keys of a team, as a Set */
export const highlightKeysOf = (team) => new Set(team.questions.filter((q) => q.highlight).map((q) => q.key));

/** The real blockers in one standup: answers to highlight questions that don't say "nothing" */
export function blockersOf(standup, highlightKeys) {
  return standup.answers.filter((answer) => highlightKeys.has(answer.questionKey) && !isNothing(answer.text));
}

/** Open blockers: for each person, their latest standup still reports a blocker. A standup that says "nothing" closes it.
 * standups = the team's standups in the window (any order). since = the first day of that unbroken run of blocked standups */
export function openBlockers(team, standups) {
  const highlightKeys = highlightKeysOf(team);
  const byUser = new Map();
  for (const standup of [...standups].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!byUser.has(standup.userId)) byUser.set(standup.userId, []);
    byUser.get(standup.userId).push(standup);
  }

  const open = [];
  for (const [userId, list] of byUser) {
    const latest = list.at(-1);
    const answers = blockersOf(latest, highlightKeys);
    if (answers.length === 0) continue;

    let since = latest.day;
    let count = 0;
    for (let i = list.length - 1; i >= 0 && blockersOf(list[i], highlightKeys).length > 0; i--) {
      since = list[i].day;
      count++;
    }
    open.push({ userId, text: answers.map((a) => a.text).join(" · "), since, latestDay: latest.day, standups: count });
  }
  // The oldest blockers first: they need help the most
  return open.sort((a, b) => a.since.localeCompare(b.since));
}
