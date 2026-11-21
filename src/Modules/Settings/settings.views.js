// The bot's page (Home tab) and the settings forms (Block Kit), and reading what was entered in them.
// Plain functions: data in → object out, no Slack, no database
import { plain, mrkdwn, cmd, escapeMrkdwn } from "../../Utils/slackText.js";
import { WEEKDAY_NAMES } from "../../Utils/day.js";
import { scheduleOf, describeSchedule } from "../Reminders/reminder.schedule.js";
import { reportOf, describeReport } from "../Reports/report.schedule.js";
import { weeklyOf, describeWeekly } from "../Weekly/weekly.schedule.js";
import { OPEN_STANDUP_ACTION, OFF_TODAY_ACTION, NOT_OFF_ACTION } from "../Reminders/reminder.views.js";

// The action_id of each button on the Home tab
export const ACTIONS = Object.freeze({
  join: "ourpulse_home_join",
  create: "ourpulse_team_create",
  settings: "ourpulse_team_settings",
  questions: "ourpulse_team_questions",
  members: "ourpulse_team_members",
  remove: "ourpulse_team_delete",
});

// The callback_id of each form
export const VIEWS = Object.freeze({
  settings: "ourpulse_settings_submit",
  questions: "ourpulse_questions_submit",
  members: "ourpulse_members_submit",
  create: "ourpulse_create_submit",
});

export const MAX_QUESTIONS = 10; // same limit as in team.model.js
const FOLLOW_UP_CHOICES = [0, 15, 30, 60, 90, 120];
const MODE_LABELS = {
  summary: "Collect them, then post everything at report time",
  async: "Post each standup as soon as it's written",
};
const STYLE_LABELS = {
  thread: "Standups in a thread under the report",
  byPerson: "Grouped by person",
  byQuestion: "Grouped by question",
};

const option = (text, value) => ({ text: plain(text), value: String(value) });
const button = (actionId, text, extra = {}) => ({ type: "button", action_id: actionId, text: plain(text), ...extra });

// Every field in the forms has the same action_id ("value") and its own block_id
const input = (blockId, label, element, extra = {}) => ({
  type: "input",
  block_id: blockId,
  label: plain(label),
  element: { action_id: "value", ...element },
  ...extra,
});

/** The value typed or picked in a field (or {} if the field isn't in the form) */
const valueOf = (view, blockId) => view.state.values[blockId]?.value ?? {};

