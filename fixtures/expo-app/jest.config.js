const preset = require("jest-expo/jest-preset");

module.exports = {
  preset: "jest-expo",
  setupFiles: ["./test/setup.ts"],
  testMatch: ["**/*.test.ts", "**/*.test.tsx"],
  // Sentry's packages are ES modules only, so Jest has to transform them like the Expo ones.
  transformIgnorePatterns: preset.transformIgnorePatterns.map((p) => p.replace("(?!", "(?!@sentry|")),
};
