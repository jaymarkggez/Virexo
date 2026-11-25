import { openDB, type DBSchema } from "idb";
import { maxHistoryItems, type HistoryItem } from "./job";

export type Theme = "dark" | "light" | "system";
export type Preferences = { theme: Theme; saveHistory: boolean };
export const defaultPreferences: Preferences = { theme: "dark", saveHistory: true };

interface VirexoDB extends DBSchema {
  history: { key: string; value: HistoryItem; indexes: { "by-finished": number } };
  preferences: { key: string; value: Preferences };
}

let connection: ReturnType<typeof openDB<VirexoDB>> | undefined;
function database() {
  connection ??= openDB<VirexoDB>("virexo-workspace", 1, {
    terminated() { connection = undefined; },
    blocking(_currentVersion, _blockedVersion, event) {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    upgrade(db) {
      db.createObjectStore("history", { keyPath: "id" }).createIndex("by-finished", "finishedAt");
      db.createObjectStore("preferences");
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function readWorkspace() {
  const db = await database();
  const [items, preferences] = await Promise.all([
    db.getAllFromIndex("history", "by-finished"),
    db.get("preferences", "settings"),
  ]);
  return { history: items.reverse().slice(0, maxHistoryItems), preferences: { ...defaultPreferences, ...preferences } };
}

export async function savePreferences(value: Preferences) {
  await (await database()).put("preferences", value, "settings");
}

export async function saveHistoryItem(item: HistoryItem) {
  const transaction = (await database()).transaction("history", "readwrite");
  const write = async () => {
    await transaction.store.put(item);
    const index = transaction.store.index("by-finished");
    for (let remaining = (await index.count()) - maxHistoryItems, cursor = await index.openCursor(); remaining > 0 && cursor; remaining--) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
  };
  await Promise.all([transaction.done, write()]);
}

export async function deleteSavedHistoryItem(id: string) {
  await (await database()).delete("history", id);
}

export async function clearSavedHistory() {
  await (await database()).clear("history");
}