// A time = two fields: the hour (12 AM to 11 PM) and the minutes (00 to 59), so any minute is there to pick.
// (Slack's own time field, the timepicker, lists whole hours only: 1:00 PM, 2:00 PM...)
const twoDigits = (n) => String(n).padStart(2, "0"); // 5 → "05"
const hourLabel = (hour) => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`; // 0 → "12 AM", 13 → "1 PM"
// The value is "00" to "23" (as we save it), and the label is in 12-hour format (like Slack)
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => option(hourLabel(hour), twoDigits(hour)));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, minute) => option(twoDigits(minute), twoDigits(minute)));

/** Two time fields, "<name>_hour" and "<name>_minute", with the current time selected ("14:30" → 2 PM and 30) */
function timeInputs(name, label, time) {
  const [hour, minute] = time.split(":");
  return [
    input(`${name}_hour`, label, {
      type: "static_select",
      options: HOUR_OPTIONS,
      initial_option: HOUR_OPTIONS.find((o) => o.value === hour),
    }),
    input(`${name}_minute`, "Minutes", {
      type: "static_select",
      options: MINUTE_OPTIONS,
      initial_option: MINUTE_OPTIONS.find((o) => o.value === minute),
    }),
  ];
}

/** Reads both fields and returns "HH:mm". A form opened before a bot update: the old "<name>_time" field,
 * or undefined if neither is there (the time stays as it is) */
function readTime(view, name) {
  const hour = valueOf(view, `${name}_hour`).selected_option?.value;
  const minute = valueOf(view, `${name}_minute`).selected_option?.value;
  if (hour && minute) return `${hour}:${minute}`;
  return valueOf(view, `${name}_time`).selected_time;
}

// --- 1) The Home tab ---

/** "🔥 5-day streak · last 7 days: 4 of 5" (step 6), or "" when there's nothing to show yet */
function statsLine(stats) {
  if (!stats) return "";
  const parts = [];
  if (stats.streak > 0) parts.push(`🔥 ${stats.streak}-day streak`);
  if (stats.last7.expected > 0) parts.push(`last 7 days: ${stats.last7.wrote} of ${stats.last7.expected}`);
  return parts.length > 0 ? `\n${parts.join(" · ")}` : "";
}

/** myTeams = their teams, wroteTeamIds = Set of teams they posted for today, manageable = teams they can edit,
 * isAdmin = workspace admin, canJoin = there are teams they're not in.
 * Step 6: myStats = Map teamId → personStats, teamWeeks = Map teamId → { rate, open }, offToday, canTakeOff */
export function buildHome({
  myTeams,
  wroteTeamIds,
  manageable,
  isAdmin,
  canJoin,
  myStats = new Map(),
  teamWeeks = new Map(),
  offToday = false,
  canTakeOff = false,
}) {
  const blocks = [
    { type: "header", text: plain("👋 Welcome to OurPulse") },
    { type: "section", text: mrkdwn(`Your daily standup, right inside Slack. Type ${cmd("/ourpulse")} anywhere, or use the buttons below.`) },
    { type: "divider" },
    { type: "header", text: plain("Your teams") },
  ];

  if (myTeams.length === 0) {
    blocks.push({ type: "section", text: mrkdwn("You're not in a team yet.") });
  }
  for (const team of myTeams) {
    const id = String(team._id);
    const posted = wroteTeamIds.has(id);
    const status = posted ? "✅ Posted today" : offToday ? "🏖️ Off today" : "⏳ Not posted yet today";
    blocks.push({
      type: "section",
      text: mrkdwn(`*${escapeMrkdwn(team.name)}* · ${status}${statsLine(myStats.get(id))}`),
      // The same button as in the reminder message (step 3): opens the standup form for this team
      accessory: button(OPEN_STANDUP_ACTION, posted ? "✏️ Edit standup" : "✍️ Write standup", {
        value: id,
        ...(!posted && !offToday && { style: "primary" }),
      }),
    });
  }

  // One block for the buttons that aren't about a single team (off is about the person: every team at once)
  const shared = [];
  if (canJoin) shared.push(button(ACTIONS.join, "➕ Join a team"));
  if (offToday) shared.push(button(NOT_OFF_ACTION, "↩️ Not off after all"));
  else if (canTakeOff) shared.push(button(OFF_TODAY_ACTION, "🏖️ I'm off today"));
  if (shared.length > 0) blocks.push({ type: "actions", elements: shared });

  if (isAdmin || manageable.length > 0) {
    blocks.push(
      { type: "divider" },
      { type: "header", text: plain("Manage teams") },
      {
        type: "context",
        elements: [mrkdwn(isAdmin ? "You're a workspace admin, so you can manage every team." : "You're a lead of these teams.")],
      },
    );
    for (const team of manageable) blocks.push(...teamCard(team, { isAdmin, week: teamWeeks.get(String(team._id)) }));
    if (isAdmin) {
      blocks.push({ type: "actions", elements: [button(ACTIONS.create, "➕ New team", { style: "primary" })] });
    }
  }

  return { type: "home", blocks };
}

/** "📈 Last 7 days: 88% posted · 🚧 1 open blocker" (step 6) */
function weekLine(week) {
  if (!week) return [];
  const rate = week.rate === null ? "no workdays yet" : `${week.rate}% posted`;
  const open = week.open.length;
  const blockers = open > 0 ? `🚧 ${open} open blocker${open === 1 ? "" : "s"}` : "✅ no open blockers";
  return [`📈 Last 7 days: ${rate} · ${blockers}`];
}

/** A team card in "Manage teams": a settings summary + buttons. week = this team's last 7 days (step 6) */
function teamCard(team, { isAdmin, week }) {
  const id = String(team._id);
  const channel = team.channelId ? `<#${team.channelId}>` : "_no channel_";
  const leads = (team.leads ?? []).length > 0 ? team.leads.map((userId) => `<@${userId}>`).join(" ") : "_none_";
  const summary = [
    `*${escapeMrkdwn(team.name)}* (${cmd(team.key)}) · ${channel}`,
    ...weekLine(week),
    `⏰ ${describeSchedule(scheduleOf(team))}`,
    `📋 ${describeReport(reportOf(team))}`,
    `📊 ${describeWeekly(weeklyOf(team))}`,
    `👥 ${team.members.length} member(s) · 👑 Leads: ${leads}`,
    `❓ ${team.questions.length} question(s)`,
  ].join("\n");

  const elements = [
    button(ACTIONS.settings, "⚙️ Settings", { value: id }),
    button(ACTIONS.questions, "❓ Questions", { value: id }),
    button(ACTIONS.members, "👥 Members", { value: id }),
  ];
  if (isAdmin) {
    elements.push(
      button(ACTIONS.remove, "🗑️ Delete", {
        value: id,
        style: "danger",
        // confirm = Slack itself asks "are you sure?" before sending us the click
        confirm: {
          title: plain(`Delete ${team.name}?`),
          text: mrkdwn(`This deletes the *${escapeMrkdwn(team.name)}* team with all its standups, reminders and reports. It can't be undone.`),
          confirm: plain("Delete"),
          deny: plain("Cancel"),
          style: "danger",
        },
      }),
    );
  }

  // Only 2 blocks per team (no divider): the Home tab is limited to 100 blocks, so this fits about 30 teams
  return [{ type: "section", text: mrkdwn(summary) }, { type: "actions", elements }];
}

