const rawApiBase =
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000";

// Normalize to the backend origin (API paths already include `/api/...`).
const API_BASE = rawApiBase.replace(/\/+$/, "").replace(/\/api$/, "");

type RequestOptions = RequestInit & {
  auth?: boolean;
  bankAuth?: boolean;
};

export type RegisterPayload = {
  legal_name: string;
  username: string;
  email: string;
  password: string;
  phone_number?: string;
};

export type LoginPayload = {
  username: string;
  password: string;
};

export type BankLoginResponse = {
  bank: {
    id: string;
    name: string;
    bank_code?: string;
    [key: string]: unknown;
  };
  access: string;
  refresh: string;
};

export type ApiError = {
  status: number;
  data: unknown;
};

export type CredentialSummary = {
  id: string;
  issuer: string;
  issued_at: string;
  expires_at: string | null;
  is_active: boolean;
  status: string;
};

export type VerificationResult = {
  verified: boolean;
  claim: string;
  timestamp: string;
  verification_id: string;
};

export type BankRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "DENIED"
  | "VERIFIED"
  | "EXPIRED";

export type BankRequestSummary = {
  id: string;
  claim: string;
  status: BankRequestStatus;
  created_at: string;
  verified_at: string | null;
};

export type VerificationRequestSummary = {
  id: string;
  bank: {
    name: string;
    bank_code: string;
  };
  claim: string;
  status: BankRequestStatus;
  created_at: string;
  user_consented_at: string | null;
  verified_at: string | null;
};

export type BankRequestDetail = BankRequestSummary;

export type BankRequestCreated = {
  id: string;
};

async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    auth = false,
    bankAuth = false,
    headers: customHeaders,
    ...requestOptions
  } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (customHeaders) {
    Object.assign(
      headers,
      customHeaders as Record<string, string>
    );
  }

  if (bankAuth && typeof window !== "undefined") {
    const bankAccessToken = sessionStorage.getItem("bank_access");
    if (bankAccessToken) {
      headers.Authorization = `Bearer ${bankAccessToken}`;
    }
  }

  if (auth && typeof window !== "undefined") {
    const token = sessionStorage.getItem("access");

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(
    `${API_BASE}${path}`,
    {
      ...requestOptions,
      headers,
    }
  );

  const text = await response.text();

  let data: unknown = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      if (bankAuth) {
        sessionStorage.removeItem("bank");
        sessionStorage.removeItem("bank_access");
        sessionStorage.removeItem("bank_refresh");
        sessionStorage.removeItem("bank_api_key");
        window.location.assign("/bank/login");
      } else if (auth) {
        sessionStorage.removeItem("access");
        const next = `${window.location.pathname}${window.location.search}`;
        window.location.assign(
          `/login?next=${encodeURIComponent(next)}`
        );
      }
    }

    const error: ApiError = {
      status: response.status,
      data,
    };

    throw error;
  }

  return data as T;
}
export async function login(payload: LoginPayload | string, password?: string) {
  const body = typeof payload === 'string' ? { username: payload, password: password || '' } : payload
  return request<{ access: string; refresh?: string }>("/api/accounts/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function register(
  payload: RegisterPayload | string,
  password?: string,
  extras?: { email?: string; legal_name?: string; phone_number?: string }
): Promise<RegisterResponse> {
  const body: RegisterPayload = typeof payload === 'string'
    ? {
        username: payload,
        password: password || '',
        email: extras?.email || '',
        legal_name: extras?.legal_name || '',
        phone_number: extras?.phone_number,
      }
    : payload
  return request<RegisterResponse>(
    "/api/accounts/register/",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }
  );
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  const e = err as any
  const data = e?.data
  if (typeof data === 'string' && data.trim()) return data
  if (data && typeof data === 'object') {
    for (const key of ['detail', 'error', 'message', 'non_field_errors']) {
      const v = (data as any)[key]
      if (typeof v === 'string' && v.trim()) return v
      if (Array.isArray(v) && typeof v[0] === 'string') return v[0]
    }
    for (const v of Object.values(data as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) return v
      if (Array.isArray(v) && typeof v[0] === 'string') return v[0]
    }
  }
  if (e?.message && typeof e.message === 'string') return e.message
  return fallback
}

export async function uploadIdentity(formData: FormData) {
  return request("/api/identity/documents/", {
    method: "POST",
    body: formData,
    auth: true,
  });
}

export async function createVerificationRequest(payload: {
  account_reference: string;
  claim: string;
}): Promise<BankRequestCreated> {
  return request<BankRequestCreated>("/api/verification/request/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    bankAuth: true,
  });
}

export async function consentRequest(id: string, approved: boolean) {
  return request(`/api/verification/${id}/consent/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved }),
    auth: true,
  });
}

export async function denyRequest(id: string) {
  return consentRequest(id, false);
}

export async function getNotifications() {
  return request("/api/verification/notifications/", {
    method: "GET",
    auth: true,
  });
}

export async function markNotificationAsRead(id: string) {
  return request(`/api/verification/notifications/${id}/read/`, {
    method: "POST",
    auth: true,
  });
}

export async function getVerificationRequests(): Promise<VerificationRequestSummary[]> {
  return request<VerificationRequestSummary[]>(
    "/api/verification/requests/",
    {
      method: "GET",
      auth: true,
    }
  );
}

export async function getVerificationRequest(id: string) {
  return request(`/api/verification/requests/${id}/`, {
    method: "GET",
    auth: true,
  });
}

export async function getCredentials(): Promise<CredentialSummary[]> {
  return request<CredentialSummary[]>("/api/identity/credentials/", {
    method: "GET",
    auth: true,
  });
}

export async function generateProof(id: string): Promise<VerificationResult> {
  return request<VerificationResult>(`/api/verification/${id}/prove/`, {
    method: "POST",
    auth: true,
  });
}

export async function getBankRequests(): Promise<BankRequestSummary[]> {
  return request<BankRequestSummary[]>("/api/verification/bank-requests/", {
    method: "GET",
    bankAuth: true,
  });
}

export async function getBankRequestDetail(
  id: string
): Promise<BankRequestDetail> {
  return request<BankRequestDetail>(`/api/verification/bank-requests/${id}/`, {
    method: "GET",
    bankAuth: true,
  });
}

export async function bankLogin(payload: { email: string; password: string } | string, password?: string) {
  const body = typeof payload === 'string' ? { email: payload, password: password || '' } : payload
  return request<BankLoginResponse>("/api/banks/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function verifyRequest(
  id: string,
  proof: unknown,
  publicSignals: unknown
) {
  return request(`/api/verification/${id}/verify/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ proof, publicSignals }),
    bankAuth: true,
  });
}
export type AccountProfile = {
  account_reference: string;
};

export async function getAccountProfile(): Promise<AccountProfile> {
  return request<AccountProfile>("/api/accounts/me/", {
    method: "GET",
    auth: true,
  });
}

export type RegisterResponse = {
  account_reference: string;
  access: string;
  refresh: string;
};

const api = {
  request,
  login,
  register,
  uploadIdentity,
  createVerificationRequest,
  consentRequest,
  denyRequest,
  getNotifications,
  markNotificationAsRead,
  getVerificationRequests,
  getVerificationRequest,
  getCredentials,
  generateProof,
  getAccountProfile,
  getBankRequests,
  getBankRequestDetail,
  bankLogin,
  verifyRequest,
};

export default api;
