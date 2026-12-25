const { join } = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const three = join(__dirname, "node_modules/three/build");
// Only the ES modules: three's CommonJS file calls process.emitWarning, which React Native does not have, and stops the app. And one
// core for both entries, or a material made with "three" is unknown to the renderer of "three/webgpu".
const FILES = { three: "three.module.js", "three/webgpu": "three.webgpu.js", "three/tsl": "three.tsl.js" };
config.resolver.resolveRequest = (context, name, platform) =>
  FILES[name] ? { type: "sourceFile", filePath: join(three, FILES[name]) } : context.resolveRequest(context, name, platform);
module.exports = config;