/** A small form with just a message (e.g. "you're not allowed") */
export function buildNoticeModal(text) {
  return {
    type: "modal",
    title: plain("OurPulse"),
    close: plain("OK"),
    blocks: [{ type: "section", text: mrkdwn(text) }],
  };
}

// --- 2) Team settings: the name, channel, workdays, reminders and report ---

export function buildTeamSettingsModal(team) {
  const schedule = scheduleOf(team);
  const report = reportOf(team);
  const weekly = weeklyOf(team);
  const weeklyOn = option("Post a weekly summary", "on");

  const dayOptions = WEEKDAY_NAMES.map((name, day) => option(name, day));
  const selectedDays = dayOptions.filter((o) => schedule.days.includes(Number(o.value)));

  const followUpChoices = FOLLOW_UP_CHOICES.includes(schedule.followUpAfterMinutes)
    ? FOLLOW_UP_CHOICES
    : [...FOLLOW_UP_CHOICES, schedule.followUpAfterMinutes].sort((a, b) => a - b);
  const followUpOptions = followUpChoices.map((m) => option(m === 0 ? "No follow-up" : `${m} minutes later`, m));

  const remindersOn = option("Send reminders", "on");
  const reportOn = option("Post a daily report", "on");
  const modeOptions = Object.entries(MODE_LABELS).map(([value, text]) => option(text, value));
  const styleOptions = Object.entries(STYLE_LABELS).map(([value, text]) => option(text, value));

  return {
    type: "modal",
    callback_id: VIEWS.settings,
    private_metadata: JSON.stringify({ teamId: String(team._id) }),
    title: plain("Team settings"),
    submit: plain("Save"),
    close: plain("Cancel"),
    blocks: [
      { type: "context", elements: [mrkdwn(`${cmd(team.key)} · times are in ${team.timezone}`)] },
      input("name", "Team name", { type: "plain_text_input", initial_value: team.name, max_length: 50 }),
      input(
        "channel",
        "Standup channel",
        {
          type: "conversations_select",
          filter: { include: ["public", "private"], exclude_bot_users: true },
          ...(team.channelId && { initial_conversation: team.channelId }),
        },
        { optional: true, hint: plain("Add @OurPulse to the channel first (/invite @OurPulse)") },
      ),
      input(
        "days",
        "Work days",
        { type: "checkboxes", options: dayOptions, ...(selectedDays.length > 0 && { initial_options: selectedDays }) },
        { optional: true, hint: plain("Reminders and the daily report only happen on these days") },
      ),

      { type: "header", text: plain("⏰ Reminders") },
      input(
        "reminders_on",
        "Reminders",
        { type: "checkboxes", options: [remindersOn], ...(schedule.enabled && { initial_options: [remindersOn] }) },
        { optional: true },
      ),
      ...timeInputs("reminder", "First reminder at", schedule.time),
      input("follow_up", "Second reminder", {
        type: "static_select",
        options: followUpOptions,
        initial_option: followUpOptions.find((o) => Number(o.value) === schedule.followUpAfterMinutes),
      }),

      { type: "header", text: plain("📋 Daily report") },
      input(
        "report_on",
        "Report",
        { type: "checkboxes", options: [reportOn], ...(report.enabled && { initial_options: [reportOn] }) },
        { optional: true },
      ),
      input("report_mode", "When are standups posted?", {
        type: "radio_buttons",
        options: modeOptions,
        initial_option: modeOptions.find((o) => o.value === report.mode),
      }),
      ...timeInputs("report", "Report at", report.time),
      input("report_style", "Report style", {
        type: "radio_buttons",
        options: styleOptions,
        initial_option: styleOptions.find((o) => o.value === report.style),
      }),

      { type: "header", text: plain("📊 Weekly summary") },
      input(
        "weekly_on",
        "Weekly summary",
        { type: "checkboxes", options: [weeklyOn], ...(weekly.enabled && { initial_options: [weeklyOn] }) },
        { optional: true, hint: plain("The last 7 days in the team channel: who posted, and the blockers") },
      ),
      input("weekly_day", "Post it on", {
        type: "static_select",
        options: dayOptions,
        initial_option: dayOptions.find((o) => Number(o.value) === weekly.day),
      }),
      ...timeInputs("weekly", "At", weekly.time),
    ],
  };
}

