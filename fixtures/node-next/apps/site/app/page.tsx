import { pageMetadata } from "./site";

export const metadata = pageMetadata("/", "Habitly, a calm habit tracker", "Build habits with streaks you can pause when life happens. Free for three habits, on the web and on your phone.");

export default function Home() {
  return (
    <>
      <h1>A habit tracker that forgives a bad week</h1>
      <p>Habitly counts the days you kept a habit and lets you pause the count. See <a href="/features/">what it does</a>.</p>
    </>
  );
}
