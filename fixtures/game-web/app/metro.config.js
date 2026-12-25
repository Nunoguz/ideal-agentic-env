const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("html"); // the game (npm run game) is a file of the app like a picture
module.exports = config;
