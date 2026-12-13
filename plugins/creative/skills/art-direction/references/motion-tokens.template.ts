// Motion tokens for the Creative direction in a React Native or Expo app. Put them in the TypeScript token module that
// stack-mobile's theme module reads (for example src/theme/tokens.ts), next to the colour and spacing tokens; name
// them by intent, not by value. Reanimated takes milliseconds; springs are physical, so they carry no duration.
import { Easing } from "react-native-reanimated";

export const motion = {
  duration: {
    micro: 140, // feedback: press, toggle, focus
    reveal: 700, // content entering the screen
    scene: 1200, // screen and moment transitions
    exit: 260, // a card or sheet leaving
  },
  stagger: 60, // delay between items of one group
  easing: {
    entrance: Easing.bezier(0.16, 1, 0.3, 1), // decelerate into place
    exit: Easing.bezier(0.7, 0, 0.84, 0), // accelerate away
    scene: Easing.bezier(0.65, 0, 0.35, 1), // symmetric, for camera-like moves
  },
  // withSpring configs. Overshoot (low damping) is expression; settle (critically damped) is for anything the user reads.
  spring: {
    settle: { mass: 1, stiffness: 220, damping: 26 },
    lively: { mass: 1, stiffness: 180, damping: 14 },
  },
  // Gesture language: how far and how fast a swipe must go before it commits, and where the card goes.
  swipe: {
    threshold: 0.28, // share of the screen width
    velocity: 800, // points per second that commit a swipe regardless of distance
    exit: 1.2, // share of the screen width the card travels when it leaves
    tilt: 0.05, // degrees of rotation per point of travel
  },
  distance: { sm: 12, lg: 48 }, // points, from the spacing scale
} as const;

// Reduced motion: Reanimated's helpers follow the system setting (ReduceMotion.System) and jump to their end value.
// What they do not cover (loops, parallax, Skia clocks, 3D) reads useReducedMotion() and shows the same end state.
