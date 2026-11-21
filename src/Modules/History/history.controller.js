// /ourpulse history (step 6). Who can see which team is checked again on every click, not only when the modal opens
import { listTeams } from "../Teams/team.service.js";
import { findHistory } from "../Standup/standup.service.js";
import { buildNoticeModal } from "../Settings/settings.views.js";
import { HISTORY_ACTIONS, EVERYONE, PAGE_SIZE, buildHistoryModal, buildLoadingModal } from "./history.views.js";
import { viewableTeams } from "../../Utils/permissions.js";
import { getProfiles } from "../../Utils/slackUsers.js";
import { addDays, dayIn } from "../../Utils/day.js";
import { cmd } from "../../Utils/slackText.js";

/** /ourpulse history [team]: the last 7 days of your team (or the one you named), everyone, newest first */
export const openHistory = async ({ command, args, client, respond }) => {
  const userId = command.user_id;
  const teams = await viewableTeams(client, userId, await listTeams());
  if (teams.length === 0) return respond(`You're not in a team yet, so there's no history to show. Join one with ${cmd("/ourpulse join")}`);

  const named = args[0] ? teams.find((t) => t.key === args[0].toLowerCase()) : null;
  if (args[0] && !named) {
    return respond(`I can't show ${cmd(args[0])}: there's no such team, or you're not in it. Try: ${teams.map((t) => cmd(t.key)).join(", ")}`);
  }
  const team = named ?? teams.find((t) => t.members.includes(userId)) ?? teams[0];
  const today = dayIn(team.timezone);
  const filters = { teamId: String(team._id), userId: null, from: addDays(today, -6), to: today, page: 0 };

  // trigger_id lasts 3 seconds: open a "Loading…" modal right away, then fill it in when the data is ready
  const { view } = await client.views.open({ trigger_id: command.trigger_id, view: buildLoadingModal() });
  await client.views.update({ view_id: view.id, view: await renderHistory({ client, teams, team, filters }) });
};

/** What a click changes in the filters. A new team or person, or new dates, start again from the first page */
function changedFilters(action) {
  switch (action.action_id) {
    case HISTORY_ACTIONS.team:
      return { teamId: action.selected_option.value, userId: null, page: 0 };
    case HISTORY_ACTIONS.person:
      return { userId: action.selected_option.value === EVERYONE ? null : action.selected_option.value, page: 0 };
    case HISTORY_ACTIONS.from:
      return { from: action.selected_date, page: 0 };
    case HISTORY_ACTIONS.to:
      return { to: action.selected_date, page: 0 };
    default: // Newer / Older
      return { page: Math.max(0, Number(action.value) || 0) };
  }
}

/** Any click inside the history modal: change the filters, check access again, redraw the same modal */
export const onHistoryAction = async ({ ack, body, action, client }) => {
  await ack();
  const userId = body.user.id;
  const filters = { ...JSON.parse(body.view.private_metadata), ...changedFilters(action) };

  const teams = await viewableTeams(client, userId, await listTeams());
  const team = teams.find((t) => String(t._id) === filters.teamId);
  const view = team
    ? await renderHistory({ client, teams, team, filters })
    : buildNoticeModal("🔒 You can't see this team's history any more (it was deleted, or you left it)");
  await client.views.update({ view_id: body.view.id, view });
};

/** Loads the page and the names, then builds the modal */
async function renderHistory({ client, teams, team, filters }) {
  // From after To? Swap them instead of showing nothing. A person who left the team → back to everyone
  const [from, to] = filters.from <= filters.to ? [filters.from, filters.to] : [filters.to, filters.from];
  const clean = { ...filters, from, to, userId: team.members.includes(filters.userId) ? filters.userId : null };

  const { standups, total, hasMore } = await findHistory({ team, ...clean, pageSize: PAGE_SIZE });
  const profiles = await getProfiles(client, [...team.members, ...standups.map((s) => s.userId)]);
  const people = team.members
    .map((id) => ({ id, name: profiles.get(id)?.name ?? id }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return buildHistoryModal({ teams, team, people, filters: clean, standups, total, hasMore, profiles });
}
