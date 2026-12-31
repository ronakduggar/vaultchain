import React, { useState, useEffect, useRef } from "react";
import { StyleSheet, View, Text, TouchableOpacity, StatusBar, Platform } from "react-native";
import { Provider, useSelector, useDispatch } from "react-redux";
import store, { RootState } from "./src/redux/store";
import { getThemeColors } from "./src/theme/theme";
import { lockVault } from "./src/redux/authSlice";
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

  const [isOnboardingCompleted, setIsOnboardingCompleted] = useState(false);
  const [currentScreen, setCurrentScreen] = useState("Dashboard");
  const [selectedItem, setSelectedItem] = useState<VaultItem | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetIdleTimer = () => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (token && !isLocked && autoLockEnabled) {
      idleTimerRef.current = setTimeout(() => {
        dispatch(lockVault());
      }, IDLE_TIMEOUT_MS);
    }
  };

  useEffect(() => {
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
      }
    };
  }, [token, isLocked, autoLockEnabled]);

  const navigateTo = (screenName: string) => {
    resetIdleTimer();
    setCurrentScreen(screenName);
  };

  const handleSelectItem = (item: VaultItem) => {
    resetIdleTimer();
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
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar
        barStyle={themeMode === "light" ? "dark-content" : "light-content"}
        backgroundColor={theme.background}
      />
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
