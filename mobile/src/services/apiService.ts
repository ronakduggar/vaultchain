import axios from "axios";
import { store } from "../redux/store";
import { logout } from "../redux/authSlice";
import { clearVault } from "../redux/vaultSlice";

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://localhost:5000/api";

const AUTH_EXEMPT_PATHS = ["/auth/login", "/auth/register", "/auth/forgot-password", "/auth/reset-password"];

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000, // free hosting tiers can take ~50s to wake up
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use(
  async (config) => {
    const state = store.getState();
    const token = state.auth.token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const url: string = error.config?.url || "";
    const isAuthAttempt = AUTH_EXEMPT_PATHS.some((p) => url.startsWith(p));

    if (status === 401 && !isAuthAttempt) {
      store.dispatch(clearVault());
      store.dispatch(logout());
    }
    return Promise.reject(error);
  }
);

export { API_BASE_URL };
export default api;
