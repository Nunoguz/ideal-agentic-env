import type { Feature } from "./register.ts";

/** Runs SQL in the open transaction and returns the rows. */
export type Query = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
/** Begins, runs the work, commits; rolls back when the work throws. */
export type Transaction = <T>(work: (query: Query) => Promise<T>) => Promise<T>;
export interface Reservation { day: string; feature: string; userId: string; amount: number }
export interface Budget {
  /** Takes the worst case off today's budget, or returns null when it does not fit. */
  reserve(feature: Feature, userId: string, amount: number): Promise<Reservation | null>;
  /** Replaces the reserved amount with the real one. Without this call the reservation stays, which is right for a call that may have been billed. */
  settle(reservation: Reservation, actual: number): Promise<void>;
}

class OverBudget extends Error {}

/** One row per day, feature and user, and one for everybody. The condition is inside the statement: parallel requests cannot pass it together. */
export function sqlBudget(transaction: Transaction, now = () => new Date()): Budget {
  const add = (query: Query, r: Omit<Reservation, "amount">, scope: string, amount: number, limit: number) =>
    query(
      `INSERT INTO ai_spend (day, feature, scope, micro_usd) VALUES ($1, $2, $3, $4)
       ON CONFLICT (day, feature, scope) DO UPDATE SET micro_usd = ai_spend.micro_usd + excluded.micro_usd
       WHERE ai_spend.micro_usd + excluded.micro_usd <= $5
       RETURNING scope`,
      [r.day, r.feature, scope, amount, limit],
    );
  return {
    async reserve(feature, userId, amount) {
      const [perUser, all] = [Math.floor(feature.dailyUsdPerUser * 1e6), Math.floor(feature.dailyUsd * 1e6)];
      if (amount > perUser || amount > all) return null; // the first row of a day is inserted without the condition
      const reservation = { day: now().toISOString().slice(0, 10), feature: feature.name, userId, amount };
      try {
        // Always the user first, then everybody: the same order in every request, so none waits for another in a circle.
        await transaction(async (query) => {
          if (!(await add(query, reservation, `user:${userId}`, amount, perUser)).length) throw new OverBudget();
          if (!(await add(query, reservation, "all", amount, all)).length) throw new OverBudget();
        });
        return reservation;
      } catch (error) {
        if (error instanceof OverBudget) return null;
        throw error;
      }
    },
    async settle({ day, feature, userId, amount }, actual) {
      await transaction(async (query) => {
        for (const scope of [`user:${userId}`, "all"])
          await query("UPDATE ai_spend SET micro_usd = micro_usd + $1 WHERE day = $2 AND feature = $3 AND scope = $4", [actual - amount, day, feature, scope]);
      });
    },
  };
}
