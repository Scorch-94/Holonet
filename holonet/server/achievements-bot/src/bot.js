/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// Holonet achievements bot: joins rooms it is invited to, counts GIFs people send and minutes they
// spend in calls, and publishes everyone's progress in the achievements room for the Holonet app to show.

import path from "node:path";
import {
    AutojoinRoomsMixin,
    LogLevel,
    LogService,
    MatrixClient,
    RustSdkCryptoStorageProvider,
    SimpleFsStorageProvider,
} from "@vector-im/matrix-bot-sdk";
import { StoreType } from "@matrix-org/matrix-sdk-crypto-nodejs";

import { AchievementTracker } from "./tracker.js";
import { CALL_MEMBER_EVENT_TYPE, CallTimeTracker } from "./calls.js";
import { ensureAchievementsRoom } from "./room.js";

function required(name) {
    const value = process.env[name];
    if (!value) throw new Error(`Missing ${name}. See README.md.`);
    return value;
}

const homeserverUrl = required("HOMESERVER_URL");
const accessToken = required("ACCESS_TOKEN");
const roomAlias = required("ACHIEVEMENTS_ROOM_ALIAS");
const admins = (process.env.ROOM_ADMINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
const dataDir = process.env.DATA_DIR ?? "./data";

LogService.setLevel(LogLevel.INFO);
const log = (msg) => LogService.info("achievements", msg);

const storage = new SimpleFsStorageProvider(path.join(dataDir, "bot.json"));
const crypto = new RustSdkCryptoStorageProvider(path.join(dataDir, "crypto"), StoreType.Sqlite);
const client = new MatrixClient(homeserverUrl, accessToken, storage, crypto);
AutojoinRoomsMixin.setupOnClient(client);

// Everyone starts at 0: only events sent after the bot first ran are counted.
let countFrom = Number(storage.readValue("count_from"));
if (!Number.isFinite(countFrom) || countFrom <= 0) {
    countFrom = Date.now();
    storage.storeValue("count_from", String(countFrom));
}

const botUserId = await client.getUserId();
const roomId = await ensureAchievementsRoom(client, roomAlias, admins);
log(`Achievements room is ${roomId}; counting events since ${new Date(countFrom).toISOString()}`);

const tracker = new AchievementTracker({ client, roomId, botUserId, countFrom, log });
await tracker.load();

client.on("room.message", (room, event) => {
    tracker.onMessage(room, event).catch((e) => LogService.warn("achievements", e));
});
client.on("room.failed_decryption", (room, event, error) => {
    LogService.warn("achievements", `Could not decrypt ${event?.event_id} in ${room}: ${error?.message ?? error}`);
});

const calls = new CallTimeTracker({
    record: (userId, stat, amount) => tracker.record(userId, stat, amount),
    getMembership: async (room, stateKey) =>
        (await client.getRoomState(room)).find((e) => e.type === CALL_MEMBER_EVENT_TYPE && e.state_key === stateKey) ??
        null,
    store: {
        load: () => JSON.parse(storage.readValue("call_sessions") ?? "null"),
        save: (data) => storage.storeValue("call_sessions", JSON.stringify(data)),
    },
    countFrom,
    log,
});

client.on("room.event", (room, event) => {
    if (room === roomId || event?.type !== CALL_MEMBER_EVENT_TYPE) return;
    calls.onMembershipEvent(room, event).catch((e) => LogService.warn("achievements", e));
});

await client.start();

// Pick up calls that were already going, or that ended while the bot was offline.
for (const room of await client.getJoinedRooms()) {
    if (room === roomId) continue;
    try {
        await calls.addRoomState(room, await client.getRoomState(room));
    } catch (e) {
        LogService.warn("achievements", `Could not read calls in ${room}: ${e?.message ?? e}`);
    }
}
await calls.tick();
// Save call minutes every 5 minutes, so long calls unlock achievements while they're still going.
setInterval(() => calls.tick().catch((e) => LogService.warn("achievements", e)), 5 * 60 * 1000);

log("Achievements bot started");
