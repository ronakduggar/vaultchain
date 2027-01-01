import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  salt?: string;
  walletAddress: string;
  isBiometricEnabled: boolean;
  hasPin?: boolean;
  securityScore: number;
}

interface AuthState {
  token: string | null;
  user: UserProfile | null;
  masterKeyHex: string | null;
  isLocked: boolean;
  autoLockEnabled: boolean;
}

const initialState: AuthState = {
  token: null,
  user: null,
  masterKeyHex: null,
  isLocked: true,
  autoLockEnabled: true,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials: (
      state,
      action: PayloadAction<{ token: string; user: UserProfile }>
    ) => {
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.isLocked = false;
    },
    setSessionKey: (state, action: PayloadAction<string>) => {
      state.masterKeyHex = action.payload;
      state.isLocked = false;
    },
    lockVault: (state) => {
      state.masterKeyHex = null;
      state.isLocked = true;
    },
    unlockVault: (state, action: PayloadAction<string>) => {
      state.masterKeyHex = action.payload;
      state.isLocked = false;
    },
    updateWalletAddress: (state, action: PayloadAction<string>) => {
      if (state.user) {
        state.user.walletAddress = action.payload;
      }
    },
    updateSecurityScore: (state, action: PayloadAction<number>) => {
      if (state.user) {
        state.user.securityScore = action.payload;
      }
    },
    setBiometricEnabled: (state, action: PayloadAction<boolean>) => {
      if (state.user) {
        state.user.isBiometricEnabled = action.payload;
      }
    },
    setHasPin: (state, action: PayloadAction<boolean>) => {
      if (state.user) {
        state.user.hasPin = action.payload;
      }
    },
    setAutoLockEnabled: (state, action: PayloadAction<boolean>) => {
      state.autoLockEnabled = action.payload;
    },
    logout: (state) => {
      state.token = null;
      state.user = null;
      state.masterKeyHex = null;
      state.isLocked = true;
    },
  },
});

export const {
  setCredentials,
  setSessionKey,
  lockVault,
  unlockVault,
  updateWalletAddress,
  updateSecurityScore,
  setBiometricEnabled,
  setHasPin,
  setAutoLockEnabled,
  logout,
} = authSlice.actions;

export default authSlice.reducer;
