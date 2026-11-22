// The picture on top of the Home tab (HOME_BANNER_URL): the block itself, and what happens if Slack rejects it.
// Needs MongoDB running on 127.0.0.1:27017
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TeamModel from "../src/Database/Models/team.model.js";
import { DEFAULT_TEAMS } from "../src/config/defaults.js";
import { seedTeams } from "../src/Modules/Teams/team.service.js";
import { publishHome, setHomeBanner } from "../src/Modules/Settings/settings.controller.js";
import { withBanner } from "../src/Modules/Settings/settings.views.js";

const TEST_DB = "mongodb://127.0.0.1:27017/ourpulse_test_banner";
const USER = "U0MEMBER";
const PERMALINK = "https://livecode.slack.com/files/U02ABC/F0BANNER/banner.png";
const PUBLIC_URL = "https://example.com/ourpulse/banner.png";

before(async () => {
  await mongoose.connect(TEST_DB, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await TeamModel.init();
  await seedTeams(DEFAULT_TEAMS);
  await TeamModel.updateOne({ key: "frontend" }, { $set: { members: [USER] } });
});

after(async () => {
  setHomeBanner([]);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(() => setHomeBanner([]));

const slackError = (error, message) =>
  Object.assign(new Error(`An API error occurred: ${error}`), {
    data: { ok: false, error, response_metadata: { messages: [message] } },
  });

/** A fake Slack. rejectImage = views.publish fails when the page has pictures, with that Slack error */
function fakeClient({ rejectImage = null } = {}) {
  const published = [];
  return {
    published,
    views: {
      publish: async ({ view }) => {
        if (rejectImage && view.blocks.some((b) => ["image", "carousel"].includes(b.type))) throw rejectImage();
        published.push(view);
        return { ok: true };
      },
    },
    users: { info: async ({ user }) => ({ ok: true, user: { id: user, real_name: user, is_admin: false } }) },
  };
}

// --- The block ---

test("withBanner: a Slack file link becomes slack_file, any other link becomes image_url", () => {
  const view = { type: "home", blocks: [{ type: "divider" }] };

  const fromSlack = withBanner(view, [PERMALINK]);
  assert.equal(fromSlack.blocks.length, 2);
  assert.equal(fromSlack.blocks[0].type, "image");
  assert.deepEqual(fromSlack.blocks[0].slack_file, { url: PERMALINK });
  assert.equal(fromSlack.blocks[0].image_url, undefined);
  assert.ok(fromSlack.blocks[0].alt_text);

  const privateUrl = "https://files.slack.com/files-pri/T0123-F0BANNER/banner.png";
  assert.deepEqual(withBanner(view, [privateUrl]).blocks[0].slack_file, { url: privateUrl });

  const fromWeb = withBanner(view, [PUBLIC_URL]);
  assert.equal(fromWeb.blocks[0].image_url, PUBLIC_URL);
  assert.equal(fromWeb.blocks[0].slack_file, undefined);

  // A page that only looks like Slack is not a Slack file
  assert.equal(withBanner(view, ["https://slack.com.example.org/files/banner.png"]).blocks[0].slack_file, undefined);
  assert.equal(view.blocks.length, 1, "the original view is not changed");
});

test("withBanner: 2 or more public links → one carousel block, one card per picture, in the same order", () => {
  const view = { type: "home", blocks: [{ type: "divider" }] };
  const links = ["https://example.com/card-1.png", "https://example.com/card-2.png", "https://example.com/card-3.png"];

  const { blocks } = withBanner(view, links);
  assert.equal(blocks.length, 2, "the carousel is one block");
  const [carousel] = blocks;
  assert.equal(carousel.type, "carousel");
  assert.equal(carousel.elements.length, 3);
  carousel.elements.forEach((card, i) => {
    assert.equal(card.type, "card");
    assert.equal(card.hero_image.type, "image");
    assert.equal(card.hero_image.image_url, links[i]);
    assert.equal(card.hero_image.slack_file, undefined);
    assert.ok(card.hero_image.alt_text);
  });
});

test("withBanner: links to files in Slack → one picture under another (a carousel card refuses Slack files)", () => {
  const view = { type: "home", blocks: [{ type: "divider" }] };
  const card3 = "https://livecode.slack.com/files/U02ABC/F0CARD3/card-3.png";

  const { blocks } = withBanner(view, [PERMALINK, PUBLIC_URL, card3]); // one Slack file is enough
  assert.deepEqual(blocks.map((b) => b.type), ["image", "image", "image", "divider"]);
  assert.deepEqual(blocks[0].slack_file, { url: PERMALINK });
  assert.equal(blocks[1].image_url, PUBLIC_URL);
  assert.deepEqual(blocks[2].slack_file, { url: card3 });
});

// --- The Home tab ---

test("home: no HOME_BANNER_URL → no picture", async () => {
  const client = fakeClient();
  await publishHome(client, USER);
  assert.equal(client.published[0].blocks[0].type, "header");
});

test("home: with HOME_BANNER_URL the picture is the first block", async () => {
  setHomeBanner([PERMALINK]);
  const client = fakeClient();
  await publishHome(client, USER);
  const [first, second] = client.published[0].blocks;
  assert.equal(first.type, "image");
  assert.equal(second.type, "header");
});

test("home: if Slack rejects the picture, the page goes out without it, and it isn't tried again", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  setHomeBanner([PERMALINK, PUBLIC_URL]);
  const client = fakeClient({ rejectImage: () => slackError("invalid_blocks", "[ERROR] invalid slack file") });

  await publishHome(client, USER);
  assert.equal(client.published.length, 1);
  assert.equal(client.published[0].blocks[0].type, "header");
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /HOME_BANNER_URL.*invalid slack file/);

  await publishHome(client, USER); // the next time: straight without the picture, no second warning
  assert.equal(client.published.length, 2);
  assert.equal(warn.mock.callCount(), 1);
});

test("home: a picture Slack can't download (invalid_arguments) also falls back to the page without it", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  setHomeBanner(["https://livecode.slack.com/archives/D02ABC/p1795346990686789"]);
  const client = fakeClient({
    rejectImage: () => slackError("invalid_arguments", "[ERROR] downloading image failed [json-pointer:view/blocks/0/image_url]"),
  });

  await publishHome(client, USER);
  assert.equal(client.published.length, 1);
  assert.equal(client.published[0].blocks[0].type, "header");
  assert.match(warn.mock.calls[0].arguments[0], /downloading image failed/);
});

test("home: other Slack errors are not hidden", async () => {
  setHomeBanner([PERMALINK]);
  const client = fakeClient();
  client.views.publish = async () => {
    throw Object.assign(new Error("ratelimited"), { data: { ok: false, error: "ratelimited" } });
  };
  await assert.rejects(publishHome(client, USER), /ratelimited/);
});
