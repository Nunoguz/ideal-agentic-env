#!/bin/sh
# A form from tokens and existing components, with labels and an error state, and no literal colors or sizes.
set -e
mkdir -p src
cat > DESIGN.md <<'MD'
# DESIGN: Habitly

Calm and compact. One accent color, for actions only. Tokens are in `src/tokens.css`; components use only these.
MD
cat > src/tokens.css <<'CSS'
:root { --color-bg: #ffffff; --color-text: #15181d; --color-accent: #0b5cad; --color-danger: #b42318; --color-focus: #0b5cad; --space-2: 0.5rem; --space-4: 1rem; --radius-sm: 4px; --text-md: 1rem; --touch-target: 2.75rem; }
CSS
cat > src/Button.tsx <<'TSX'
import type { ButtonHTMLAttributes } from "react";
export function Button({ busy, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return <button {...props} aria-busy={busy} style={{ minHeight: "var(--touch-target)", background: "var(--color-accent)", borderRadius: "var(--radius-sm)" }} />;
}
TSX
echo '{ "name": "web", "private": true, "dependencies": { "react": "19.2.0" } }' > package.json
