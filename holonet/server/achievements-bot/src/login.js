/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// One-off: logs the bot account in and prints an access token for .env. Run once; reuse the token
// so the bot keeps the same device (and its encryption keys).

import { createInterface } from "node:readline/promises";
import { MatrixAuth } from "@vector-im/matrix-bot-sdk";

const homeserverUrl = process.env.HOMESERVER_URL;
if (!homeserverUrl) throw new Error("Set HOMESERVER_URL first.");

const rl = createInterface({ input: process.stdin, output: process.stdout });
const username = await rl.question("Bot username (e.g. achievements): ");
const password = await rl.question("Bot password: ");
rl.close();

const client = await new MatrixAuth(homeserverUrl).passwordLogin(username, password, "Holonet achievements bot");
console.log(`\nACCESS_TOKEN=${client.accessToken}\n\nPut this in .env. Keep it secret.`);
