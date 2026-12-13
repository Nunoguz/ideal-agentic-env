#!/bin/sh
# A small Vite + React portfolio that already uses GSAP, so a motion request lands in a real codebase.
set -e
mkdir -p src/components src/styles
cat > package.json <<'JSON'
{ "name": "studio-portfolio", "private": true, "type": "module", "scripts": { "dev": "vite", "build": "vite build" }, "dependencies": { "gsap": "^3.13.0", "@gsap/react": "^2.1.2", "react": "^19.2.0", "react-dom": "^19.2.0" }, "devDependencies": { "vite": "^7.0.0", "@vitejs/plugin-react": "^5.0.0" } }
JSON
cat > src/styles/tokens.ts <<'TS'
export const motion = {
  duration: { micro: 0.14, reveal: 0.7, scene: 1.2 },
  ease: { entrance: "expo.out", exit: "expo.in", scene: "power2.inOut" },
  stagger: 0.06,
  distance: { sm: 12, lg: 48 },
};
TS
cat > src/components/Projects.tsx <<'TSX'
const projects = ["Tidal identity", "Northwind campaign", "Atlas type specimen", "Field notes app"];
export function Projects() {
  return (
    <section className="projects">
      <h2>Selected work</h2>
      <ul>{projects.map((p) => <li key={p} className="project-card">{p}</li>)}</ul>
    </section>
  );
}
TSX
cat > src/App.tsx <<'TSX'
import { Projects } from "./components/Projects";
export default function App() {
  return (
    <main>
      <h1>Studio Ova</h1>
      <p>Identity, type and motion for small brands.</p>
      <Projects />
    </main>
  );
}
TSX
printf '# DESIGN.md\n\n## Creative direction\n\nCalm editorial. Motion language: content settles into place like paper on a desk; nothing bounces.\n' > DESIGN.md
