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
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../redux/store";
import {
  setCredentials,
  setSessionKey,
  unlockVault,
  logout,
} from "../redux/authSlice";
import { clearVault } from "../redux/vaultSlice";
import { getThemeColors, layout } from "../theme/theme";
import {
  deriveMasterKey,
  deriveLoginHash,
  generateSaltHex,
} from "../utils/encryption";
import api from "../services/apiService";
import { resetSimulatedChain } from "../services/ethersService";
import { resetSimulatedIPFS } from "../services/ipfsService";

interface AuthScreenProps {
  unlockMode?: boolean;
  onResetNavigation?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  unlockMode = false,
  onResetNavigation,
}) => {
  const dispatch = useDispatch();
  const themeMode = useSelector((state: RootState) => state.theme.mode);
  const currentUser = useSelector((state: RootState) => state.auth.user);
  const theme = getThemeColors(themeMode);

  const [isLogin, setIsLogin] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [resetStep, setResetStep] = useState<"off" | "request" | "confirm">("off");
  const [resetCode, setResetCode] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Key derivation is slow and synchronous: let the spinner paint first
  const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 50));

  const getPasswordStrength = () => {
    if (password.length === 0) return { label: "", color: theme.textMuted, score: 0 };
    let score = 0;
    if (password.length >= 8) score++;
    if (password.length >= 12) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    switch (score) {
      case 1:
      case 2:
        return { label: "Weak", color: theme.danger, score: 25 };
      case 3:
      case 4:
        return { label: "Fair", color: theme.warning, score: 65 };
      case 5:
        return { label: "Strong", color: theme.success, score: 100 };
      default:
        return { label: "Very Weak", color: theme.danger, score: 10 };
    }
  };

  const handleUnlock = async () => {
    const targetEmail = currentUser?.email;
    if (!targetEmail || !password) {
      Alert.alert("Error", "Enter your master password to unlock.");
      return;
    }

    setLoading(true);
    try {
      const saltRes = await api.get(`/auth/salt?email=${encodeURIComponent(targetEmail)}`);
      const { salt } = saltRes.data;
      await nextFrame();
      const key = deriveMasterKey(password, salt);
      const loginHash = deriveLoginHash(key);

      await api.post("/auth/login", { email: targetEmail, loginHash });
      setPassword("");
      dispatch(unlockVault(key));
    } catch (err: any) {
      const errMsg = err.response?.data?.message || err.message || "Unlock failed";
      Alert.alert("Unlock Failed", errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleFullSignOut = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // best-effort server revocation
    }
    resetSimulatedChain();
    resetSimulatedIPFS();
    dispatch(clearVault());
    dispatch(logout());
    onResetNavigation?.();
  };

  const handleAuth = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (!trimmedEmail || !password || (!isLogin && !trimmedName)) {
      Alert.alert("Error", "Please fill in all fields");
      return;
    }
    if (!isLogin && password.length < 8) {
      Alert.alert("Error", "Master password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      if (isLogin) {
        const saltRes = await api.get(`/auth/salt?email=${encodeURIComponent(trimmedEmail)}`);
        const { salt } = saltRes.data;
        await nextFrame();

        const key = deriveMasterKey(password, salt);
        const loginHash = deriveLoginHash(key);

        const loginRes = await api.post("/auth/login", {
          email: trimmedEmail,
          loginHash,
        });

        const { token, user } = loginRes.data;
        setPassword("");
        dispatch(setCredentials({ token, user }));
        dispatch(setSessionKey(key));
      } else {
        await nextFrame();
        const salt = generateSaltHex(16);
        const key = deriveMasterKey(password, salt);
        const loginHash = deriveLoginHash(key);

        const regRes = await api.post("/auth/register", {
          name: trimmedName,
          email: trimmedEmail,
          loginHash,
          salt,
        });

        const { token, user } = regRes.data;
        setPassword("");
        dispatch(setCredentials({ token, user }));
        dispatch(setSessionKey(key));
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.message || err.message || "Request failed";
      Alert.alert("Authentication Failed", errMsg);
    } finally {
      setLoading(false);
    }
  };

  const errorText = (err: any, fallback: string) =>
    err.response?.data?.message || err.message || fallback;

  const handleRequestReset = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      Alert.alert("Error", "Enter your email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await api.post("/auth/forgot-password", { email: trimmedEmail });
      // resetToken is only returned by a development server without email configured
      setResetCode(res.data.resetToken || "");
      setPassword("");
      setConfirmPassword("");
      setResetStep("confirm");
      Alert.alert("Check your email", res.data.message);
    } catch (err: any) {
      Alert.alert("Request Failed", errorText(err, "Could not request a reset code"));
    } finally {
      setLoading(false);
    }
  };

  const performReset = async () => {
    setLoading(true);
    try {
      await nextFrame();
      const salt = generateSaltHex(16);
      const loginHash = deriveLoginHash(deriveMasterKey(password, salt));
      await api.post("/auth/reset-password", {
        email: email.trim().toLowerCase(),
        token: resetCode.trim(),
        loginHash,
        salt,
      });
      setPassword("");
      setConfirmPassword("");
      setResetCode("");
      setResetStep("off");
      setIsLogin(true);
      Alert.alert("Password Reset", "You can now log in with your new master password.");
    } catch (err: any) {
      Alert.alert("Reset Failed", errorText(err, "Could not reset the password"));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = () => {
    if (!resetCode.trim()) {
      Alert.alert("Error", "Enter the reset code from your email.");
      return;
    }
    if (password.length < 8 || password !== confirmPassword) {
      Alert.alert("Error", "The new password needs at least 8 characters and both fields must match.");
      return;
    }
    Alert.alert(
      "Saved passwords will be lost",
      "Your vault is encrypted with your old master password. After a reset, existing entries cannot be decrypted. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Reset anyway", style: "destructive", onPress: performReset },
      ]
    );
  };

  if (unlockMode) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.headerText, { color: theme.text }]}>Vault Locked</Text>
            <Text style={[styles.subText, { color: theme.textMuted }]}>
              Enter the master password for {currentUser?.email} to decrypt your session.
            </Text>

            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="Master Password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            <TouchableOpacity style={[styles.btn, { backgroundColor: theme.primary }]} onPress={handleUnlock} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnText}>Unlock Vault</Text>}
            </TouchableOpacity>

            <TouchableOpacity style={styles.skipLink} onPress={handleFullSignOut}>
              <Text style={[styles.skipLinkText, { color: theme.textMuted }]}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (resetStep !== "off") {
    const confirming = resetStep === "confirm";
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
            <Text style={[styles.headerText, { color: theme.text }]}>Forgot Password</Text>
            <Text style={[styles.subText, { color: theme.textMuted }]}>
              Nobody can recover your master password. A reset gives you access to the account again, but
              previously saved entries cannot be decrypted.
            </Text>

            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="Email Address"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />

            {confirming && (
              <>
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="Reset code from email"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              value={resetCode}
              onChangeText={setResetCode}
            />
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="New Master Password"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="Confirm New Password"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
              </>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.primary }]}
              onPress={confirming ? handleConfirmReset : handleRequestReset}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.btnText}>{confirming ? "Reset Password" : "Send Reset Code"}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.skipLink}
              onPress={() => {
                setPassword("");
                setResetStep("off");
              }}
            >
              <Text style={[styles.skipLinkText, { color: theme.textMuted }]}>Back to Login</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const strength = getPasswordStrength();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.headerContainer}>
          <Text style={[styles.logoTitle, { color: theme.text }]}>VAULTCHAIN</Text>
          <Text style={[styles.tagline, { color: theme.accent }]}>Zero-Knowledge Decentralized Crypt</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tab, isLogin ? { backgroundColor: theme.primary } : null]}
              onPress={() => setIsLogin(true)}
            >
              <Text style={[styles.tabText, { color: isLogin ? "#FFF" : theme.textMuted }]}>Login</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, !isLogin ? { backgroundColor: theme.primary } : null]}
              onPress={() => setIsLogin(false)}
            >
              <Text style={[styles.tabText, { color: !isLogin ? "#FFF" : theme.textMuted }]}>Register</Text>
            </TouchableOpacity>
          </View>

          {!isLogin && (
            <TextInput
              style={[
                styles.input,
                { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
              ]}
              placeholder="Full Name"
              placeholderTextColor={theme.textMuted}
              value={name}
              onChangeText={setName}
            />
          )}

          <TextInput
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
            ]}
            placeholder="Email Address"
            placeholderTextColor={theme.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />

          <TextInput
            style={[
              styles.input,
              { backgroundColor: theme.inputBg, borderColor: theme.cardBorder, color: theme.text },
            ]}
            placeholder="Master Password"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />

          {password.length > 0 && (
            <View style={styles.strengthContainer}>
              <View style={styles.strengthBarBg}>
                <View
                  style={[
                    styles.strengthBarFilled,
                    { width: `${strength.score}%`, backgroundColor: strength.color },
                  ]}
                />
              </View>
              <Text style={[styles.strengthLabel, { color: strength.color }]}>{strength.label}</Text>
            </View>
          )}

          <TouchableOpacity style={[styles.btn, { backgroundColor: theme.primary }]} onPress={handleAuth} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.btnText}>{isLogin ? "Authenticate" : "Create Registry"}</Text>
            )}
          </TouchableOpacity>

          {isLogin && (
            <TouchableOpacity
              style={styles.skipLink}
              onPress={() => {
                setPassword("");
                setResetStep("request");
              }}
            >
              <Text style={[styles.skipLinkText, { color: theme.textMuted }]}>Forgot password?</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centeredWrap: {
    flex: 1,
    justifyContent: "center",
    padding: layout.spacing.lg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: layout.spacing.lg,
  },
  headerContainer: {
    alignItems: "center",
    marginBottom: layout.spacing.xl,
  },
  logoTitle: {
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: 2,
  },
  tagline: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 4,
  },
  card: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.large,
    padding: layout.spacing.xl,
  },
  headerText: {
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 8,
  },
  subText: {
    fontSize: 14,
    textAlign: "center",
    marginBottom: layout.spacing.lg,
    lineHeight: 20,
  },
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
  tabText: {
    fontSize: 15,
    fontWeight: "700",
  },
  input: {
    borderWidth: 1,
    borderRadius: layout.borderRadius.medium,
    padding: 16,
    fontSize: 16,
    marginBottom: layout.spacing.md,
  },
  btn: {
    padding: 18,
    borderRadius: layout.borderRadius.medium,
    alignItems: "center",
    marginTop: layout.spacing.sm,
  },
  btnText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "700",
  },
  skipLink: {
    alignItems: "center",
    marginTop: layout.spacing.lg,
  },
  skipLinkText: {
    fontSize: 14,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  strengthContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: layout.spacing.md,
  },
  strengthBarBg: {
    flex: 1,
    height: 6,
    backgroundColor: "rgba(148, 163, 184, 0.2)",
    borderRadius: 3,
    marginRight: 10,
    overflow: "hidden",
  },
  strengthBarFilled: {
    height: "100%",
    borderRadius: 3,
  },
  strengthLabel: {
    fontSize: 12,
    fontWeight: "700",
    width: 75,
    textAlign: "right",
  },
});