/** Reads the settings form → { fields (dotted names for $set, like "schedule.time"), channelId (or null), errors } */
export function readTeamSettings(view) {
  const name = (valueOf(view, "name").value ?? "").trim();
  const days = (valueOf(view, "days").selected_options ?? []).map((o) => Number(o.value)).sort((a, b) => a - b);
  const remindersEnabled = (valueOf(view, "reminders_on").selected_options ?? []).length > 0;
  const reportEnabled = (valueOf(view, "report_on").selected_options ?? []).length > 0;
  // The time fields are required, so Slack won't send the form without them. If they're missing entirely (an old form),
  // readTime returns undefined, and we leave the time as it is instead of saving undefined
  const reminderTime = readTime(view, "reminder");
  const reportTime = readTime(view, "report");
  // A form opened before step 6 has no weekly fields: then the weekly settings stay as they are (not switched off)
  const weeklyDay = valueOf(view, "weekly_day").selected_option?.value;
  const weeklyTime = readTime(view, "weekly");
  const weekly = weeklyDay === undefined
    ? {}
    : {
        "weekly.enabled": (valueOf(view, "weekly_on").selected_options ?? []).length > 0,
        "weekly.day": Number(weeklyDay),
        ...(weeklyTime && { "weekly.time": weeklyTime }),
      };

  const errors = {};
  if (!name) errors.name = "The team needs a name";
  if ((remindersEnabled || reportEnabled) && days.length === 0) {
    errors.days = "Pick at least one work day, or turn reminders and the report off";
  }

  return {
    errors,
    channelId: valueOf(view, "channel").selected_conversation ?? null,
    fields: {
      name,
      "schedule.enabled": remindersEnabled,
      "schedule.days": days,
      ...(reminderTime && { "schedule.time": reminderTime }),
      "schedule.followUpAfterMinutes": Number(valueOf(view, "follow_up").selected_option?.value ?? 0),
      "report.enabled": reportEnabled,
      "report.mode": valueOf(view, "report_mode").selected_option?.value,
      ...(reportTime && { "report.time": reportTime }),
      "report.style": valueOf(view, "report_style").selected_option?.value,
      ...weekly,
    },
  };
}

// --- 3) Questions ---

const QUESTION_FLAGS = [
  option("Optional ", "optional"),
  option("Required ", "highlight"),
];

/** A row per question (text + optional/highlight checkboxes), plus two empty rows for new ones (up to 10) */
export function buildQuestionsModal(team) {
  const slots = [...team.questions];
  const total = Math.min(MAX_QUESTIONS, team.questions.length + 2);
  while (slots.length < total) slots.push(null);

  const blocks = [
    {
      type: "context",
      elements: [mrkdwn(`*${escapeMrkdwn(team.name)}* · Empty a question to remove it. Standups already written keep their old wording.`)],
    },
  ];
  slots.forEach((question, i) => {
    const flags = QUESTION_FLAGS.filter((flag) => question?.[flag.value]);
    blocks.push(
      input(
        `q${i}`,
        `Question ${i + 1}`,
        {
          type: "plain_text_input",
          max_length: 150,
          placeholder: plain(question ? "Leave empty to remove this question" : "e.g. What did you test yesterday?"),
          ...(question && { initial_value: question.label }),
        },
        { optional: true },
      ),
      input(
        `q${i}_flags`,
        `Question ${i + 1} options`,
        { type: "checkboxes", options: QUESTION_FLAGS, ...(flags.length > 0 && { initial_options: flags }) },
        { optional: true },
      ),
    );
  });

  return {
    type: "modal",
    callback_id: VIEWS.questions,
    // The keys of the existing questions, in order: so we know which field was which question (null = a new field)
    private_metadata: JSON.stringify({ teamId: String(team._id), keys: slots.map((q) => q?.key ?? null) }),
    title: plain("Questions"),
    submit: plain("Save"),
    close: plain("Cancel"),
    blocks,
  };
}

