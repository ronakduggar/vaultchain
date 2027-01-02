import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Modal,
  ActivityIndicator,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { addVaultItem } from "../redux/vaultSlice";
import { encryptLocal, getRandomBytesHex } from "../utils/encryption";
import { uploadToIPFS } from "../services/ipfsService";
import { storeRecordOnChain, TransactionReceipt } from "../services/ethersService";
import api from "../services/apiService";
import { saveItems } from "../services/vaultService";

interface AddPasswordScreenProps {
  onBack: () => void;
}

export const AddPasswordScreen: React.FC<AddPasswordScreenProps> = ({ onBack }) => {
  const dispatch = useDispatch();
  const masterKeyHex = useSelector((state: RootState) => state.auth.masterKeyHex);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [websiteName, setWebsiteName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState("Logins");
  const [tags, setTags] = useState("");

  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState("");
  const [receipt, setReceipt] = useState<(TransactionReceipt & { ipfsHash: string }) | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const categories = ["Logins", "Cards", "Secure Notes"];

  const handleSave = async () => {
    const trimmedSite = websiteName.trim();
    const trimmedUser = username.trim();

    if (!trimmedSite || !trimmedUser || !password) {
      Alert.alert("Error", "Please fill out required fields (Title, Username, Password).");
      return;
    }

    if (!masterKeyHex) {
      Alert.alert("Security Error", "Master session key is missing. Please re-authenticate.");
      return;
    }

    setLoading(true);
    try {
      setLoadingPhase("Encrypting payload locally with AES-256-CBC + HMAC-SHA256...");
      const parsedTags = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const secretPayload = JSON.stringify({
        websiteName: trimmedSite,
        websiteUrl: websiteUrl.trim(),
        username: trimmedUser,
        password,
        notes,
        category,
        tags: parsedTags,
        timestamp: Date.now(),
      });

      const encryptedJson = encryptLocal(secretPayload, masterKeyHex);

      setLoadingPhase("Uploading encrypted payload...");
      const ipfsCid = await uploadToIPFS(encryptedJson);

      setLoadingPhase("Recording CID pointer in registry...");
      const encryptedMetadata = encryptLocal(
        JSON.stringify({ title: trimmedSite }),
        masterKeyHex
      );

      const txReceipt = await storeRecordOnChain(ipfsCid, encryptedMetadata);

      const newItem = {
        id: getRandomBytesHex(8),
        ipfsHash: ipfsCid,
        blockchainIndex: txReceipt.blockchainIndex,
        encryptedData: encryptedJson,
        websiteName: trimmedSite,
        username: trimmedUser,
        category,
        isFavorite: false,
        updatedAt: Date.now(),
      };

      // Persist first: if this fails the user sees an error and keeps the form
      setLoadingPhase("Saving encrypted record...");
      await saveItems([newItem]);
      dispatch(addVaultItem(newItem));

      setLoadingPhase("Synchronizing transaction audit log...");
      try {
        await api.post("/transactions/log", {
          txHash: txReceipt.txHash,
          ipfsHash: ipfsCid,
          actionType: "STORE",
          gasUsed: txReceipt.gasUsed,
          blockNumber: txReceipt.blockNumber,
        });
      } catch (syncErr: any) {
        console.warn("Failed to sync audit log:", syncErr.message);
      }

      setPassword("");
      setReceipt({ ...txReceipt, ipfsHash: ipfsCid });
      setShowReceiptModal(true);
    } catch (err: any) {
      Alert.alert("Save Failed", err.response?.data?.message || err.message || "Could not save the credential.");
    } finally {
      setLoading(false);
      setLoadingPhase("");
    }
  };

  const handleCloseModal = () => {
    setShowReceiptModal(false);
    onBack();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack}>
            <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: theme.text }]}>New Credential</Text>
          <View style={{ width: 50 }} />
        </View>

        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Credential Type</Text>
          <View style={styles.catContainer}>
            {categories.map((cat) => {
              const active = category === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.catTab, active ? { backgroundColor: theme.primary } : null]}
                  onPress={() => setCategory(cat)}
                >
                  <Text style={[styles.catTabText, { color: active ? "#FFF" : theme.textMuted }]}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Title *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
            placeholder="e.g. Google Account, Binance"
            placeholderTextColor={theme.textMuted}
            value={websiteName}
            onChangeText={setWebsiteName}
          />

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Website URL</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
            placeholder="https://accounts.google.com"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            value={websiteUrl}
            onChangeText={setWebsiteUrl}
          />

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Username / Email *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
            placeholder="Username or email address"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            value={username}
            onChangeText={setUsername}
          />

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Password *</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
            placeholder="Master password protected secret"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Notes</Text>
          <TextInput
            style={[
              styles.input,
              styles.textArea,
              { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
            ]}
            placeholder="Additional details (encrypted)"
            placeholderTextColor={theme.textMuted}
            multiline
            numberOfLines={4}
            value={notes}
            onChangeText={setNotes}
          />

          <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Tags (comma separated)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text }]}
            placeholder="finance, personal, work"
            placeholderTextColor={theme.textMuted}
            value={tags}
            onChangeText={setTags}
          />

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator color={theme.accent} size="large" />
              <Text style={[styles.loadingPhase, { color: theme.accent }]}>{loadingPhase}</Text>
            </View>
          ) : (
            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.primary }]} onPress={handleSave}>
              <Text style={styles.btnText}>Encrypt & Save to Registry</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      <Modal visible={showReceiptModal} animationType="slide" transparent>
        <View style={styles.modalBg}>
          <View style={[styles.modalContent, { backgroundColor: themeMode === "light" ? "#FFF" : "#1E293B" }]}>
            <Text style={styles.modalIcon}>⛓️</Text>
            <Text style={[styles.modalHeader, { color: theme.text }]}>
              {receipt?.isSimulated ? "Local Simulation Receipt" : "Decentralized Store Receipt"}
            </Text>
            <Text style={[styles.modalSub, { color: theme.textMuted }]}>
              {receipt?.isSimulated
                ? "Encrypted and saved to your account. The blockchain receipt is simulated (nothing is broadcast on-chain)."
                : "Immutable block payload written successfully."}
            </Text>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>Registry Index</Text>
              <Text style={[styles.receiptVal, { color: theme.text }]}>#{receipt?.blockchainIndex}</Text>
            </View>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>Transaction Hash</Text>
              <Text style={[styles.receiptVal, { color: theme.text }]} numberOfLines={1} ellipsizeMode="middle">
                {receipt?.txHash}
              </Text>
            </View>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>IPFS Content ID (CID)</Text>
              <Text style={[styles.receiptVal, { color: theme.accent }]} numberOfLines={1} ellipsizeMode="middle">
                {receipt?.ipfsHash}
              </Text>
            </View>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>Est. Gas Used</Text>
              <Text style={[styles.receiptVal, { color: theme.text }]}>{receipt?.gasUsed} gas</Text>
            </View>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>Block Number</Text>
              <Text style={[styles.receiptVal, { color: theme.text }]}>#{receipt?.blockNumber}</Text>
            </View>

            <View style={styles.receiptLine}>
              <Text style={[styles.receiptLabel, { color: theme.textMuted }]}>Network</Text>
              <Text style={[styles.receiptVal, { color: theme.text }]} numberOfLines={1}>
                {receipt?.network}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.modalCloseBtn, { backgroundColor: theme.success }]}
              onPress={handleCloseModal}
            >
              <Text style={styles.modalCloseBtnText}>Acknowledge Registry</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    marginBottom: 6,
    marginTop: layout.spacing.sm,
  },
  catContainer: {
    flexDirection: "row",
    gap: 8,
    marginBottom: layout.spacing.sm,
  },
  catTab: {
    flex: 1,
    paddingVertical: 10,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    alignItems: "center",
    borderRadius: layout.borderRadius.medium - 4,
  },
  catTabText: { fontSize: 13, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium - 4,
    padding: 14,
    fontSize: 15,
  },
  textArea: { height: 80, textAlignVertical: "top" },
  btn: {
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.lg,
  },
  btnText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  loadingContainer: {
    alignItems: "center",
    padding: layout.spacing.lg,
    marginTop: layout.spacing.sm,
  },
  loadingPhase: {
    fontSize: 13,
    fontWeight: "600",
    marginTop: 12,
    textAlign: "center",
  },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.85)",
    justifyContent: "center",
    alignItems: "center",
    padding: layout.spacing.lg,
  },
  modalContent: {
    borderColor: "rgba(148, 163, 184, 0.25)",
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.xl,
    width: "100%",
    alignItems: "center",
  },
  modalIcon: { fontSize: 48, marginBottom: layout.spacing.sm },
  modalHeader: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  modalSub: { fontSize: 12, marginTop: 4, marginBottom: layout.spacing.lg, textAlign: "center" },
  receiptLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    borderBottomColor: "rgba(148, 163, 184, 0.15)",
    borderBottomWidth: 1,
    paddingVertical: 12,
  },
  receiptLabel: { fontSize: 13, fontWeight: "600" },
  receiptVal: { fontSize: 13, fontWeight: "700", maxWidth: "55%" },
  modalCloseBtn: {
    width: "100%",
    padding: 16,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.xl,
  },
  modalCloseBtnText: { color: "#FFF", fontSize: 15, fontWeight: "800" },
});
