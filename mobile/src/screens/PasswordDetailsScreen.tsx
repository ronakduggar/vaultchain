import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { VaultItem, updateVaultItem } from "../redux/vaultSlice";
import { decryptLocal, encryptLocal, hashSHA256 } from "../utils/encryption";
import { copyToClipboard } from "../utils/clipboard";
import { uploadToIPFS } from "../services/ipfsService";
import { fetchStoredItems, saveItems } from "../services/vaultService";
import {
  CONTRACT_ADDRESS,
  IS_SIMULATED_BLOCKCHAIN,
  getRecordsFromChain,
  updateRecordOnChain,
} from "../services/ethersService";
import api from "../services/apiService";

interface PasswordDetailsScreenProps {
  item: VaultItem;
  onBack: () => void;
  onUpdated?: (updated: VaultItem) => void;
}

export const PasswordDetailsScreen: React.FC<PasswordDetailsScreenProps> = ({
  item,
  onBack,
  onUpdated,
}) => {
  const dispatch = useDispatch();
  const masterKeyHex = useSelector((state: RootState) => state.auth.masterKeyHex);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [revealPassword, setRevealPassword] = useState(false);
  const [decryptedFields, setDecryptedFields] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"Details" | "Security">("Details");
  const [verifying, setVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState("");
  const [verifyOk, setVerifyOk] = useState<boolean | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editWebsite, setEditWebsite] = useState(item.websiteName);
  const [editUsername, setEditUsername] = useState(item.username);
  const [editPassword, setEditPassword] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const handleDecrypt = () => {
    if (!masterKeyHex) {
      Alert.alert("Session Locked", "Authentication session has expired. Please log in.");
      return null;
    }

    try {
      const plaintext = decryptLocal(item.encryptedData, masterKeyHex);
      const data = JSON.parse(plaintext);
      setDecryptedFields(data);
      setRevealPassword(true);
      return data;
    } catch (err: any) {
      Alert.alert("Decryption Error", `Failed to decrypt record: ${err.message}`);
      return null;
    }
  };

  const handleStartEdit = () => {
    const data = decryptedFields || handleDecrypt();
    if (!data) return;
    setEditWebsite(data.websiteName || item.websiteName);
    setEditUsername(data.username || item.username);
    setEditPassword(data.password || "");
    setEditUrl(data.websiteUrl || "");
    setEditNotes(data.notes || "");
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!masterKeyHex) {
      Alert.alert("Session Locked", "Please unlock your vault before editing.");
      return;
    }
    if (!editWebsite.trim() || !editUsername.trim() || !editPassword) {
      Alert.alert("Error", "Title, username, and password are required.");
      return;
    }

    setSaving(true);
    try {
      const payload = JSON.stringify({
        ...(decryptedFields || {}),
        websiteName: editWebsite.trim(),
        websiteUrl: editUrl.trim(),
        username: editUsername.trim(),
        password: editPassword,
        notes: editNotes,
        category: item.category,
        timestamp: Date.now(),
      });

      const encryptedJson = encryptLocal(payload, masterKeyHex);
      const newCid = await uploadToIPFS(encryptedJson);
      const encryptedMetadata = encryptLocal(
        JSON.stringify({ title: editWebsite.trim() }),
        masterKeyHex
      );

      const updatedItem: VaultItem = {
        ...item,
        ipfsHash: newCid,
        encryptedData: encryptedJson,
        websiteName: editWebsite.trim(),
        username: editUsername.trim(),
        updatedAt: Date.now(),
      };
      await saveItems([updatedItem]);

      const receipt = await updateRecordOnChain(item.blockchainIndex, newCid, encryptedMetadata);

      try {
        await api.post("/transactions/log", {
          txHash: receipt.txHash,
          ipfsHash: newCid,
          actionType: "UPDATE",
          gasUsed: receipt.gasUsed,
          blockNumber: receipt.blockNumber,
        });
      } catch (syncErr: any) {
        console.warn("Failed to sync update audit log:", syncErr.message);
      }

      dispatch(updateVaultItem(updatedItem));
      onUpdated?.(updatedItem);
      setDecryptedFields(JSON.parse(payload));
      setIsEditing(false);
      Alert.alert("Updated", "Credential updated and re-encrypted.");
    } catch (err: any) {
      Alert.alert("Update Failed", err.response?.data?.message || err.message || "Could not update credential.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (text: string, label: string, isSecret = false) => {
    try {
      await copyToClipboard(text, isSecret ? 30000 : 0);
      Alert.alert(
        "Copied",
        isSecret
          ? `${label} copied. Clipboard will auto-clear in 30 seconds.`
          : `${label} copied to clipboard.`
      );
    } catch (err: any) {
      Alert.alert("Copy Failed", err.message);
    }
  };

  const verifyIntegrity = async () => {
    if (!masterKeyHex) {
      setVerifyOk(false);
      setVerifyStatus("Verification Failed: master session key is missing.");
      return;
    }

    setVerifying(true);
    setVerifyOk(null);
    setVerifyStatus("Fetching ciphertext block and registry pointer...");
    try {
      const [serverItems, chainState] = await Promise.all([fetchStoredItems(), getRecordsFromChain()]);
      const serverRecord = serverItems.find((r) => r.id === item.id);
      if (!serverRecord) {
        setVerifyOk(false);
        setVerifyStatus("INTEGRITY FAILED: The server has no copy of this record.");
        return;
      }
      const rawIpfsPayload = serverRecord.encryptedData;

      const fetchedHash = hashSHA256(rawIpfsPayload);
      const localHash = hashSHA256(item.encryptedData);
      if (fetchedHash !== localHash) {
        setVerifyOk(false);
        setVerifyStatus("INTEGRITY FAILED: Retrieved ciphertext checksum differs from local record.");
        return;
      }

      const slotPos = chainState.indices.indexOf(item.blockchainIndex);
      if (slotPos === -1 || chainState.records[slotPos].ipfsHash !== item.ipfsHash) {
        setVerifyOk(false);
        setVerifyStatus("INTEGRITY FAILED: Registry CID pointer does not match this record.");
        return;
      }

      const decrypted = decryptLocal(rawIpfsPayload, masterKeyHex);
      const parsed = JSON.parse(decrypted);

      if (parsed.websiteName === item.websiteName && parsed.username === item.username) {
        setVerifyOk(true);
        setVerifyStatus(
          IS_SIMULATED_BLOCKCHAIN
            ? "INTEGRITY VERIFIED (Local Simulation): Ciphertext SHA-256, HMAC tag, and registry CID match."
            : "INTEGRITY VERIFIED: CID matches on-chain record and authenticated payload decrypts cleanly."
        );
      } else {
        setVerifyOk(false);
        setVerifyStatus("WARNING: Decrypted record fields do not match local metadata.");
      }
    } catch (err: any) {
      setVerifyOk(false);
      setVerifyStatus(`Verification Failed: ${err.message}`);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Credential File</Text>
          {activeTab === "Details" && !isEditing ? (
            <TouchableOpacity onPress={handleStartEdit}>
              <Text style={[styles.actionLink, { color: theme.accent }]}>Edit</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 50 }} />
          )}
        </View>

        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === "Details" ? { backgroundColor: theme.primary } : null]}
            onPress={() => setActiveTab("Details")}
          >
            <Text style={[styles.tabText, { color: activeTab === "Details" ? "#FFF" : theme.textMuted }]}>
              Details
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === "Security" ? { backgroundColor: theme.primary } : null]}
            onPress={() => setActiveTab("Security")}
          >
            <Text style={[styles.tabText, { color: activeTab === "Security" ? "#FFF" : theme.textMuted }]}>
              Web3 Integrity
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === "Details" ? (
          isEditing ? (
            <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Title *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
                value={editWebsite}
                onChangeText={setEditWebsite}
              />

              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Website URL</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
                autoCapitalize="none"
                value={editUrl}
                onChangeText={setEditUrl}
              />

              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Username / Email *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
                autoCapitalize="none"
                value={editUsername}
                onChangeText={setEditUsername}
              />

              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Password *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
                secureTextEntry
                value={editPassword}
                onChangeText={setEditPassword}
              />

              <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Notes</Text>
              <TextInput
                style={[
                  styles.input,
                  styles.textArea,
                  { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
                ]}
                multiline
                value={editNotes}
                onChangeText={setEditNotes}
              />

              <View style={styles.editActions}>
                <TouchableOpacity
                  style={[styles.btnVerify, { backgroundColor: theme.textMuted, flex: 1 }]}
                  onPress={() => setIsEditing(false)}
                  disabled={saving}
                >
                  <Text style={styles.btnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btnVerify, { backgroundColor: theme.primary, flex: 1 }]}
                  onPress={handleSaveEdit}
                  disabled={saving}
                >
                  {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnText}>Save</Text>}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
              <View style={styles.logoRow}>
                <View style={styles.logoPlaceholder}>
                  <Text style={[styles.logoLetter, { color: theme.text }]}>
                    {item.websiteName ? item.websiteName.charAt(0).toUpperCase() : "🔑"}
                  </Text>
                </View>
                <View>
                  <Text style={[styles.titleText, { color: theme.text }]}>{item.websiteName}</Text>
                  <Text style={[styles.categoryBadge, { color: theme.accent }]}>{item.category}</Text>
                </View>
              </View>

              <View style={styles.detailRow}>
                <View>
                  <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Username / Email</Text>
                  <Text style={[styles.rowVal, { color: theme.text }]}>{item.username}</Text>
                </View>
                <TouchableOpacity onPress={() => handleCopy(item.username, "Username", false)}>
                  <Text style={[styles.actionLink, { color: theme.primary }]}>Copy</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.detailRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Password</Text>
                  {revealPassword && decryptedFields ? (
                    <Text style={[styles.rowVal, { color: theme.accent }]}>{decryptedFields.password}</Text>
                  ) : (
                    <Text style={[styles.rowVal, { color: theme.text }]}>••••••••••••••••</Text>
                  )}
                </View>
                <View style={{ flexDirection: "row", gap: 16 }}>
                  {!revealPassword ? (
                    <TouchableOpacity onPress={handleDecrypt}>
                      <Text style={[styles.actionLink, { color: theme.primary }]}>Reveal</Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      <TouchableOpacity onPress={() => handleCopy(decryptedFields.password, "Password", true)}>
                        <Text style={[styles.actionLink, { color: theme.primary }]}>Copy</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setRevealPassword(false)}>
                        <Text style={[styles.actionLink, { color: theme.textMuted }]}>Hide</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </View>

              {revealPassword && decryptedFields?.websiteUrl ? (
                <View style={styles.detailRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowLabel, { color: theme.textMuted }]}>URL / Link</Text>
                    <Text style={[styles.rowVal, { color: theme.text }]}>{decryptedFields.websiteUrl}</Text>
                  </View>
                  <TouchableOpacity onPress={() => handleCopy(decryptedFields.websiteUrl, "URL", false)}>
                    <Text style={[styles.actionLink, { color: theme.primary }]}>Copy</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {revealPassword && decryptedFields?.notes ? (
                <View style={[styles.notesBox, { borderColor: theme.cardBorder }]}>
                  <Text style={[styles.rowLabel, { color: theme.textMuted }]}>Encrypted Notes</Text>
                  <Text style={[styles.notesText, { color: theme.text }]}>{decryptedFields.notes}</Text>
                </View>
              ) : null}

              <View style={styles.metaBox}>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                  Registry Pointer Index: {item.blockchainIndex}
                </Text>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]} numberOfLines={1}>
                  IPFS Hash Pointer: {item.ipfsHash}
                </Text>
                <Text style={[styles.metaLabel, { color: theme.textMuted }]}>
                  Last Updated: {new Date(item.updatedAt).toLocaleString()}
                </Text>
              </View>
            </View>
          )
        ) : (
          <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.sectionHeader, { color: theme.text }]}>Registry & Payload Integrity</Text>
            <Text style={[styles.sectionDesc, { color: theme.textMuted }]}>
              Fetches the encrypted record from the server, checks SHA-256 parity against your local copy, confirms the (simulated) registry pointer, and verifies HMAC-SHA256 authenticated decryption.
            </Text>

            <View style={[styles.cryptoBox, { borderColor: theme.cardBorder }]}>
              <Text style={[styles.auditLabel, { color: theme.textMuted }]}>Contract Address:</Text>
              <Text style={[styles.auditVal, { color: theme.text }]} numberOfLines={1}>
                {CONTRACT_ADDRESS}
              </Text>

              <Text style={[styles.auditLabel, { color: theme.textMuted, marginTop: 8 }]}>
                IPFS CID Pointer:
              </Text>
              <Text style={[styles.auditVal, { color: theme.accent }]} numberOfLines={1}>
                ipfs://{item.ipfsHash}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.btnVerify, { backgroundColor: theme.primary }]}
              onPress={verifyIntegrity}
              disabled={verifying}
            >
              {verifying ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.btnText}>Verify Decentralized Crypt</Text>
              )}
            </TouchableOpacity>

            {verifyStatus.length > 0 && (
              <View
                style={[
                  styles.statusBox,
                  {
                    backgroundColor:
                      verifyOk === false ? "rgba(239, 68, 68, 0.1)" : "rgba(34, 197, 94, 0.1)",
                    borderColor:
                      verifyOk === false ? "rgba(239, 68, 68, 0.3)" : "rgba(34, 197, 94, 0.3)",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    { color: verifyOk === false ? theme.danger : theme.success },
                  ]}
                >
                  {verifyStatus}
                </Text>
              </View>
            )}
          </View>
        )}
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
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "rgba(148, 163, 184, 0.12)",
    borderRadius: layout.borderRadius.medium,
    padding: 4,
    marginBottom: layout.spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: layout.borderRadius.medium - 2,
  },
  tabText: { fontSize: 14, fontWeight: "700" },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.lg,
  },
  input: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium - 4,
    padding: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  textArea: { height: 80, textAlignVertical: "top" },
  editActions: { flexDirection: "row", gap: 12, marginTop: 8 },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    borderBottomColor: "rgba(148, 163, 184, 0.15)",
    borderBottomWidth: 1,
    paddingBottom: layout.spacing.md,
    marginBottom: layout.spacing.md,
  },
  logoPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: layout.borderRadius.medium - 4,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: { fontSize: 22, fontWeight: "800" },
  titleText: { fontSize: 20, fontWeight: "800" },
  categoryBadge: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", marginTop: 4 },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    borderBottomWidth: 1,
    paddingVertical: 14,
  },
  rowLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", marginBottom: 4 },
  rowVal: { fontSize: 16, fontWeight: "600" },
  actionLink: { fontSize: 15, fontWeight: "700" },
  notesBox: {
    backgroundColor: "rgba(148, 163, 184, 0.08)",
    borderRadius: layout.borderRadius.medium - 4,
    padding: layout.spacing.md,
    marginTop: layout.spacing.md,
    borderWidth: 1,
  },
  notesText: { fontSize: 14, lineHeight: 20 },
  metaBox: {
    marginTop: layout.spacing.xl,
    paddingTop: layout.spacing.md,
    borderTopColor: "rgba(148, 163, 184, 0.15)",
    borderTopWidth: 1,
    gap: 4,
  },
  metaLabel: { fontSize: 11 },
  sectionHeader: { fontSize: 18, fontWeight: "800", marginBottom: 6 },
  sectionDesc: { fontSize: 13, lineHeight: 20, marginBottom: layout.spacing.md },
  cryptoBox: {
    backgroundColor: "rgba(15, 23, 42, 0.25)",
    padding: layout.spacing.md,
    borderRadius: layout.borderRadius.medium - 4,
    borderWidth: 1,
    marginBottom: layout.spacing.lg,
  },
  auditLabel: { fontSize: 11, fontWeight: "700" },
  auditVal: { fontSize: 13, marginTop: 2 },
  btnVerify: {
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
  },
  btnText: { color: "#FFF", fontSize: 15, fontWeight: "700" },
  statusBox: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium - 4,
    padding: layout.spacing.md,
    marginTop: layout.spacing.md,
  },
  statusText: { fontSize: 13, fontWeight: "600", lineHeight: 18, textAlign: "center" },
});
