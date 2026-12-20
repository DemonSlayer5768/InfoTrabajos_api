interface DeBounceResponse {
  success: string;
  balance?: string;
  debounce?: {
    email: string;
    result: 'Safe to Send' | 'Risky' | 'Invalid' | 'Unknown';
    reason: string;
    code: string;
    role: string;
    free_email: string;
    send_transactional: string;
    did_you_mean: string;
  };
}

export async function validateEmail(apiKey: string, email: string) {
  const normalizedEmail = email.trim().toLowerCase();

  const url = new URL('https://api.debounce.io/v1/');
  url.searchParams.set('api', apiKey);
  url.searchParams.set('email', normalizedEmail);

  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`DeBounce HTTP ${response.status}`);
  }

  const data = (await response.json()) as DeBounceResponse;

  if (data.success !== '1' || !data.debounce) {
    throw new Error('Respuesta inválida de DeBounce');
  }

  const result = data.debounce;

  return {
    email: result.email,
    result: result.result,
    reason: result.reason,
    code: result.code,
    isRole: result.role === 'true',
    isFreeEmail: result.free_email === 'true',
    canReceiveTransactional: result.send_transactional === '1',
    suggestion: result.did_you_mean || null,
    balance: data.balance ?? null,
  };
}
