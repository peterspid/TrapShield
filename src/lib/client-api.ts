export class ApiResponseError extends Error {
  status: number;
  detail?: string;

  constructor(message: string, status: number, detail?: string) {
    super(message);
    this.name = "ApiResponseError";
    this.status = status;
    this.detail = detail;
  }
}

type ErrorPayload = {
  error?: string;
  detail?: string;
};

export async function readApiJson<T>(response: Response, fallbackMessage: string): Promise<T> {
  const payload = await response.json().catch(() => null) as (T & ErrorPayload) | null;

  if (!response.ok) {
    throw new ApiResponseError(payload?.error ?? fallbackMessage, response.status, payload?.detail);
  }

  if (!payload) {
    throw new ApiResponseError(fallbackMessage, response.status);
  }

  return payload as T;
}

export function apiErrorMessage(error: unknown, fallbackMessage: string) {
  if (error instanceof ApiResponseError) {
    return { message: error.message, detail: error.detail };
  }

  return {
    message: error instanceof Error ? error.message : fallbackMessage,
    detail: undefined
  };
}
