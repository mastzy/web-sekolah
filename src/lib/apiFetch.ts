export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status = 500, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiFetchOptions<T> extends RequestInit {
  demoFallback?: T | (() => T);
}

function resolveFallback<T>(demoFallback?: T | (() => T)): T {
  return typeof demoFallback === 'function'
    ? (demoFallback as () => T)()
    : (demoFallback as T);
}

export async function apiFetch<T = unknown>(
  url: string,
  options: ApiFetchOptions<T> = {}
): Promise<T> {
  const { demoFallback, ...fetchOptions } = options;

  let res: Response;
  try {
    res = await fetch(url, fetchOptions);
  } catch {
    if (demoFallback !== undefined) {
      return resolveFallback(demoFallback);
    }
    throw new ApiError(
      'Tidak dapat menghubungi server. Periksa koneksi Anda.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson =
    contentType.includes('application/json') ||
    contentType.includes('application/problem+json');

  if (!isJson) {
    if (demoFallback !== undefined) {
      return resolveFallback(demoFallback);
    }
    throw new ApiError(
      'Server API tidak tersedia (Mode Demo). Jalankan `npm run dev` untuk mode live.',
      res.status || 0,
      'API_UNAVAILABLE'
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    if (demoFallback !== undefined) {
      return resolveFallback(demoFallback);
    }
    throw new ApiError('Respons server tidak valid.', res.status, 'PARSE_ERROR');
  }

  if (!res.ok) {
    const errObj = payload?.error as { message?: string; code?: string } | string | undefined;
    const msg =
      (typeof errObj === 'object' ? errObj?.message : errObj) ||
      (typeof payload?.message === 'string' ? payload.message : '') ||
      `Permintaan gagal (${res.status})`;
    throw new ApiError(
      String(msg),
      res.status,
      typeof errObj === 'object' ? errObj?.code : undefined
    );
  }

  return payload as T;
}
