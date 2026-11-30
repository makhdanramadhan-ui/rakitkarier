import type { NextRequest } from 'next/server';
import { assertOriginAllowed, requireAuth } from '@/lib/auth';
import {
  buildCvChatMessages,
  generateCvReply,
  parseCvChatRequest,
  readCvChatProviders,
} from '@/lib/cv-chat';
import { readSupabaseAdminEnv } from '@/lib/env';
import { ApiError, ok, readJson, run } from '@/lib/http';
import { clientIp, enforceRateLimits } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return run(async () => {
    const auth = await requireAuth(req);
    assertOriginAllowed(req);
    const env = readSupabaseAdminEnv();
    if (!env) {
      throw new ApiError(503, 'auth_not_configured', 'Autentikasi belum dikonfigurasi.');
    }
    const providers = readCvChatProviders();
    if (providers.length === 0) {
      throw new ApiError(503, 'ai_not_configured', 'Konsultan CV belum diaktifkan.');
    }

    const request = parseCvChatRequest(await readJson(req, 96 * 1024));
    const limited = await enforceRateLimits(env, [
      { bucket: 'cv-chat:user', key: auth.user.id, max: 30, windowSeconds: 60 * 60, mode: 'fail-closed' },
      { bucket: 'cv-chat:ip', key: clientIp(req), max: 60, windowSeconds: 60 * 60, mode: 'fail-closed' },
    ]);
    if (limited) return limited;

    const reply = await generateCvReply(providers, buildCvChatMessages(request));
    return ok({ reply });
  });
}
