#!/bin/sh
# A small marketing site for a habit-tracking app (Next.js, static export), so a search or SEO request lands in a
# real codebase instead of an empty folder.
# Shared file: the source of truth is shared/evals/scaffold-site.sh in the marketplace repo (npm run sync).
set -e
mkdir -p app/pricing app/blog/streaks-that-work public docs
cat > package.json <<'JSON'
{ "name": "habit-site", "private": true, "type": "module", "scripts": { "dev": "next dev", "build": "next build" }, "dependencies": { "next": "^16.0.0", "react": "^19.2.0", "react-dom": "^19.2.0" } }
JSON
cat > next.config.mjs <<'JS'
export default { output: "export", trailingSlash: true };
JS
cat > app/layout.tsx <<'TSX'
export const metadata = { title: "Habitly", description: "Build habits that last." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav><a href="/">Home</a> <a href="/pricing/">Pricing</a></nav>
        {children}
      </body>
    </html>
  );
}
TSX
cat > app/page.tsx <<'TSX'
export default function Home() {
  return (
    <main>
      <h1>Habitly</h1>
      <p>A habit tracker with streaks you can pause when life happens.</p>
    </main>
  );
}
TSX
cat > app/pricing/page.tsx <<'TSX'
export const metadata = { title: "Pricing" };
export default function Pricing() {
  return <main><h1>Pricing</h1><p>Free for three habits. Pro is $4 a month.</p></main>;
}
TSX
cat > app/blog/streaks-that-work/page.tsx <<'TSX'
export default function Post() {
  return <main><h1>Streaks that work</h1><p>Why a streak freeze keeps people going.</p></main>;
}
TSX
printf 'User-agent: *\nAllow: /\n' > public/robots.txt
printf '# Habitly site\n\nThe marketing site for the Habitly app. `npm run build` writes the static site to `out/`.\n' > README.md
