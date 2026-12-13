#!/bin/sh
# A small Vite + React product site that already uses React Three Fiber, so a 3D request lands in a real codebase.
set -e
mkdir -p src/components src/styles public/models
cat > package.json <<'JSON'
{ "name": "aero-site", "private": true, "type": "module", "scripts": { "dev": "vite", "build": "vite build" }, "dependencies": { "three": "^0.187.0", "@react-three/fiber": "^9.8.0", "@react-three/drei": "^10.7.0", "react": "^19.2.0", "react-dom": "^19.2.0" }, "devDependencies": { "vite": "^7.0.0", "@vitejs/plugin-react": "^5.0.0" } }
JSON
cat > src/styles/tokens.ts <<'TS'
export const palette = { ink: "#14161a", paper: "#f4f1ea", accent: "#d9502b" };
TS
cat > src/components/Hero.tsx <<'TSX'
export function Hero() {
  return (
    <section className="hero">
      <h1>Aero. Silence, shaped.</h1>
      <p>Wireless headphones with a 40-hour battery.</p>
      <a href="/buy">Buy Aero</a>
    </section>
  );
}
TSX
cat > src/App.tsx <<'TSX'
import { Hero } from "./components/Hero";
export default function App() {
  return <main><Hero /></main>;
}
TSX
: > public/models/aero.glb
printf '# DESIGN.md\n\n## Creative direction\n\nQuiet industrial. The product is the hero: soft studio light, no gimmicks.\n' > DESIGN.md
