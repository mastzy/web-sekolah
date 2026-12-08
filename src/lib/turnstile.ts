export interface TurnstileVerifyResult {
  success: boolean;
  errorCodes?: string[];
  mode: 'live' | 'preview_bypass';
}

export async function verifyTurnstileToken(params: {
  token: string;
  remoteIp?: string;
}): Promise<TurnstileVerifyResult> {
  const rawSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  const isPlaceholder =
    !rawSecret ||
    /^MY_/i.test(rawSecret) ||
    rawSecret.includes('placeholder');

  if (isPlaceholder) {
    // Only allow preview token when secret is not yet configured in environment
    if (params.token && params.token.trim().length > 0) {
      return { success: true, mode: 'preview_bypass' };
    }
    return {
      success: false,
      errorCodes: ['missing-input-response'],
      mode: 'preview_bypass',
    };
  }

  if (!params.token || params.token.trim().length === 0) {
    return {
      success: false,
      errorCodes: ['missing-input-response'],
      mode: 'live',
    };
  }

  const formData = new URLSearchParams();
  formData.append('secret', rawSecret);
  formData.append('response', params.token);
  if (params.remoteIp) {
    formData.append('remoteip', params.remoteIp);
  }

  try {
    const response = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
      }
    );

    if (!response.ok) {
      return {
        success: false,
        errorCodes: [`http_${response.status}`],
        mode: 'live',
      };
    }

    const payload = (await response.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    return {
      success: Boolean(payload.success),
      errorCodes: payload['error-codes'],
      mode: 'live',
    };
  } catch {
    return {
      success: false,
      errorCodes: ['turnstile-network-error'],
      mode: 'live',
    };
  }
}