/** Reads the questions form: an empty field = deleted. Existing questions keep their key (and placeholder); new ones get
 * a never-used key, so old answers never attach to a new question */
export function readQuestions(view, team) {
  const { keys } = JSON.parse(view.private_metadata);
  const existing = new Map(team.questions.map((q) => [q.key, q]));
  const stamp = Date.now().toString(36);

  const questions = [];
  keys.forEach((key, i) => {
    const label = (valueOf(view, `q${i}`).value ?? "").trim();
    if (!label) return;
    const flags = new Set((valueOf(view, `q${i}_flags`).selected_options ?? []).map((o) => o.value));
    const old = key ? existing.get(key) : null;
    questions.push({
      key: old ? key : `q_${stamp}_${i}`,
      label,
      ...(old?.placeholder && { placeholder: old.placeholder }),
      optional: flags.has("optional"),
      highlight: flags.has("highlight"),
    });
  });

  const errors = questions.length === 0 ? { q0: "Keep at least one question" } : {};
  return { questions, errors };
}

// --- 4) Members and leads ---

/** canEditLeads = only a workspace admin can pick the leads */
export function buildMembersModal(team, { canEditLeads }) {
  const leads = team.leads ?? [];
  return {
    type: "modal",
    callback_id: VIEWS.members,
    private_metadata: JSON.stringify({ teamId: String(team._id) }),
    title: plain("Members"),
    submit: plain("Save"),
    close: plain("Cancel"),
    blocks: [
      { type: "context", elements: [mrkdwn(`*${escapeMrkdwn(team.name)}* · Members get reminders and write this team's standup.`)] },
      input(
        "members",
        "Members",
        {
          type: "multi_users_select",
          placeholder: plain("Add people"),
          ...(team.members.length > 0 && { initial_users: team.members }),
        },
        { optional: true },
      ),
      ...(canEditLeads
        ? [
            input(
              "leads",
              "Leads",
              {
                type: "multi_users_select",
                placeholder: plain("Choose team leads"),
                ...(leads.length > 0 && { initial_users: leads }),
              },
              { optional: true, hint: plain("Leads can change this team's settings, questions and members") },
            ),
          ]
        : []),
    ],
  };
}

/** leads = undefined if the field isn't in the form (meaning a lead opened it, not an admin) */
export function readMembers(view) {
  const leadsBlock = view.state.values.leads;
  return {
    members: valueOf(view, "members").selected_users ?? [],
    leads: leadsBlock ? (leadsBlock.value?.selected_users ?? []) : undefined,
  };
}

// --- 5) New team ---

export function buildCreateTeamModal() {
  return {
    type: "modal",
    callback_id: VIEWS.create,
    title: plain("New team"),
    submit: plain("Create"),
    close: plain("Cancel"),
    blocks: [
      input("name", "Team name", { type: "plain_text_input", max_length: 50, placeholder: plain("e.g. Mobile") }),
      input(
        "key",
        "Short name for commands",
        { type: "plain_text_input", max_length: 30, placeholder: plain("e.g. mobile") },
        { optional: true, hint: plain("Used in commands like /ourpulse remind mobile. English letters, numbers and - only. Leave empty to make it from the name.") },
      ),
      input(
        "channel",
        "Standup channel",
        { type: "conversations_select", filter: { include: ["public", "private"], exclude_bot_users: true } },
        { optional: true, hint: plain("Add @OurPulse to the channel first (/invite @OurPulse)") },
      ),
      { type: "context", elements: [mrkdwn("The team starts with the default questions and times. You can change them after.")] },
    ],
  };
}

/** "Mobile App" → "mobile-app" (anything that isn't an English letter or a digit becomes -) */
export function teamKeyFrom(text) {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function readCreateTeam(view) {
  const name = (valueOf(view, "name").value ?? "").trim();
  const typedKey = (valueOf(view, "key").value ?? "").trim();
  const key = teamKeyFrom(typedKey || name);

  const errors = {};
  if (!name) errors.name = "The team needs a name";
  else if (!key) errors.key = "Write a short English name: letters, numbers and - only";

  return { name, key, channelId: valueOf(view, "channel").selected_conversation ?? null, errors };
}
