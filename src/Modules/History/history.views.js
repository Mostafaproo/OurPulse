// /ourpulse history (step 6): a modal with the filters on top and the standups under them. It has no submit button:
// every filter change (or Newer/Older) sends an action, and the controller redraws the same modal with views.update
import { plain, mrkdwn, escapeMrkdwn, limitText } from "../../Utils/slackText.js";
import { dayLabel, shortDayLabel } from "../../Utils/day.js";
import { highlightKeysOf, isNothing } from "../../Utils/blockers.js";

export const HISTORY_VIEW = "ourpulse_history";
export const HISTORY_ACTIONS = Object.freeze({
  team: "ourpulse_history_team",
  person: "ourpulse_history_person",
  from: "ourpulse_history_from",
  to: "ourpulse_history_to",
  newer: "ourpulse_history_newer",
  older: "ourpulse_history_older",
});

export const PAGE_SIZE = 10; // 3 blocks each: a page stays far below a modal's 100 blocks
export const EVERYONE = "all";
const SECTION_TEXT_MAX = 3000;

const option = (text, value) => ({ text: plain(limitText(text, 75)), value: String(value) }); // option text: 75 at most

/** Shown at once (trigger_id only lasts 3 seconds), then replaced by the real modal */
export function buildLoadingModal() {
  return {
    type: "modal",
    callback_id: HISTORY_VIEW,
    title: plain("Standup history"),
    close: plain("Close"),
    blocks: [{ type: "section", text: mrkdwn("⏳ Loading…") }],
  };
}

/** One standup's answers in one section: ⚠️ on a real blocker, empty answers left out */
function answersText(team, standup) {
  const highlightKeys = highlightKeysOf(team);
  const parts = standup.answers
    .filter((answer) => answer.text)
    .map((answer) => {
      const icon = highlightKeys.has(answer.questionKey) && !isNothing(answer.text) ? "⚠️ " : "";
      return `*${icon}${escapeMrkdwn(answer.question)}*\n${escapeMrkdwn(answer.text)}`;
    });
  return limitText(parts.join("\n\n") || "_No answers_", SECTION_TEXT_MAX);
}

/** teams = the teams they can see, people = [{ id, name }] of the team's members,
 * filters = { teamId, userId, from, to, page }, profiles = Map: userId → { name, avatarUrl } */
export function buildHistoryModal({ teams, team, people, filters, standups, total, hasMore, profiles }) {
  const teamOptions = teams.map((t) => option(t.name, t._id));
  const personOptions = [option("Everyone", EVERYONE), ...people.map((p) => option(p.name, p.id))];

  const blocks = [
    {
      type: "actions",
      block_id: "filters",
      elements: [
        {
          type: "static_select",
          action_id: HISTORY_ACTIONS.team,
          options: teamOptions,
          initial_option: teamOptions.find((o) => o.value === filters.teamId),
        },
        {
          type: "static_select",
          action_id: HISTORY_ACTIONS.person,
          options: personOptions,
          initial_option: personOptions.find((o) => o.value === (filters.userId ?? EVERYONE)),
        },
        { type: "datepicker", action_id: HISTORY_ACTIONS.from, initial_date: filters.from, placeholder: plain("From") },
        { type: "datepicker", action_id: HISTORY_ACTIONS.to, initial_date: filters.to, placeholder: plain("To") },
      ],
    },
  ];

  const range = `${shortDayLabel(filters.from)} – ${shortDayLabel(filters.to)}`;
  if (total === 0) {
    blocks.push({ type: "section", text: mrkdwn(`No standups between *${range}* 🤷 Try other dates or another person.`) });
  } else {
    const first = filters.page * PAGE_SIZE + 1;
    const last = first + standups.length - 1;
    blocks.push({ type: "context", elements: [mrkdwn(`${range} · showing *${first}–${last}* of *${total}* · newest first`)] });
  }

  for (const standup of standups) {
    const author = profiles.get(standup.userId) ?? { name: standup.userId };
    blocks.push(
      { type: "divider" },
      {
        type: "context",
        elements: [
          ...(author.avatarUrl ? [{ type: "image", image_url: author.avatarUrl, alt_text: author.name }] : []),
          mrkdwn(`*${escapeMrkdwn(author.name)}* · ${dayLabel(standup.day)}`),
        ],
      },
      { type: "section", text: mrkdwn(answersText(team, standup)) },
    );
  }

  const pages = [];
  if (filters.page > 0) {
    pages.push({ type: "button", action_id: HISTORY_ACTIONS.newer, value: String(filters.page - 1), text: plain("← Newer") });
  }
  if (hasMore) {
    pages.push({ type: "button", action_id: HISTORY_ACTIONS.older, value: String(filters.page + 1), text: plain("Older →") });
  }
  if (pages.length > 0) blocks.push({ type: "divider" }, { type: "actions", block_id: "pages", elements: pages });

  return {
    type: "modal",
    callback_id: HISTORY_VIEW,
    // The filters live here between clicks (the user doesn't see it)
    private_metadata: JSON.stringify(filters),
    title: plain("Standup history"),
    close: plain("Close"),
    blocks,
  };
}
