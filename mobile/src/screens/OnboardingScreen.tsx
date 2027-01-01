import React, { useState } from "react";
import { StyleSheet, Text, View, TouchableOpacity, SafeAreaView } from "react-native";
import { useSelector } from "react-redux";
import { RootState } from "../redux/store";
import { getThemeColors, layout } from "../theme/theme";

interface OnboardingScreenProps {
  onComplete: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const theme = getThemeColors(themeMode);
  const [activeSlide, setActiveSlide] = useState(0);

  const slides = [
    {
      title: "Welcome to VaultChain",
      subtitle: "Zero-knowledge encrypted password vault.",
      desc: "VaultChain derives your encryption key locally on your device using PBKDF2-HMAC-SHA256. Your master password is never sent to our servers.",
      icon: "🔒",
    },
    {
      title: "Authenticated Encryption",
      subtitle: "AES-256-CBC with HMAC-SHA256 verification.",
      desc: "Credentials are encrypted locally with random IVs and authenticated with Encrypt-then-MAC before leaving your device.",
      icon: "🛡️",
    },
    {
      title: "Blockchain-Ready Registry",
      subtitle: "On-chain pointer architecture (local sim in dev).",
      desc: "Encrypted payload CIDs map to the VaultChain smart contract registry. Live IPFS/Ethereum signing activates once network keys are configured.",
      icon: "🌐",
    },
  ];

  const handleNext = () => {
    if (activeSlide < slides.length - 1) {
      setActiveSlide(activeSlide + 1);
    } else {
      onComplete();
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.indicatorContainer}>
        {slides.map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.indicator,
              idx === activeSlide ? { backgroundColor: theme.primary, width: 36 } : null,
            ]}
          />
        ))}
      </View>

      <View
        style={[
          styles.slideCard,
          { backgroundColor: theme.cardBg, borderColor: theme.cardBorder },
        ]}
      >
        <Text style={styles.icon}>{slides[activeSlide].icon}</Text>
        <Text style={[styles.title, { color: theme.text }]}>{slides[activeSlide].title}</Text>
        <Text style={[styles.subtitle, { color: theme.accent }]}>{slides[activeSlide].subtitle}</Text>
        <Text style={[styles.desc, { color: theme.textMuted }]}>{slides[activeSlide].desc}</Text>
      </View>

      <View style={styles.controlContainer}>
        {activeSlide > 0 ? (
          <TouchableOpacity
            style={styles.skipBtn}
            onPress={() => setActiveSlide(activeSlide - 1)}
          >
            <Text style={[styles.skipText, { color: theme.textMuted }]}>Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 60 }} />
        )}

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          onPress={handleNext}
        >
          <Text style={styles.btnText}>
            {activeSlide === slides.length - 1 ? "Get Started" : "Continue"}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    padding: layout.spacing.lg,
  },
  indicatorContainer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: layout.spacing.lg,
    gap: 8,
  },
  indicator: {
    width: 24,
    height: 4,
    backgroundColor: "rgba(148, 163, 184, 0.35)",
    borderRadius: 2,
  },
  slideCard: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.xl,
    marginHorizontal: layout.spacing.md,
    alignItems: "center",
  },
  icon: {
    fontSize: 72,
    marginBottom: layout.spacing.lg,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: layout.spacing.sm,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: layout.spacing.md,
  },
  desc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
  },
  controlContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: layout.spacing.md,
    marginBottom: layout.spacing.lg,
  },
  skipBtn: {
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  skipText: {
    fontSize: 16,
    fontWeight: "600",
  },
  primaryBtn: {
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: layout.borderRadius.medium,
  },
  btnText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "700",
  },
});
