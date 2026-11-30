import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthenticatedUser } from '../types/authenticated-request';

/**
 * Rate limit contado por usuário autenticado em vez de por IP.
 *
 * Numa câmara os vereadores e a secretaria saem todos pelo mesmo IP público (NAT),
 * então a chave por IP faz um usuário consumir a cota dos outros. O `id` vem do JWT
 * já validado pelo `JwtAuthGuard` (registrado antes deste no `app.module.ts`), logo
 * não é forjável.
 *
 * Rotas `@Public()` (ex.: login) usam IP + CPF/e-mail do body quando disponível,
 * para que tentativas de uma conta não bloqueiem o login das demais no mesmo NAT.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
    protected async getTracker(req: Record<string, unknown>): Promise<string> {
        const user = req.user as AuthenticatedUser | undefined;
        if (user?.id) return `user:${user.id}`;

        const ips = req.ips as string[] | undefined;
        const ip =
            (ips?.length ? ips[0] : (req.ip as string | undefined)) ??
            'desconhecido';

        const identity = extractPublicIdentity(req.body);
        if (identity) return `ip:${ip}:id:${identity}`;

        return `ip:${ip}`;
    }
}

function extractPublicIdentity(body: unknown): string | null {
    if (!body || typeof body !== 'object') return null;
    const record = body as Record<string, unknown>;

    const cpf =
        typeof record.cpf === 'string' ? record.cpf.replace(/\D/g, '') : '';
    if (cpf.length === 11) return `cpf:${cpf}`;

    const email =
        typeof record.email === 'string'
            ? record.email.trim().toLowerCase()
            : '';
    if (email.includes('@')) return `email:${email}`;

    return null;
}
