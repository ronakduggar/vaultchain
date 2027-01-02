import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Switch,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import {
  calculatePasswordEntropy,
  generateSecurePassword,
} from "../utils/encryption";
import { copyToClipboard } from "../utils/clipboard";

interface GeneratorScreenProps {
  onBack: () => void;
}

export const GeneratorScreen: React.FC<GeneratorScreenProps> = ({ onBack }) => {
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [length, setLength] = useState(16);
  const [useUpper, setUseUpper] = useState(true);
  const [useLower, setUseLower] = useState(true);
  const [useNumbers, setUseNumbers] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [generatedPassword, setGeneratedPassword] = useState("");

  const options = { useUpper, useLower, useNumbers, useSymbols };
  const entropy = calculatePasswordEntropy(length, options);

  const getEntropyStrength = (bits: number) => {
    if (bits === 0) return { label: "N/A", color: theme.textMuted };
    if (bits < 50) return { label: "Weak", color: theme.danger };
    if (bits < 80) return { label: "Moderate", color: theme.warning };
    return { label: "Strong", color: theme.success };
  };

  const handleGenerate = () => {
    try {
      const password = generateSecurePassword(length, options);
      setGeneratedPassword(password);
    } catch (err: any) {
      Alert.alert("Generator Error", err.message);
    }
  };

  const handleCopy = async () => {
    if (!generatedPassword) return;
    try {
      await copyToClipboard(generatedPassword, 30000);
      Alert.alert("Copied", "Generated password copied. Clipboard will auto-clear in 30 seconds.");
    } catch (err: any) {
      Alert.alert("Copy Failed", err.message);
    }
  };

  const strength = getEntropyStrength(entropy);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Entropy Generator</Text>
          <View style={{ width: 50 }} />
        </View>

        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <Text style={[styles.entropyHeader, { color: theme.text }]}>CSPRNG Password Generator</Text>
          <View style={[styles.resultBox, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.resultText, { color: theme.text }]} selectable numberOfLines={2}>
              {generatedPassword || "Click Generate below"}
            </Text>
            {generatedPassword.length > 0 && (
              <TouchableOpacity onPress={handleCopy}>
                <Text style={[styles.copyTextLink, { color: theme.accent }]}>Copy</Text>
              </TouchableOpacity>
            )}
          </View>

          {generatedPassword.length > 0 && (
            <View style={styles.meterContainer}>
              <View style={styles.meterLine}>
                <Text style={[styles.meterLabel, { color: theme.textMuted }]}>Entropy Bits:</Text>
                <Text style={[styles.meterVal, { color: theme.text }]}>{entropy} bits</Text>
              </View>
              <View style={styles.meterLine}>
                <Text style={[styles.meterLabel, { color: theme.textMuted }]}>Strength Profile:</Text>
                <Text style={[styles.meterVal, { color: strength.color }]}>{strength.label}</Text>
              </View>
            </View>
          )}

          <Text style={[styles.optionsTitle, { color: theme.accent }]}>Parameters</Text>

          <View style={styles.optionRow}>
            <Text style={[styles.optionLabel, { color: theme.text }]}>Length: {length} Characters</Text>
            <View style={styles.lengthControls}>
              <TouchableOpacity
                style={styles.lenBtn}
                onPress={() => setLength(Math.max(8, length - 2))}
              >
                <Text style={[styles.lenBtnText, { color: theme.text }]}>-</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.lenBtn}
                onPress={() => setLength(Math.min(64, length + 2))}
              >
                <Text style={[styles.lenBtnText, { color: theme.text }]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          {[
            { label: "Include Uppercase Letters (A-Z)", val: useUpper, set: setUseUpper },
            { label: "Include Lowercase Letters (a-z)", val: useLower, set: setUseLower },
            { label: "Include Numeric Characters (0-9)", val: useNumbers, set: setUseNumbers },
            { label: "Include Special Symbols (!@#)", val: useSymbols, set: setUseSymbols },
          ].map((opt) => (
            <View key={opt.label} style={styles.optionRow}>
              <Text style={[styles.optionLabel, { color: theme.text }]}>{opt.label}</Text>
              <Switch
                value={opt.val}
                onValueChange={opt.set}
                trackColor={{ false: "#475569", true: theme.primary }}
              />
            </View>
          ))}

          <TouchableOpacity style={[styles.btn, { backgroundColor: theme.primary }]} onPress={handleGenerate}>
            <Text style={styles.btnText}>Generate Secure Password</Text>
          </TouchableOpacity>
        </View>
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
  },
  entropyHeader: {
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    marginBottom: 8,
    textAlign: "center",
  },
  resultBox: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium,
    padding: layout.spacing.md,
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
    minHeight: 64,
  },
  resultText: { fontSize: 16, fontWeight: "700", flex: 1, marginRight: 10 },
  copyTextLink: { fontSize: 15, fontWeight: "800" },
  meterContainer: {
    marginTop: layout.spacing.md,
    backgroundColor: "rgba(148, 163, 184, 0.08)",
    borderRadius: layout.borderRadius.medium - 4,
    padding: layout.spacing.md,
  },
  meterLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  meterLabel: { fontSize: 13 },
  meterVal: { fontSize: 13, fontWeight: "700" },
  optionsTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    marginTop: layout.spacing.xl,
    marginBottom: layout.spacing.xs,
  },
  optionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    borderBottomWidth: 1,
  },
  optionLabel: { fontSize: 14, fontWeight: "600", flex: 1, marginRight: 8 },
  lengthControls: { flexDirection: "row", gap: 8 },
  lenBtn: {
    backgroundColor: "rgba(148, 163, 184, 0.18)",
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  lenBtnText: { fontSize: 18, fontWeight: "700" },
  btn: {
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.lg,
  },
  btnText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
});
