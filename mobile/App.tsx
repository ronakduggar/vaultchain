import "./src/polyfills";
import React, { useState, useEffect, useRef } from "react";
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  Platform,
  AppState,
  ActivityIndicator,
} from "react-native";
import { Provider, useSelector, useDispatch } from "react-redux";
import store, { RootState } from "./src/redux/store";
import { getThemeColors } from "./src/theme/theme";
import { lockVault, logout } from "./src/redux/authSlice";
import { setVaultItems } from "./src/redux/vaultSlice";
import { loadVault, removeItem } from "./src/services/vaultService";
import { hydrateSimulatedChain } from "./src/services/ethersService";
import { Alert } from "./src/utils/alert";
import { OnboardingScreen } from "./src/screens/OnboardingScreen";
import { AuthScreen } from "./src/screens/AuthScreen";
import { DashboardScreen } from "./src/screens/DashboardScreen";
import { VaultScreen } from "./src/screens/VaultScreen";
import { AddPasswordScreen } from "./src/screens/AddPasswordScreen";
import { PasswordDetailsScreen } from "./src/screens/PasswordDetailsScreen";
import { GeneratorScreen } from "./src/screens/GeneratorScreen";
import { SecurityCenterScreen } from "./src/screens/SecurityCenterScreen";
import { BlockchainScreen } from "./src/screens/BlockchainScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { VaultItem } from "./src/redux/vaultSlice";

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

