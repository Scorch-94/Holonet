/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { ipcMain, type BrowserWindow, type IpcMainEvent } from "electron";

/** The IPC channel used in both directions. */
const CHANNEL = "holonetHotkeys";

/** The hotkeys there are. Nothing else can be watched, so the page can't use this to follow what's typed. */
const HOTKEY_IDS = ["pushToTalk", "mute", "deafen"] as const;
export type HotkeyId = (typeof HOTKEY_IDS)[number];

/** The keys of each hotkey, as Windows virtual key codes. All of a hotkey's keys have to be held. */
export type Hotkeys = Partial<Record<HotkeyId, number[]>>;

/** How often the hotkeys are checked. Short enough to not miss a tap or clip the first word. */
export const POLL_MS = 15;

/** Push-to-talk stays on this long after letting go, so the end of a word isn't cut off. */
export const RELEASE_DELAY_MS = 200;

/** Ctrl, Shift, Alt and one more key. */
const MAX_KEYS = 4;

/** After picking a hotkey, side buttons don't navigate for this long, which covers letting go of the one just picked. */
const RECORD_GRACE_MS = 1000;

/** Windows virtual key codes of the side mouse buttons, by the navigation command they normally trigger. */
const SIDE_BUTTONS: Record<string, number> = { "browser-backward": 0x05, "browser-forward": 0x06 };

/** Says whether a key or mouse button is held right now, whichever app is in front. */
export type IsKeyDown = (virtualKey: number) => boolean;

/**
 * Loads the Windows function that reads a key's state.
 *
 * Electron's own `globalShortcut` doesn't fit: it takes the key away from every other app, doesn't say when the key is
 * let go, and can't use mouse buttons. Asking Windows about just the chosen keys leaves them working in the game, and
 * unlike a keyboard hook it never sees anything else that's typed.
 * @returns the function, or null where it isn't available (not on Windows)
 */
export async function loadIsKeyDown(): Promise<IsKeyDown | null> {
    if (process.platform !== "win32") return null;
    try {
        const { default: koffi } = await import("koffi");
        const getAsyncKeyState = koffi.load("user32.dll").func("int16_t __stdcall GetAsyncKeyState(int vKey)");
        // The top bit says the key is down, which makes the signed result negative
        return (virtualKey) => getAsyncKeyState(virtualKey) < 0;
    } catch (e) {
        console.error("Holonet: system-wide hotkeys aren't available", e);
        return null;
    }
}

/**
 * Checks hotkeys sent by the page, dropping anything that isn't a known hotkey with valid keys.
 * @param value - what the page sent
 */
export function parseHotkeys(value: unknown): Hotkeys {
    const hotkeys: Hotkeys = {};
    if (typeof value !== "object" || value === null) return hotkeys;
    for (const id of HOTKEY_IDS) {
        const keys = (value as Record<string, unknown>)[id];
        if (!Array.isArray(keys) || keys.length === 0 || keys.length > MAX_KEYS) continue;
        if (keys.every((key) => Number.isInteger(key) && key > 0 && key < 0xff)) hotkeys[id] = keys;
    }
    return hotkeys;
}

/** Watches the chosen hotkeys, and only those, while there are any to watch. */
export class HotkeyWatcher {
    private hotkeys: Hotkeys = {};
    /** Hotkeys reported as pressed. */
    private readonly pressed = new Set<HotkeyId>();
    /** Hotkeys that were already held when watching started: they count once they've been let go. */
    private readonly waitingForRelease = new Set<HotkeyId>();
    private pollTimer: NodeJS.Timeout | undefined;
    private releaseTimer: NodeJS.Timeout | undefined;

    /**
     * @param isKeyDown - reads the state of a key
     * @param onChange - called when a hotkey is pressed or let go
     */
    public constructor(
        private readonly isKeyDown: IsKeyDown,
        private readonly onChange: (id: HotkeyId, down: boolean) => void,
    ) {}

    /** Replaces the watched hotkeys. An empty object stops watching. */
    public watch(hotkeys: Hotkeys): void {
        clearInterval(this.pollTimer);
        this.pollTimer = undefined;
        for (const id of this.pressed) this.release(id);

        this.hotkeys = hotkeys;
        this.waitingForRelease.clear();
        for (const id of this.ids) {
            if (this.isHeld(id)) this.waitingForRelease.add(id);
        }
        if (this.ids.length > 0) this.pollTimer = setInterval(this.poll, POLL_MS);
    }

