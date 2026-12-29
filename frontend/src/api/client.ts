import axios from "axios";

import { GENERIC_ERROR_MESSAGE, translateApiMessage } from "@/lib/api-messages";

type ApiErrorPayload = {
  detail?: unknown;
  message?: unknown;
};

type ApiAuthHandlers = {
  getAccessToken: () => string | null;
  onUnauthorized: () => void;
};

const defaultAuthHandlers: ApiAuthHandlers = {
  getAccessToken: () => null,
  onUnauthorized: () => undefined,
};

let authHandlers = defaultAuthHandlers;

export class ApiError extends Error {
  readonly status: number | undefined;
  readonly details: unknown;

  constructor(message: string, status?: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const getDetail = (data: unknown): unknown =>
  isRecord(data) ? (data as ApiErrorPayload).detail : undefined;

export const getErrorCode = (data: unknown): string | null => {
  const detail = getDetail(data);
  return isRecord(detail) && typeof detail.code === "string"
    ? detail.code
    : null;
};

/** Raw API wording, for the rare branches that depend on it. */
export const getRawErrorMessage = (data: unknown): string | null => {
  const detail = getDetail(data);
  if (typeof detail === "string") return detail;
  if (isRecord(detail) && typeof detail.message === "string") {
    return detail.message;
  }
  const message = isRecord(data) ? (data as ApiErrorPayload).message : null;
  return typeof message === "string" ? message : null;
};

const getErrorMessage = (data: unknown, status: number): string =>
  translateApiMessage(getRawErrorMessage(data), getErrorCode(data), status);

export const configureApiAuth = (handlers: ApiAuthHandlers): void => {
  authHandlers = handlers;
};

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "/api/v1",
  headers: {
    Accept: "application/json",
  },
  timeout: 15_000,
});

apiClient.interceptors.request.use((config) => {
  const accessToken = authHandlers.getAccessToken();

  if (accessToken) {
    config.headers.set("Authorization", `Bearer ${accessToken}`);
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (!axios.isAxiosError(error)) {
      return Promise.reject(new ApiError(GENERIC_ERROR_MESSAGE));
    }

    const status = error.response?.status;
    // A refused Google credential is also a 401 but says nothing about the
    // TaskMiner session: it must not sign the user out.
    if (
      status === 401 &&
      authHandlers.getAccessToken() &&
      !getErrorCode(error.response?.data)?.startsWith("google_")
    ) {
      authHandlers.onUnauthorized();
    }

    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      return Promise.reject(
        new ApiError(
          "Le serveur met trop de temps à répondre. Réessayez dans un instant.",
          status,
          error.response?.data,
        ),
      );
    }

    if (!error.response) {
      return Promise.reject(
        new ApiError(
          "Impossible de joindre le serveur. Vérifiez votre connexion.",
        ),
      );
    }

    return Promise.reject(
      new ApiError(
        getErrorMessage(error.response.data, error.response.status),
        status,
        error.response.data,
      ),
    );
  },
);
