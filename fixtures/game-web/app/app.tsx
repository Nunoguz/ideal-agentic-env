import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { Measure } from "./checks.tsx";
import { GameView } from "./game-view.tsx";

void SplashScreen.preventAutoHideAsync();

export function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar hidden />
      {process.env.EXPO_PUBLIC_MEASURE === "1" ? <Measure /> : <GameView />}
    </SafeAreaProvider>
  );
}
