import { apiRequest } from '@/shared/api/http';

export async function deleteMyAccount(token: string, password: string): Promise<void> {
  await apiRequest<unknown>('/api/v1/users/me/delete-account', {
    method: 'POST',
    token,
    body: { password },
  });
}