    /** Whether any watched hotkey uses this key. */
    public uses(virtualKey: number): boolean {
        return this.ids.some((id) => this.hotkeys[id]!.includes(virtualKey));
    }

    private get ids(): HotkeyId[] {
        return HOTKEY_IDS.filter((id) => this.hotkeys[id]);
    }

    private isHeld(id: HotkeyId): boolean {
        return this.hotkeys[id]!.every(this.isKeyDown);
    }

    private readonly poll = (): void => {
        const held = this.ids.filter((id) => this.isHeld(id));
        for (const id of this.ids) {
            if (!held.includes(id)) {
                this.waitingForRelease.delete(id);
                if (this.pressed.has(id)) this.releaseSoon(id);
                continue;
            }
            if (this.waitingForRelease.has(id)) continue;
            if (this.pressed.has(id)) {
                // Push-to-talk pressed again before its release was reported
                if (id === "pushToTalk") this.cancelRelease();
                continue;
            }
            // With both M and Ctrl + M set, Ctrl + M only means the second one
            if (held.some((other) => this.isPartOf(id, other))) continue;
            this.pressed.add(id);
            this.onChange(id, true);
        }
    };

    private isPartOf(id: HotkeyId, other: HotkeyId): boolean {
        const keys = this.hotkeys[id]!;
        const otherKeys = this.hotkeys[other]!;
        return otherKeys.length > keys.length && keys.every((key) => otherKeys.includes(key));
    }

    private releaseSoon(id: HotkeyId): void {
        if (id !== "pushToTalk") {
            this.release(id);
        } else {
            // Timed here and not in the page, whose timers are slowed down while the window is hidden
            this.releaseTimer ??= setTimeout(() => this.release(id), RELEASE_DELAY_MS);
        }
    }

    private release(id: HotkeyId): void {
        if (id === "pushToTalk") this.cancelRelease();
        this.pressed.delete(id);
        this.onChange(id, false);
    }

    private cancelRelease(): void {
        clearTimeout(this.releaseTimer);
        this.releaseTimer = undefined;
    }
}

/**
 * Lets the page use hotkeys that work while another app, such as a game, is in front.
 *
 * The page sends `{ type: "status" }` to ask whether they're available, `{ type: "watch", hotkeys }` to choose what to
 * watch (it does so only during a call) and `{ type: "record", active }` while a new one is being picked. It gets `{ type: "status", available }` and `{ type: "key", id, down }` back.
 * @param window - the main window
 * @param loading - the function that reads keys, for tests
 */
export function setupHolonetHotkeys(window: BrowserWindow, loading: Promise<IsKeyDown | null> = loadIsKeyDown()): void {
    const webContents = window.webContents;
    const send = (message: Record<string, unknown>): void => {
        if (!webContents.isDestroyed()) webContents.send(CHANNEL, message);
    };
    const ready = loading.then(
        (isKeyDown) => isKeyDown && new HotkeyWatcher(isKeyDown, (id, down) => send({ type: "key", id, down })),
    );
    let watcher: HotkeyWatcher | null = null;
    void ready.then((loaded) => (watcher = loaded));
    let recording = false;
    let recordedAt = 0;

    const onMessage = async (event: IpcMainEvent, message?: Record<string, unknown>): Promise<void> => {
        if (event.sender !== webContents) return;
        const loaded = await ready;
        if (message?.type === "status") send({ type: "status", available: loaded !== null });
        else if (message?.type === "watch") loaded?.watch(parseHotkeys(message.hotkeys));
        else if (message?.type === "record") {
            recording = message.active === true;
            if (!recording) recordedAt = Date.now();
        }
    };
    ipcMain.on(CHANNEL, onMessage);

    const stop = (): void => watcher?.watch({});
    // A page that reloaded or crashed is no longer in a call; it asks again when it is
    webContents.on("did-navigate", stop);
    webContents.on("render-process-gone", stop);
    window.on("closed", () => {
        stop();
        ipcMain.off(CHANNEL, onMessage);
    });

    isSideButtonUsed = (command) =>
        command in SIDE_BUTTONS &&
        (recording || Date.now() - recordedAt < RECORD_GRACE_MS || !!watcher?.uses(SIDE_BUTTONS[command]));
}

let isSideButtonUsed: (command: string) => boolean = () => false;

/**
 * Whether a back/forward command comes from a side mouse button that's being used, or picked, as a hotkey right now.
 * @param command - the command of Electron's `app-command` event
 */
export function isSideButtonHotkey(command: string): boolean {
    return isSideButtonUsed(command);
}
