import { useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, type TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { session } from "../app-state";
import { Refused } from "../session/session";
import { Button, Field, Problem } from "../ui/controls";
import { space, type, useTheme } from "../ui/theme";

export default function SignIn() {
  const c = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (!email.trim() || !password) return setProblem("Enter your email and password.");
    setBusy(true);
    setProblem(null);
    try {
      await session.signIn(email, password);
    } catch (err) {
      // The same answer for an unknown email and a wrong password.
      setProblem(err instanceof Refused ? "The email or the password is not right." : "No connection. Check your network and try again.");
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.l, gap: space.m }} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={[type.title, { color: c.text }]}>Sign in</Text>
          <Field label="Email" testID="sign-in-email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordField.current?.focus()} />
          <Field ref={passwordField} label="Password" testID="sign-in-password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="current-password" returnKeyType="go" onSubmitEditing={submit} />
          <Problem text={problem} testID="sign-in-problem" />
          <Button label="Sign in" testID="sign-in-submit" onPress={submit} busy={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
