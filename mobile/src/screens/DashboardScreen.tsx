import React from "react";
import { StyleSheet, Text, View, TouchableOpacity, ScrollView, SafeAreaView } from "react-native";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { lockVault } from "../redux/authSlice";
import { VaultItem } from "../redux/vaultSlice";

interface DashboardScreenProps {
  onNavigate: (screenName: string) => void;
  onSelectItem: (item: VaultItem) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onNavigate,
  onSelectItem,
}) => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const items = useSelector((state: RootState) => state.vault.items);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const totalPasswords = items.length;
  const recentItems = [...items]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 3);

  const securityScore = user?.securityScore ?? 100;
  const totalBytes = items.reduce((sum, item) => sum + item.encryptedData.length, 0);
  const storageUsedKb = (totalBytes / 1024).toFixed(2);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.welcomeText, { color: theme.textMuted }]}>Welcome back,</Text>
            <Text style={[styles.nameText, { color: theme.text }]}>{user?.name || "Vault Owner"}</Text>
          </View>
          <TouchableOpacity
            style={[styles.lockBtn, { borderColor: theme.cardBorder }]}
            onPress={() => dispatch(lockVault())}
          >
            <Text style={{ fontSize: 18 }}>🔒</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.metricsRow}>
          <View style={[styles.card, styles.scoreCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <View style={[styles.circleContainer, { borderColor: theme.primary }]}>
              <View style={styles.innerCircle}>
                <Text style={[styles.scoreNumber, { color: theme.text }]}>{securityScore}%</Text>
                <Text style={[styles.scoreSub, { color: theme.textMuted }]}>Security</Text>
              </View>
            </View>
            <Text style={[styles.scoreLabel, { color: theme.text }]}>Audit Status</Text>
          </View>

          <View style={styles.metricStats}>
            <View style={[styles.card, styles.miniMetric, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <Text style={[styles.metricVal, { color: theme.text }]}>{totalPasswords}</Text>
              <Text style={[styles.metricLbl, { color: theme.textMuted }]}>Vault Size</Text>
            </View>
            <View style={[styles.card, styles.miniMetric, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <Text style={[styles.metricVal, { color: theme.accent }]}>{storageUsedKb} KB</Text>
              <Text style={[styles.metricLbl, { color: theme.textMuted }]}>Encrypted Size</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionHeader, { color: theme.text }]}>Vault Quick Actions</Text>
        <View style={styles.actionGrid}>
          {[
            { screen: "AddPassword", icon: "➕", label: "Add Record" },
            { screen: "Generator", icon: "⚡", label: "Generator" },
            { screen: "SecurityCenter", icon: "🛡️", label: "Security Audit" },
            { screen: "BlockchainLogs", icon: "⛓️", label: "Block Registry" },
          ].map((act) => (
            <TouchableOpacity
              key={act.screen}
              style={[styles.card, styles.actionCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
              onPress={() => onNavigate(act.screen)}
            >
              <Text style={styles.actionIcon}>{act.icon}</Text>
              <Text style={[styles.actionText, { color: theme.text }]}>{act.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.recentHeaderContainer}>
          <Text style={[styles.sectionHeader, { color: theme.text }]}>Recently Updated</Text>
          <TouchableOpacity onPress={() => onNavigate("Vault")}>
            <Text style={[styles.viewAllText, { color: theme.accent }]}>View All</Text>
          </TouchableOpacity>
        </View>

        {recentItems.length === 0 ? (
          <View style={[styles.card, styles.emptyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>Vault is currently empty.</Text>
            <TouchableOpacity
              style={[styles.emptyAddBtn, { backgroundColor: theme.primary }]}
              onPress={() => onNavigate("AddPassword")}
            >
              <Text style={styles.emptyAddBtnText}>Add Your First Password</Text>
            </TouchableOpacity>
          </View>
        ) : (
          recentItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.card, styles.recentCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
              onPress={() => onSelectItem(item)}
            >
              <View style={styles.recentItemLeft}>
                <View style={styles.logoPlaceholder}>
                  <Text style={[styles.logoLetter, { color: theme.text }]}>
                    {item.websiteName ? item.websiteName.charAt(0).toUpperCase() : "🔑"}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.recentTitle, { color: theme.text }]}>{item.websiteName}</Text>
                  <Text style={[styles.recentUser, { color: theme.textMuted }]}>{item.username}</Text>
                </View>
              </View>
              <Text style={[styles.recentCategory, { color: theme.accent }]}>{item.category}</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: layout.spacing.lg,
    paddingBottom: 96,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: layout.spacing.lg,
  },
  welcomeText: {
    fontSize: 14,
    fontWeight: "600",
  },
  nameText: {
    fontSize: 24,
    fontWeight: "800",
    marginTop: 2,
  },
  lockBtn: {
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    padding: 12,
    borderRadius: layout.borderRadius.medium,
    borderWidth: 1,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 16,
    marginBottom: layout.spacing.lg,
  },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.md,
  },
  scoreCard: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  circleContainer: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 8,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: layout.spacing.xs,
  },
  innerCircle: {
    alignItems: "center",
  },
  scoreNumber: {
    fontSize: 24,
    fontWeight: "800",
  },
  scoreSub: {
    fontSize: 10,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  scoreLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
  },
  metricStats: {
    flex: 1,
    justifyContent: "space-between",
    gap: 12,
  },
  miniMetric: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: layout.spacing.md,
  },
  metricVal: {
    fontSize: 20,
    fontWeight: "800",
  },
  metricLbl: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: "800",
    marginTop: layout.spacing.md,
    marginBottom: layout.spacing.sm,
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: layout.spacing.lg,
  },
  actionCard: {
    width: "48%",
    paddingVertical: layout.spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  actionIcon: {
    fontSize: 28,
    marginBottom: 8,
  },
  actionText: {
    fontSize: 13,
    fontWeight: "700",
  },
  recentHeaderContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: layout.spacing.sm,
    marginBottom: layout.spacing.xs,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: "700",
  },
  emptyCard: {
    alignItems: "center",
    paddingVertical: layout.spacing.xl,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: layout.spacing.md,
  },
  emptyAddBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: layout.borderRadius.medium,
  },
  emptyAddBtnText: {
    color: "#FFF",
    fontWeight: "700",
    fontSize: 14,
  },
  recentCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: layout.spacing.sm,
    paddingVertical: 14,
  },
  recentItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoPlaceholder: {
    width: 42,
    height: 42,
    borderRadius: layout.borderRadius.medium,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: {
    fontSize: 18,
    fontWeight: "800",
  },
  recentTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  recentUser: {
    fontSize: 12,
    marginTop: 2,
  },
  recentCategory: {
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: "rgba(0, 229, 255, 0.08)",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    textTransform: "uppercase",
  },
});
