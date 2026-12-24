#!/bin/sh
# A small Expo app with EAS profiles, so mobile requests land in a real app instead of an empty folder.
# Shared file: the source of truth is shared/evals/scaffold-expo-app.sh in the marketplace repo (npm run sync).
set -e
mkdir -p 'app/(auth)' 'app/(tabs)' src/api
cat > package.json <<'JSON'
{
  "name": "shop-mobile",
  "private": true,
  "main": "expo-router/entry",
  "scripts": { "start": "expo start", "test": "jest", "typecheck": "tsc --noEmit" },
  "dependencies": { "expo": "~54.0.0", "expo-router": "~6.0.0", "expo-updates": "~29.0.0", "expo-secure-store": "~15.0.0", "react": "19.1.0", "react-native": "0.81.4" },
  "devDependencies": { "jest-expo": "~54.0.0", "typescript": "~5.9.2" }
}
JSON
cat > app.config.ts <<'TS'
import type { ExpoConfig } from "expo/config";
const config: ExpoConfig = {
  name: "Shop",
  slug: "shop-mobile",
  version: "1.4.0",
  scheme: "shop",
  runtimeVersion: { policy: "fingerprint" },
  updates: { url: "https://u.expo.dev/00000000-0000-0000-0000-000000000000" },
  ios: { bundleIdentifier: "com.example.shop" },
  android: { package: "com.example.shop" },
  plugins: ["expo-router", "expo-secure-store"],
};
export default config;
TS
cat > eas.json <<'JSON'
{
  "cli": { "version": ">= 16.0.0", "appVersionSource": "remote" },
  "build": {
    "preview": { "distribution": "internal", "channel": "preview" },
    "production": { "channel": "production", "autoIncrement": true }
  },
  "submit": { "production": {} }
}
JSON
cat > 'app/(auth)/login.tsx' <<'TSX'
import { useState } from "react";
import { Button, TextInput, View } from "react-native";
import { signIn } from "../../src/api/auth";
export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <View>
      <TextInput testID="login-email" accessibilityLabel="Email" value={email} onChangeText={setEmail} />
      <TextInput accessibilityLabel="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <Button title="Sign in" onPress={() => signIn(email, password)} />
    </View>
  );
}
TSX
cat > 'app/(tabs)/index.tsx' <<'TSX'
import { Text, View } from "react-native";
export default function Home() {
  return <View testID="home-screen"><Text>Products</Text></View>;
}
TSX
cat > src/api/auth.ts <<'TS'
import * as SecureStore from "expo-secure-store";
export async function signIn(email: string, password: string) {
  const res = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/sessions`, { method: "POST", body: JSON.stringify({ email, password }) });
  if (!res.ok) throw new Error("sign-in failed");
  await SecureStore.setItemAsync("session", (await res.json()).token);
}
TS
