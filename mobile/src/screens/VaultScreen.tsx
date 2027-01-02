import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
} from "react-native";
import { Alert } from "../utils/alert";
import { useSelector, useDispatch } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";
import { deleteVaultItem, toggleFavorite, VaultItem } from "../redux/vaultSlice";
import { deleteRecordOnChain } from "../services/ethersService";
import api from "../services/apiService";
import { removeItem, saveItems } from "../services/vaultService";

interface VaultScreenProps {
  onSelectItem: (item: VaultItem) => void;
  onNavigate: (screenName: string) => void;
}

export const VaultScreen: React.FC<VaultScreenProps> = ({
  onSelectItem,
  onNavigate,
}) => {
  const dispatch = useDispatch();
  const items = useSelector((state: RootState) => state.vault.items);
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [isGridView, setIsGridView] = useState(false);

  const categories = ["All", "Logins", "Cards", "Secure Notes"];

  const filteredItems = items.filter((item) => {
    const query = search.toLowerCase();
    const matchesSearch =
      item.websiteName.toLowerCase().includes(query) ||
      item.username.toLowerCase().includes(query);

    const matchesCategory =
      selectedCategory === "All" ||
      item.category.toLowerCase() === selectedCategory.toLowerCase();

    return matchesSearch && matchesCategory;
  });

  const handleFavorite = async (item: VaultItem) => {
    dispatch(toggleFavorite(item.id));
    try {
      await saveItems([{ ...item, isFavorite: !item.isFavorite }]);
    } catch (err: any) {
      dispatch(toggleFavorite(item.id));
      Alert.alert("Error", err.message);
    }
  };

  const handleDelete = (item: VaultItem) => {
    Alert.alert(
      "Confirm Removal",
      `Permanently delete ${item.websiteName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Record",
          style: "destructive",
          onPress: async () => {
            try {
              await removeItem(item.id);
              const receipt = await deleteRecordOnChain(item.blockchainIndex);
              dispatch(deleteVaultItem(item.id));

              try {
                await api.post("/transactions/log", {
                  txHash: receipt.txHash,
                  ipfsHash: item.ipfsHash,
                  actionType: "DELETE",
                  gasUsed: receipt.gasUsed,
                  blockNumber: receipt.blockNumber,
                });
              } catch (syncErr: any) {
                console.warn("Failed to sync delete audit log:", syncErr.message);
              }

              Alert.alert("Success", "Password deleted.");
            } catch (err: any) {
              Alert.alert("Deletion Failed", err.message);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: VaultItem }) => (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
        isGridView ? styles.gridCard : styles.listCard,
      ]}
    >
      <TouchableOpacity style={styles.cardMain} onPress={() => onSelectItem(item)}>
        <View style={styles.cardHeader}>
          <View style={styles.logoPlaceholder}>
            <Text style={[styles.logoLetter, { color: theme.text }]}>
              {item.websiteName ? item.websiteName.charAt(0).toUpperCase() : "🔑"}
            </Text>
          </View>
          <TouchableOpacity onPress={() => handleFavorite(item)}>
            <Text style={[styles.favoriteIcon, { color: theme.warning }]}>
              {item.isFavorite ? "⭐️" : "☆"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardBody}>
          <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
            {item.websiteName}
          </Text>
          <Text style={[styles.cardUser, { color: theme.textMuted }]} numberOfLines={1}>
            {item.username}
          </Text>
        </View>
      </TouchableOpacity>

      <View style={styles.cardFooter}>
        <Text style={[styles.categoryBadge, { color: theme.accent }]}>{item.category}</Text>
        <TouchableOpacity onPress={() => handleDelete(item)}>
          <Text style={styles.deleteBtn}>🗑️</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.searchHeader}>
        <TextInput
          style={[
            styles.searchInput,
            { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
          ]}
          placeholder="Search credential vault..."
          placeholderTextColor={theme.textMuted}
          value={search}
          onChangeText={setSearch}
        />
        <TouchableOpacity
          style={[styles.toggleViewBtn, { borderColor: theme.cardBorder }]}
          onPress={() => setIsGridView(!isGridView)}
        >
          <Text style={{ fontSize: 18 }}>{isGridView ? "📊" : "📱"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.categoriesContainer}>
        {categories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <TouchableOpacity
              key={cat}
              style={[styles.categoryTab, active ? { backgroundColor: theme.primary } : null]}
              onPress={() => setSelectedCategory(cat)}
            >
              <Text style={[styles.categoryTabText, { color: active ? "#FFF" : theme.textMuted }]}>
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        numColumns={isGridView ? 2 : 1}
        key={isGridView ? "g" : "l"}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No credentials match your query.
            </Text>
            <TouchableOpacity
              style={[styles.emptyAddBtn, { backgroundColor: theme.primary }]}
              onPress={() => onNavigate("AddPassword")}
            >
              <Text style={styles.emptyAddBtnText}>Add Credentials</Text>
            </TouchableOpacity>
          </View>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchHeader: {
    flexDirection: "row",
    paddingHorizontal: layout.spacing.lg,
    paddingTop: layout.spacing.md,
    gap: 12,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium,
    padding: 14,
    fontSize: 16,
  },
  toggleViewBtn: {
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    padding: 14,
    borderRadius: layout.borderRadius.medium,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  categoriesContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: layout.spacing.lg,
    marginVertical: layout.spacing.md,
    gap: 8,
  },
  categoryTab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: layout.borderRadius.round,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
  },
  categoryTabText: {
    fontSize: 13,
    fontWeight: "700",
  },
  listContent: {
    paddingHorizontal: layout.spacing.lg,
    paddingBottom: 96,
  },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.md,
    marginBottom: layout.spacing.md,
  },
  listCard: {
    width: "100%",
  },
  gridCard: {
    width: "48%",
    marginHorizontal: "1%",
  },
  cardMain: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logoPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: layout.borderRadius.medium - 4,
    backgroundColor: "rgba(148, 163, 184, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: {
    fontSize: 16,
    fontWeight: "800",
  },
  favoriteIcon: {
    fontSize: 18,
  },
  cardBody: {
    marginVertical: layout.spacing.sm,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  cardUser: {
    fontSize: 13,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopColor: "rgba(148, 163, 184, 0.15)",
    borderTopWidth: 1,
    paddingTop: 8,
    marginTop: 4,
  },
  categoryBadge: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  deleteBtn: {
    fontSize: 16,
  },
  emptyContainer: {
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
});
