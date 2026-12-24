#!/bin/sh
# A reveal that uses the motion tokens, moves only cheap properties and keeps its content for people who want no motion.
set -e
mkdir -p src
cat > src/tokens.css <<'CSS'
:root { --motion-reveal-duration: 420ms; --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --motion-stagger: 60ms; --motion-distance-sm: 1rem; }
@media (prefers-reduced-motion: reduce) { :root { --motion-reveal-duration: 0ms; --motion-distance-sm: 0rem; } }
CSS
cat > src/cards.css <<'CSS'
.card { padding: 1rem; }
CSS
echo '<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="cards.css"><ul><li class="card">One</li><li class="card">Two</li></ul>' > src/index.html
printf '# DESIGN\n\n## Creative direction\n\nMotion language: things arrive calmly from below, once.\n' > DESIGN.md
