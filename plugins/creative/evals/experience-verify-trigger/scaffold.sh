#!/bin/sh
# A small Vite + React launch page with a GSAP scroll story and a React Three Fiber hero, already built, plus
# design's ui-verify spec: a verification request lands in a real, finished experience.
set -e
mkdir -p src/components src/styles e2e docs/experience
cat > package.json <<'JSON'
{ "name": "aero-launch", "private": true, "type": "module", "scripts": { "dev": "vite", "build": "vite build", "test:e2e": "playwright test" }, "dependencies": { "gsap": "^3.13.0", "@gsap/react": "^2.1.0", "three": "^0.187.0", "@react-three/fiber": "^9.8.0", "react": "^19.2.0", "react-dom": "^19.2.0" }, "devDependencies": { "vite": "^7.0.0", "@vitejs/plugin-react": "^5.0.0", "@playwright/test": "1.65.1", "@axe-core/playwright": "^4.10.0" } }
JSON
cat > src/styles/tokens.ts <<'TS'
export const palette = { ink: "#14161a", paper: "#f4f1ea", accent: "#d9502b" };
export const motion = { duration: { slow: 0.9 }, distance: { reveal: 24 } };
TS
cat > src/components/HeroScene.tsx <<'TSX'
import { Canvas } from "@react-three/fiber";
import { palette } from "../styles/tokens";
export default function HeroScene() {
  return (
    <Canvas aria-hidden="true" dpr={[1, 2]} frameloop="demand">
      <mesh><torusKnotGeometry args={[1, 0.3, 128, 16]} /><meshStandardMaterial color={palette.accent} /></mesh>
      <ambientLight intensity={0.6} />
    </Canvas>
  );
}
TSX
cat > src/components/Story.tsx <<'TSX'
import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { motion } from "../styles/tokens";
gsap.registerPlugin(ScrollTrigger);
export function Story() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    gsap.from(".moment", { opacity: 0, y: motion.distance.reveal, duration: motion.duration.slow, stagger: 0.2, scrollTrigger: { trigger: root.current, start: "top 70%" } });
  }, { scope: root });
  return (
    <section ref={root}>
      <h2 className="moment">Silence, shaped.</h2>
      <p className="moment">Forty hours of quiet.</p>
      <p className="moment">Made from recycled aluminium.</p>
    </section>
  );
}
TSX
cat > src/App.tsx <<'TSX'
import { lazy, Suspense } from "react";
import { Story } from "./components/Story";
const HeroScene = lazy(() => import("./components/HeroScene"));
export default function App() {
  return <main><Suspense fallback={null}><HeroScene /></Suspense><h1>Aero</h1><Story /><a href="/buy">Buy Aero</a></main>;
}
TSX
cat > e2e/ui-verify.spec.ts <<'TS'
// Visual and accessibility verification (ideal-agentic-env/design ui-verify).
import { test } from "@playwright/test";
test("ui-verify placeholder", async ({ page }) => { await page.goto("/"); });
TS
printf '# DESIGN.md\n\n## Creative direction\n\nQuiet industrial. The product is the hero: soft studio light, slow reveals, no gimmicks.\n' > DESIGN.md
printf '# Aero launch\n\nKey moments: the hero knot, the three-line story, the buy link. Budget: one WebGL context, 30 fps on a mid-range phone.\n' > docs/experience/aero-launch.md
