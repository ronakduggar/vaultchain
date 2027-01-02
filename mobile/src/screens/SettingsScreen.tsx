import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Switch,
  Modal,
  TextInput,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { toggleTheme } from "../redux/themeSlice";
import {
  logout,
  lockVault,
  setAutoLockEnabled,
} from "../redux/authSlice";
import { clearVault, setVaultItems, VaultItem } from "../redux/vaultSlice";
import { decryptLocal, getRandomBytesHex, validateBackupPayload } from "../utils/encryption";
import { copyToClipboard } from "../utils/clipboard";
import { resetSimulatedChain } from "../services/ethersService";
import { resetSimulatedIPFS } from "../services/ipfsService";
import api from "../services/apiService";
import { saveItems } from "../services/vaultService";
import { hydrateSimulatedChain } from "../services/ethersService";

interface SettingsScreenProps {
  onBack: () => void;
  onLoggedOut?: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack, onLoggedOut }) => {
  const dispatch = useDispatch();
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);
  const user = useSelector((state: RootState) => state.auth.user);
  const masterKeyHex = useSelector((state: RootState) => state.auth.masterKeyHex);
  const autoLockEnabled = useSelector((state: RootState) => state.auth.autoLockEnabled);
  const items = useSelector((state: RootState) => state.vault.items);

  const [restoreModalVisible, setRestoreModalVisible] = useState(false);
  const [restoreJson, setRestoreJson] = useState("");

  const handleBackupExport = async () => {
    try {
      const backupPayload = JSON.stringify(
        items.map((item) => ({
          id: item.id,
          ipfsHash: item.ipfsHash,
          blockchainIndex: item.blockchainIndex,
          encryptedData: item.encryptedData,
          category: item.category,
          updatedAt: item.updatedAt,
        })),
        null,
        2
      );

      await copyToClipboard(backupPayload);
      Alert.alert(
        "Backup Exported",
        "Your encrypted vault backup JSON has been copied to your clipboard."
      );
    } catch (err: any) {
      Alert.alert("Backup Failed", err.message || "Unable to compile backup registry.");
    }
  };

  const handleRestoreImport = async () => {
    if (!masterKeyHex) {
      Alert.alert("Session Locked", "Unlock your vault before restoring a backup.");
      return;
    }
    try {
      const entries = validateBackupPayload(restoreJson);
      const restored: VaultItem[] = entries.map((entry) => {
        const plain = JSON.parse(decryptLocal(entry.encryptedData, masterKeyHex));
        return {
          id: entry.id || getRandomBytesHex(8),
          ipfsHash: entry.ipfsHash,
          blockchainIndex: entry.blockchainIndex ?? 0,
          encryptedData: entry.encryptedData,
          websiteName: typeof plain.websiteName === "string" ? plain.websiteName : "Restored Entry",
          username: typeof plain.username === "string" ? plain.username : "",
          category: entry.category || "Logins",
          isFavorite: false,
          updatedAt: entry.updatedAt ?? Date.now(),
        };
      });

      // Merge with the current vault: same ID or same ciphertext replaces, others are added
      const merged = [...items];
      const changed: VaultItem[] = [];
      let nextIndex = items.reduce((max, i) => Math.max(max, i.blockchainIndex + 1), 0);
      for (const entry of restored) {
        const at = merged.findIndex(
          (i) => i.id === entry.id || i.encryptedData === entry.encryptedData
        );
        const record =
          at === -1
            ? { ...entry, blockchainIndex: nextIndex++ }
            : { ...entry, id: merged[at].id, blockchainIndex: merged[at].blockchainIndex };
        if (at === -1) merged.push(record);
        else merged[at] = record;
        changed.push(record);
      }
      await saveItems(changed);
      hydrateSimulatedChain(merged);
      dispatch(setVaultItems(merged));
      setRestoreJson("");
      setRestoreModalVisible(false);
      Alert.alert("Restored", `Successfully restored ${restored.length} encrypted record(s).`);
    } catch (err: any) {
      Alert.alert("Restore Failed", err.message || "Invalid backup JSON or wrong master key.");
    }
  };

  const performSignOut = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // best-effort server revocation
    }
    resetSimulatedChain();
    resetSimulatedIPFS();
    dispatch(clearVault());
    dispatch(logout());
    onLoggedOut?.();
  };

  const handleWipeAccount = () => {
    Alert.alert(
      "Clear This Device",
      "This clears the decrypted vault from this device and signs you out. Your encrypted records stay in your account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: async () => {
            await performSignOut();
            Alert.alert("Wiped", "Local vault cache has been cleared.");
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>System Configurations</Text>
          <View style={{ width: 50 }} />
        </View>

        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <View style={[styles.avatarPlaceholder, { backgroundColor: theme.primary }]}>
            <Text style={styles.avatarLetter}>
              {user?.name ? user.name.charAt(0).toUpperCase() : "U"}
            </Text>
          </View>
          <Text style={[styles.userName, { color: theme.text }]}>{user?.name}</Text>
          <Text style={[styles.userEmail, { color: theme.textMuted }]}>{user?.email}</Text>
        </View>

        <Text style={[styles.sectionHeader, { color: theme.text }]}>Preferences</Text>
        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <View style={styles.settingRow}>
            <Text style={[styles.settingLabel, { color: theme.text }]}>Dark Theme Mode</Text>
            <Switch
              value={themeMode === "dark"}
              onValueChange={() => {
                dispatch(toggleTheme());
              }}
              trackColor={{ false: "#475569", true: theme.primary }}
            />
          </View>

          <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={[styles.settingLabel, { color: theme.text }]}>Auto-Lock Session (15m idle)</Text>
            <Switch
              value={autoLockEnabled}
              onValueChange={(val) => {
                dispatch(setAutoLockEnabled(val));
              }}
              trackColor={{ false: "#475569", true: theme.primary }}
            />
          </View>
        </View>

        <Text style={[styles.sectionHeader, { color: theme.text }]}>Backup & Security</Text>
        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <TouchableOpacity style={styles.btnOption} onPress={handleBackupExport}>
            <Text style={[styles.btnOptionText, { color: theme.text }]}>Export Encrypted Backup</Text>
            <Text style={[styles.btnOptionArrow, { color: theme.textMuted }]}>▶</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.btnOption} onPress={() => setRestoreModalVisible(true)}>
            <Text style={[styles.btnOptionText, { color: theme.text }]}>Restore Vault Registry</Text>
            <Text style={[styles.btnOptionArrow, { color: theme.textMuted }]}>▶</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.btnOption, { borderBottomWidth: 0 }]}
            onPress={handleWipeAccount}
          >
            <Text style={[styles.btnOptionText, { color: theme.danger }]}>
              Clear This Device
            </Text>
            <Text style={[styles.btnOptionArrow, { color: theme.textMuted }]}>▶</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.btnLock, { borderColor: theme.cardBorder }]}
          onPress={() => dispatch(lockVault())}
        >
          <Text style={[styles.btnLockText, { color: theme.text }]}>Lock Vault</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.btnLogout} onPress={performSignOut}>
          <Text style={[styles.btnLogoutText, { color: theme.danger }]}>Sign Out & Revoke Session</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={restoreModalVisible} animationType="slide" transparent>
        <View style={styles.modalBg}>
          <View style={[styles.modalContent, { backgroundColor: themeMode === "light" ? "#FFF" : "#1E293B" }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Restore Encrypted Backup</Text>
            <Text style={[styles.modalSub, { color: theme.textMuted }]}>
              Paste your previously exported JSON array. Records must decrypt with your active master key.
            </Text>
            <TextInput
              style={[
                styles.restoreInput,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder='[{"ipfsHash":"Qm...","encryptedData":"..."}]'
              placeholderTextColor={theme.textMuted}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              value={restoreJson}
              onChangeText={setRestoreJson}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.textMuted }]}
                onPress={() => setRestoreModalVisible(false)}
              >
                <Text style={styles.modalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={handleRestoreImport}
              >
                <Text style={styles.modalBtnText}>Restore</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: layout.spacing.lg, paddingBottom: 96 },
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
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  avatarLetter: { color: "#FFF", fontSize: 28, fontWeight: "800" },
  userName: { fontSize: 18, fontWeight: "800" },
  userEmail: { fontSize: 13, marginTop: 2 },
  sectionHeader: {
    fontSize: 14,
    fontWeight: "700",
    textTransform: "uppercase",
    marginBottom: 8,
    paddingLeft: 4,
  },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    paddingVertical: 14,
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    borderBottomWidth: 1,
  },
  settingLabel: { fontSize: 14, fontWeight: "600", flex: 1, marginRight: 8 },
  btnOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    paddingVertical: 16,
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    borderBottomWidth: 1,
  },
  btnOptionText: { fontSize: 14, fontWeight: "600" },
  btnOptionArrow: { fontSize: 14 },
  btnLock: {
    backgroundColor: "rgba(148, 163, 184, 0.12)",
    borderWidth: 1,
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.sm,
  },
  btnLockText: { fontSize: 15, fontWeight: "700" },
  btnLogout: {
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    borderColor: "rgba(239, 68, 68, 0.25)",
    borderWidth: 1,
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.md,
  },
  btnLogoutText: { fontSize: 15, fontWeight: "700" },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    justifyContent: "center",
    padding: layout.spacing.lg,
  },
  modalContent: {
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.lg,
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.25)",
  },
  modalTitle: { fontSize: 18, fontWeight: "800", marginBottom: 6 },
  modalSub: { fontSize: 12, lineHeight: 18, marginBottom: 12 },
  restoreInput: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium - 4,
    padding: 12,
    height: 150,
    textAlignVertical: "top",
    fontSize: 12,
  },
  modalActions: { flexDirection: "row", gap: 12, marginTop: 16 },
  modalBtn: {
    flex: 1,
    padding: 14,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
  },
  modalBtnText: { color: "#FFF", fontSize: 14, fontWeight: "700" },
});
