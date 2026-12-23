import { pageMetadata } from "../site";

export const metadata = pageMetadata("/features/", "Features: streaks, pauses, reminders", "What Habitly does and what it does not do: streaks, pauses of up to a week, reminders you choose, and no team accounts.");

export default function Features() {
  return (
    <>
      <h1>What Habitly does</h1>
      <p>Streaks, reminders at the time you choose, and <a href="/blog/pause-a-streak/">pausing a streak</a> without losing it. There are no team accounts.</p>
    </>
  );
}
