// The parts of the app that live as long as it runs, wired together once.
import { randomUUID } from "expo-crypto";
import * as Network from "expo-network";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { HttpError, Unreachable, apiClient, authApi } from "./api/client";
import { config } from "./config";
import { reportError } from "./crash/crash";
import { openDatabase } from "./offline/db";
import { TaskStore, type Change, type Task } from "./offline/tasks";
import { Session, SessionEnded } from "./session/session";
import { vault } from "./session/vault";

export const session = new Session(authApi(config.apiUrl), vault);
export const api = apiClient(config.apiUrl, session);

const judge = (err: unknown) => {
  if (err instanceof SessionEnded) return "stop" as const;
  if (err instanceof Unreachable) return "later" as const;
  if (err instanceof HttpError && err.status < 500 && ![401, 408, 425, 429].includes(err.status)) return "never" as const;
  return "later" as const;
};
const remote = {
  push: (key: string, c: Change) => api<void>(`/tasks/${c.id}`, { method: "PUT", body: { title: c.title, done: c.done, deleted: c.deleted }, headers: { "idempotency-key": key } }),
  pull: (cursor: string | null) => api<{ changes: Change[]; cursor: string; more: boolean }>(`/tasks/changes${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`),
};

let store: TaskStore | null = null;
const opened = openDatabase().then((db) => {
  store = new TaskStore(db, remote, judge, randomUUID);
  const wipe = store.wipe.bind(store);
  session.whenEnded(wipe);
  return store;
});
export const waitingChanges = async () => (await opened).waiting();

export async function start() {
  await opened;
  await session.restore();
}

export const useSession = () => useSyncExternalStore(session.subscribe, session.getStatus);

const changed = new Set<() => void>();
const tell = () => changed.forEach((fn) => fn());

export async function syncNow(now = false) {
  const s = await opened;
  await (now ? s.retryNow() : s.sync()).catch(reportError);
  tell();
}
export async function change(work: (s: TaskStore) => Promise<void>) {
  await work(await opened);
  tell();
  void syncNow();
}

/** The local list. It is read from the phone, so there is no loading state after the first moment and no error state. */
export function useTasks() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  useEffect(() => {
    let here = true;
    const load = () => void opened.then((s) => s.list()).then((list) => here && setTasks(list)).catch(reportError);
    load();
    changed.add(load);
    return () => {
      here = false;
      changed.delete(load);
    };
  }, []);
  return tasks;
}

/** Sync when the app comes to the front, when a network appears, and every half minute while something waits. */
export function useSync(on: boolean) {
  useEffect(() => {
    if (!on) return;
    void syncNow(true);
    const front = AppState.addEventListener("change", (s) => s === "active" && void syncNow(true));
    // Only a hint to try: a connected phone may still not reach the server, and the push finds that out.
    const network = Network.addNetworkStateListener((s) => s.isConnected && void syncNow(true));
    const timer = setInterval(() => void waitingChanges().then((n) => (n > 0 ? syncNow() : undefined)), 30_000);
    return () => {
      front.remove();
      network.remove();
      clearInterval(timer);
    };
  }, [on]);
}
