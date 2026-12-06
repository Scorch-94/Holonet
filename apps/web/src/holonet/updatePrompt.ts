/*
Copyright 2026 Holonet contributors

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** A downloaded update waiting for the user to restart. */
export interface PendingUpdate {
    /** The new version, when the updater reports it (it can be empty on Windows). */
    newVersion: string;
}

let pending: PendingUpdate | null = null;
const listeners = new Set<() => void>();

function emit(): void {
    for (const listener of listeners) listener();
}

/** Shows the floating update prompt for a downloaded update. */
export function showUpdatePrompt(newVersion: string): void {
    pending = { newVersion };
    emit();
}

/** Hides the floating update prompt. */
export function hideUpdatePrompt(): void {
    if (!pending) return;
    pending = null;
    emit();
}

/** The update waiting to be installed, if any. For useSyncExternalStore. */
export function getPendingUpdate(): PendingUpdate | null {
    return pending;
}

/** Subscribes to changes in the pending update. For useSyncExternalStore. */
export function subscribeToUpdatePrompt(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}
