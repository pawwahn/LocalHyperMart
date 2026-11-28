export async function openKycMedia(token: string, mediaId: string): Promise<void> {
  const response = await fetch(`/api/v1/media/${mediaId}/content`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'image/*' },
  });
  if (!response.ok) {
    throw new Error('Could not load document');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}