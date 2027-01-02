import React, { useState, useEffect } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  SafeAreaView,
  FlatList,
  ActivityIndicator,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { CONTRACT_ADDRESS, IS_SIMULATED_BLOCKCHAIN } from "../services/ethersService";
import api from "../services/apiService";

interface BlockchainScreenProps {
  onBack: () => void;
}

export const BlockchainScreen: React.FC<BlockchainScreenProps> = ({ onBack }) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    fetchTxHistory();
  }, []);

  const fetchTxHistory = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await api.get("/transactions/history");
      setHistory(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setHistory([]);
      setErrorMsg(err.response?.data?.message || err.message || "Failed to load transaction history.");
    } finally {
      setLoading(false);
    }
  };

  const handleTxPress = (tx: any) => {
    Alert.alert(
      "Transaction Audit Record",
      `Transaction Hash: ${tx.txHash}\n\nIPFS CID: ${tx.ipfsHash}\n\nGas Used: ${tx.gasUsed}\n\nBlock Number: #${tx.blockNumber}\n\nNetwork: ${tx.network || "Local Simulation"}`,
      [{ text: "OK" }]
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={[styles.backBtn, { color: theme.textMuted }]}>◀ Back</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Blockchain Registry</Text>
        <TouchableOpacity onPress={fetchTxHistory} disabled={loading}>
          <Text style={[styles.backBtn, { color: theme.accent }]}>🔄</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={history}
        keyExtractor={(item) => item._id || item.txHash}
        contentContainerStyle={styles.scrollContent}
        ListHeaderComponent={
          <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Smart Contract Registry</Text>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>Contract Address:</Text>
              <Text style={[styles.metaVal, { color: theme.text }]} numberOfLines={1}>
                {CONTRACT_ADDRESS}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>Mode:</Text>
              <Text style={[styles.metaVal, { color: IS_SIMULATED_BLOCKCHAIN ? theme.warning : theme.success }]}>
                {IS_SIMULATED_BLOCKCHAIN ? "Local Simulation" : "Connected"}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.textMuted }]}>Linked Wallet:</Text>
              <Text style={[styles.metaVal, { color: theme.accent }]} numberOfLines={1}>
                {user?.walletAddress || "None Linked"}
              </Text>
            </View>

            {loading && <ActivityIndicator color={theme.accent} style={{ marginTop: 12 }} />}

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={[styles.errorText, { color: theme.danger }]}>{errorMsg}</Text>
                <TouchableOpacity onPress={fetchTxHistory}>
                  <Text style={[styles.retryText, { color: theme.accent }]}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.card, styles.txCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}
            onPress={() => handleTxPress(item)}
          >
            <View style={styles.txRowHeader}>
              <Text style={[styles.txAction, { color: theme.accent }]}>{item.actionType}</Text>
              <Text style={[styles.txBlock, { color: theme.textMuted }]}>Block #{item.blockNumber}</Text>
            </View>
            <Text style={[styles.txHash, { color: theme.text }]} numberOfLines={1}>
              Tx: {item.txHash}
            </Text>
            <View style={styles.txFooter}>
              <Text style={[styles.txGas, { color: theme.textMuted }]}>Gas Used: {item.gasUsed}</Text>
              <Text style={[styles.txDate, { color: theme.textMuted }]}>
                {new Date(item.createdAt).toLocaleDateString()}
              </Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          !loading && !errorMsg ? (
            <View style={styles.emptyContainer}>
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                No transaction records recorded yet.
              </Text>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: layout.spacing.lg, paddingBottom: 80 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: layout.spacing.lg,
    paddingVertical: layout.spacing.md,
  },
  backBtn: { fontSize: 16, fontWeight: "700" },
  headerTitle: { fontSize: 18, fontWeight: "800" },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.lg,
    marginBottom: layout.spacing.lg,
  },
  cardTitle: { fontSize: 16, fontWeight: "800", marginBottom: layout.spacing.md },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomColor: "rgba(148, 163, 184, 0.12)",
    borderBottomWidth: 1,
  },
  metaLabel: { fontSize: 13 },
  metaVal: { fontSize: 13, fontWeight: "700", maxWidth: "55%" },
  errorBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    alignItems: "center",
    gap: 6,
  },
  errorText: { fontSize: 12, textAlign: "center" },
  retryText: { fontSize: 13, fontWeight: "700" },
  txCard: { padding: layout.spacing.md, marginBottom: layout.spacing.sm },
  txRowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  txAction: { fontSize: 14, fontWeight: "800" },
  txBlock: { fontSize: 12, fontWeight: "700" },
  txHash: { fontSize: 12, marginVertical: 4 },
  txFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  txGas: { fontSize: 11 },
  txDate: { fontSize: 11 },
  emptyContainer: { alignItems: "center", paddingVertical: layout.spacing.xl },
  emptyText: { fontSize: 14, fontWeight: "600" },
});
