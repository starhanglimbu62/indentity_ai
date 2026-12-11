const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  "http://127.0.0.1:8000";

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
  id: string;
  name: string;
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

export type BankSearchResult = {
  id: string;
};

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
export async function login(payload: LoginPayload) {
  return request("/api/accounts/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function register(
  payload: RegisterPayload
): Promise<RegisterResponse> {
  return request<RegisterResponse>(
    "/api/accounts/register/",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function uploadIdentity(formData: FormData) {
  return request("/api/identity/documents/", {
    method: "POST",
    body: formData,
    auth: true,
  });
}

export async function createVerificationRequest(payload: {
  user_id: string;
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

export async function searchUsers(query: string): Promise<BankSearchResult[]> {
  return request<BankSearchResult[]>(`/api/verification/search-users/?q=${encodeURIComponent(query)}`, {
    method: "GET",
    bankAuth: true,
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

export async function bankLogin(payload: {
  email: string;
  password: string;
}) {
  return request<BankLoginResponse>("/api/banks/login/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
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
export type RegisterResponse = {
  user_id: string | number;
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
  searchUsers,
  getBankRequests,
  getBankRequestDetail,
  bankLogin,
  verifyRequest,
};

export default api;
