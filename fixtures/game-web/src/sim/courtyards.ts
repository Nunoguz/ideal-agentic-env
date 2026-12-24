import { parseCourtyard, type Courtyard } from "./courtyard.ts";

export const courtyards: readonly Courtyard[] = [
  parseCourtyard(
    "dusk-court",
    `
2L 1. 1. 0. 0. 0. 0. 0L
2. 2. 1. 0. 0. 0. 0. 0.
1. 1. 1. 0a 0. 0. 0. 0a
0. 0. 0. 0. 3. 3. 0. 0.
0. 0. 0. 0. 3. 3. 0. 0.
0. 0. 0. 0. 0. 0. 1. 1.
0b 0. 0. 0. 0. 0b 1. 2.
0P 0. 0. 0L 0. 0. 1. 2L
`,
  ),
];