const MainNavigator: React.FC = () => {
  const dispatch = useDispatch();
  const token = useSelector((state: RootState) => state.auth.token);
  const isLocked = useSelector((state: RootState) => state.auth.isLocked);
  const autoLockEnabled = useSelector((state: RootState) => state.auth.autoLockEnabled);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const masterKeyHex = useSelector((state: RootState) => state.auth.masterKeyHex);

  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState(false);
  const [currentScreen, setCurrentScreen] = useState("Dashboard");
  const [selectedItem, setSelectedItem] = useState<VaultItem | null>(null);
  const [vaultStatus, setVaultStatus] = useState<"loading" | "ready" | "error">("loading");
  const [vaultError, setVaultError] = useState("");
  const [unreadableIds, setUnreadableIds] = useState<string[]>([]);
  const [reloadCount, setReloadCount] = useState(0);
  const lastActivityRef = useRef(Date.now());

  const markActivity = () => {
    lastActivityRef.current = Date.now();
  };

  // Download and decrypt the vault after login / unlock
  useEffect(() => {
    if (!token || isLocked || !masterKeyHex) {
      setVaultStatus("loading");
      setSelectedItem(null);
      setCurrentScreen("Dashboard");
      return;
    }
    let cancelled = false;
    setVaultStatus("loading");
    loadVault(masterKeyHex)
      .then((result) => {
        if (cancelled) return;
        hydrateSimulatedChain(result.items);
        dispatch(setVaultItems(result.items));
        setUnreadableIds(result.unreadableIds);
        setVaultStatus("ready");
      })
      .catch((err: any) => {
        if (cancelled) return;
        setVaultError(err.response?.data?.message || err.message || "Could not load your vault");
        setVaultStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token, isLocked, masterKeyHex, reloadCount]);

  // Lock after 15 minutes without any touch or key press (also checked when returning to the app)
  useEffect(() => {
    if (!token || isLocked || !autoLockEnabled) return;
    markActivity();
    const lockIfIdle = () => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        dispatch(lockVault());
      }
    };
    const interval = setInterval(lockIfIdle, 15000);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") lockIfIdle();
    });
    const doc = Platform.OS === "web" ? (globalThis as any).document : null;
    const events = ["keydown", "pointerdown", "wheel", "touchmove"];
    events.forEach((e) => doc?.addEventListener(e, markActivity, true));
    return () => {
      clearInterval(interval);
      appState.remove();
      events.forEach((e) => doc?.removeEventListener(e, markActivity, true));
    };
  }, [token, isLocked, autoLockEnabled]);

  const removeUnreadable = () => {
    Alert.alert(
      "Delete unreadable entries",
      `Permanently delete ${unreadableIds.length} entries that cannot be decrypted with your current password?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              for (const id of unreadableIds) await removeItem(id);
              setUnreadableIds([]);
            } catch (err: any) {
              Alert.alert("Delete failed", err.message);
            }
          },
        },
      ]
    );
  };

  const navigateTo = (screenName: string) => {
    markActivity();
    setCurrentScreen(screenName);
  };

  const handleSelectItem = (item: VaultItem) => {
    markActivity();
    setSelectedItem(item);
    setCurrentScreen("PasswordDetails");
  };

  const handleLoggedOut = () => {
    setSelectedItem(null);
    setCurrentScreen("Dashboard");
  };

  if (!isOnboardingCompleted) {
    return <OnboardingScreen onComplete={() => setIsOnboardingCompleted(true)} />;
  }

  if (!token || isLocked) {
    return <AuthScreen unlockMode={Boolean(token && isLocked)} onResetNavigation={handleLoggedOut} />;
  }

  if (vaultStatus !== "ready") {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: theme.background }]}>
        {vaultStatus === "loading" ? (
          <>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={[styles.statusText, { color: theme.textMuted }]}>Decrypting your vault...</Text>
          </>
        ) : (
          <>
            <Text style={[styles.statusText, { color: theme.danger }]}>{vaultError}</Text>
            <TouchableOpacity onPress={() => setReloadCount((n) => n + 1)}>
              <Text style={[styles.link, { color: theme.accent }]}>Retry</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => dispatch(logout())}>
              <Text style={[styles.link, { color: theme.textMuted }]}>Sign Out</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case "Dashboard":
        return <DashboardScreen onNavigate={navigateTo} onSelectItem={handleSelectItem} />;
      case "Vault":
        return <VaultScreen onSelectItem={handleSelectItem} onNavigate={navigateTo} />;
      case "AddPassword":
        return <AddPasswordScreen onBack={() => navigateTo("Dashboard")} />;
      case "PasswordDetails":
        if (selectedItem) {
          return (
            <PasswordDetailsScreen
              item={selectedItem}
              onBack={() => navigateTo("Vault")}
              onUpdated={(updated) => setSelectedItem(updated)}
            />
          );
        }
        return <VaultScreen onSelectItem={handleSelectItem} onNavigate={navigateTo} />;
      case "Generator":
        return <GeneratorScreen onBack={() => navigateTo("Dashboard")} />;
      case "SecurityCenter":
        return <SecurityCenterScreen onBack={() => navigateTo("Dashboard")} />;
      case "BlockchainLogs":
        return <BlockchainScreen onBack={() => navigateTo("Dashboard")} />;
      case "Settings":
        return <SettingsScreen onBack={() => navigateTo("Dashboard")} onLoggedOut={handleLoggedOut} />;
      default:
        return <DashboardScreen onNavigate={navigateTo} onSelectItem={handleSelectItem} />;
    }
  };

  const showTabs = ["Dashboard", "Vault", "Settings"].includes(currentScreen);

  return (
    <View
      style={[styles.container, { backgroundColor: theme.background }]}
      onStartShouldSetResponderCapture={() => {
        markActivity();
        return false;
      }}
    >
      <StatusBar
        barStyle={themeMode === "light" ? "dark-content" : "light-content"}
        backgroundColor={theme.background}
      />
      {unreadableIds.length > 0 && (
        <TouchableOpacity style={styles.banner} onPress={removeUnreadable}>
          <Text style={styles.bannerText}>
            {unreadableIds.length} saved entries cannot be decrypted (old master password). Tap to delete them.
          </Text>
        </TouchableOpacity>
      )}
      <View style={styles.body}>{renderScreen()}</View>

      {showTabs && (
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor:
                themeMode === "light" ? "rgba(255, 255, 255, 0.92)" : "rgba(30, 41, 59, 0.92)",
              borderTopColor: theme.cardBorder,
            },
          ]}
        >
          {[
            { name: "Dashboard", icon: "📱", label: "Home" },
            { name: "Vault", icon: "🔑", label: "Vault" },
            { name: "Settings", icon: "⚙️", label: "Settings" },
          ].map((tab) => {
            const active = currentScreen === tab.name;
            return (
              <TouchableOpacity
                key={tab.name}
                style={[
                  styles.tabItem,
                  active ? { opacity: 1, borderTopColor: theme.primary, borderTopWidth: 2 } : styles.tabInactive,
                ]}
                onPress={() => navigateTo(tab.name)}
              >
                <Text style={styles.tabIcon}>{tab.icon}</Text>
                <Text style={[styles.tabLabel, { color: active ? theme.primary : theme.textMuted }]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
};

const App: React.FC = () => {
  return (
    <Provider store={store}>
      <MainNavigator />
    </Provider>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  statusText: {
    marginTop: 12,
    fontSize: 14,
    textAlign: "center",
  },
  link: {
    marginTop: 20,
    fontSize: 15,
    fontWeight: "700",
  },
  banner: {
    backgroundColor: "#F59E0B",
    padding: 10,
  },
  bannerText: {
    color: "#0F172A",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingBottom: 8,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 70,
    ...(Platform.OS === "web" ? ({ backdropFilter: "blur(20px)" } as any) : {}),
    justifyContent: "space-around",
    alignItems: "stretch",
  },
  tabItem: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    paddingTop: 6,
  },
  tabInactive: {
    opacity: 0.6,
  },
  tabIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
});

export default App;
