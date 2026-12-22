import { after } from 'next/server';
import { createPublicClient } from '@/lib/supabase/server';

// Send a hint after cache invalidation. No scores, participant details or credentials
// travel on the public channel. Clients always read the official standings via the API.
export function notifyStandingsChanged(competitionId: string) {
  after(async () => {
    try {
      const client = createPublicClient();
      const channel = client.channel(`standings:${competitionId}`);
      try {
        await channel.httpSend('changed', {}, { timeout: 3000 });
      } finally {
        await client.removeChannel(channel);
      }
    } catch {
      // A delayed refresh is preferable to retrying an already published snapshot.
      console.warn('Standings notification failed. Viewers will refresh on the next check.');
    }
  });
}
