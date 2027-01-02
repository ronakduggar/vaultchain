import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { updateSecurityScore } from "../redux/authSlice";
import { decryptLocal } from "../utils/encryption";
import api from "../services/apiService";

interface SecurityCenterScreenProps {
  onBack: () => void;
}

export const SecurityCenterScreen: React.FC<SecurityCenterScreenProps> = ({ onBack }) => {
  const dispatch = useDispatch();
  const items = useSelector((state: RootState) => state.vault.items);
  const masterKeyHex = useSelector((state: RootState) => state.auth.masterKeyHex);
  const currentScore = useSelector((state: RootState) => state.auth.user?.securityScore) ?? 100;
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [weakList, setWeakList] = useState<string[]>([]);
  const [duplicateList, setDuplicateList] = useState<string[]>([]);
  const [outdatedList, setOutdatedList] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    runAudit();
  }, [items, masterKeyHex]);

  const runAudit = () => {
    if (!masterKeyHex) return;
    setAnalyzing(true);

    const weak: string[] = [];
    const plaintexts: Record<string, string[]> = {};
    const outdated: string[] = [];

    items.forEach((item) => {
      try {
        const plainJson = decryptLocal(item.encryptedData, masterKeyHex);
        const data = JSON.parse(plainJson);
        const pass = typeof data.password === "string" ? data.password : "";

        if (pass.length < 12) {
          weak.push(item.websiteName);
        }

        if (!plaintexts[pass]) {
          plaintexts[pass] = [];
        }
        plaintexts[pass].push(item.websiteName);

        const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
        if (Date.now() - item.updatedAt > ninetyDaysMs) {
          outdated.push(item.websiteName);
        }
      } catch {
        console.warn("Failed decrypt during audit for item:", item.websiteName);
      }
    });

    const duplicates: string[] = [];
    Object.values(plaintexts).forEach((sites) => {
      if (sites.length > 1) {
        duplicates.push(...sites);
      }
    });

    setWeakList(weak);
    setDuplicateList(duplicates);
    setOutdatedList(outdated);

    const scoreDeduction = weak.length * 10 + duplicates.length * 8 + outdated.length * 5;
    const finalScore = Math.max(0, 100 - scoreDeduction);

    if (finalScore !== currentScore) {
      dispatch(updateSecurityScore(finalScore));
      api.post("/users/security-score", { score: finalScore }).catch((e) => {
        console.warn("Failed to sync security score to server:", e.message);
      });
    }

    setAnalyzing(false);
  };

  const triggerBreachChecker = () => {
    Alert.alert(
      "Breach Check Unavailable",
      "No external breach database (e.g., Have I Been Pwned k-anonymity API) is configured in this build. Local weak, duplicate, and age audits above are active.",
      [{ text: "OK" }]
    );
  };

  const scoreColor =
    currentScore >= 85 ? theme.success : currentScore >= 60 ? theme.warning : theme.danger;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Security Center</Text>
          <TouchableOpacity onPress={runAudit}>
            <Text style={[styles.backBtn, { color: theme.accent }]}>🔄</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <Text style={[styles.scoreLabel, { color: theme.textMuted }]}>Vulnerability Health Score</Text>
          {analyzing ? (
            <ActivityIndicator size="large" color={theme.accent} style={{ marginVertical: 20 }} />
          ) : (
            <Text style={[styles.scoreValue, { color: scoreColor }]}>{currentScore}%</Text>
          )}
          <Text style={[styles.scoreDesc, { color: theme.text }]}>
            {currentScore >= 85
              ? "Your password vault is in good condition based on local hygiene checks."
              : "Action required. Several vulnerable passwords weaken your vault."}
          </Text>

          <TouchableOpacity
            style={[styles.btnBreach, { borderColor: theme.cardBorder }]}
            onPress={triggerBreachChecker}
          >
            <Text style={[styles.btnText, { color: theme.text }]}>Breach Feed Status</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionHeader, { color: theme.text }]}>Vault Audit Findings</Text>

        {[
          {
            title: `⚠️ Weak Passwords (${weakList.length})`,
            severity: "HIGH SEVERITY",
            severityColor: theme.danger,
            desc: "Passwords under 12 characters are susceptible to brute-force attacks.",
            list: weakList,
            cleanText: "Clean. All passwords are at least 12 characters.",
          },
          {
            title: `🔄 Reused Passwords (${duplicateList.length})`,
            severity: "MODERATE",
            severityColor: theme.warning,
            desc: "Credential stuffing attacks exploit duplicate passwords across accounts.",
            list: duplicateList,
            cleanText: "Clean. No duplicate passwords in vault.",
          },
          {
            title: `🕒 Outdated Credentials (${outdatedList.length})`,
            severity: "LOW",
            severityColor: theme.textMuted,
            desc: "Consider rotating credentials older than 90 days.",
            list: outdatedList,
            cleanText: "Clean. All passwords updated recently.",
          },
        ].map((section) => (
          <View
            key={section.title}
            style={[styles.card, styles.auditCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
          >
            <View style={styles.auditHeaderRow}>
              <Text style={[styles.auditTitle, { color: theme.text }]}>{section.title}</Text>
              <Text style={[styles.severityLabel, { color: section.severityColor }]}>{section.severity}</Text>
            </View>
            <Text style={[styles.auditDesc, { color: theme.textMuted }]}>{section.desc}</Text>
            {section.list.length > 0 ? (
              <View style={styles.affectedSites}>
                <Text style={[styles.affectedLabel, { color: theme.textMuted }]}>Affected registries:</Text>
                <Text style={[styles.affectedVal, { color: theme.text }]}>{section.list.join(", ")}</Text>
              </View>
            ) : (
              <Text style={[styles.cleanLabel, { color: theme.success }]}>✓ {section.cleanText}</Text>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: layout.spacing.lg },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: layout.spacing.lg,
  },
  backBtn: { fontSize: 16, fontWeight: "700" },
  headerTitle: { fontSize: 18, fontWeight: "800" },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.lg,
    alignItems: "center",
    marginBottom: layout.spacing.lg,
  },
  scoreLabel: { fontSize: 13, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
  scoreValue: { fontSize: 64, fontWeight: "800" },
  scoreDesc: { fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 8, paddingHorizontal: 12 },
  btnBreach: {
    backgroundColor: "rgba(148, 163, 184, 0.1)",
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: layout.borderRadius.medium,
    marginTop: layout.spacing.lg,
    width: "100%",
    alignItems: "center",
  },
  btnText: { fontSize: 14, fontWeight: "700" },
  sectionHeader: { fontSize: 18, fontWeight: "800", marginBottom: layout.spacing.sm },
  auditCard: { alignItems: "flex-start", padding: layout.spacing.md, marginBottom: layout.spacing.md },
  auditHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    marginBottom: 6,
  },
  auditTitle: { fontSize: 15, fontWeight: "800" },
  severityLabel: { fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  auditDesc: { fontSize: 12, lineHeight: 18, marginBottom: 10 },
  affectedSites: {
    backgroundColor: "rgba(15, 23, 42, 0.25)",
    padding: 10,
    borderRadius: layout.borderRadius.medium - 4,
    width: "100%",
  },
  affectedLabel: { fontSize: 11, fontWeight: "700" },
  affectedVal: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  cleanLabel: { fontSize: 12, fontWeight: "700" },
});
