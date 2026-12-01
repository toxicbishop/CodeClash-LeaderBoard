import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type { TableCell } from 'pdfmake/interfaces';
import { formatTimeTaken } from '../format/time';
import type { CachedLeaderboardRow } from './cache';

pdfMake.addVirtualFileSystem(fonts);

interface LeaderboardReport {
  competitionName: string;
  round: number;
  isDraft: boolean;
  topK: number;
  rows: CachedLeaderboardRow[];
  total: number;
}

export async function exportLeaderboardPdf({ competitionName, round, isDraft, topK, rows, total }: LeaderboardReport) {
  const statusLabels = {
    QUALIFIED: `Top ${topK} qualified`,
    BOUNDARY_REVIEW: 'Boundary tie',
    NOT_QUALIFIED: 'Participant',
  };
  const headers = ['Rank', 'Contestant', 'Score', 'Time taken', 'Status'].map((text): TableCell => ({
    text, style: 'columnHeader', alignment: text === 'Score' ? 'right' : 'left',
  }));
  const body = rows.map((row): TableCell[] => [
    String(row.overall_rank),
    {
      stack: [
        { text: row.participant_name, bold: true },
        { text: `@${row.external_id}`, fontSize: 9, color: '#475569' },
      ],
      wordBreak: 'break-all',
    },
    { text: String(row.total_score), alignment: 'right' },
    formatTimeTaken(row.penalty),
    statusLabels[row.qualification_status],
  ]);
  const filename = competitionName.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'competition';

  await pdfMake.createPdf({
    info: { title: `${competitionName} - Round ${round} leaderboard` },
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 44],
    defaultStyle: { fontSize: 11, color: '#172a40' },
    content: [
      { text: competitionName, fontSize: 22, bold: true, wordBreak: 'break-all' },
      { text: `Round ${round} leaderboard${isDraft ? ' (draft)' : ''}`, fontSize: 15, margin: [0, 3, 0, 6] },
      { text: `Showing ${rows.length} of ${total} contestants`, color: '#475569', margin: [0, 0, 0, 16] },
      {
        table: {
          headerRows: 1, dontBreakRows: true,
          widths: [30, '*', 44, 65, 94],
          body: [headers, ...body],
        },
        layout: {
          fillColor: index => index === 0 ? '#19344f' : index % 2 === 0 ? '#eff4f8' : null,
          hLineWidth: () => 0, vLineWidth: () => 0,
          paddingLeft: () => 7, paddingRight: () => 7,
          paddingTop: () => 7, paddingBottom: () => 7,
        },
      },
    ],
    styles: { columnHeader: { bold: true, color: '#ffffff', fontSize: 10 } },
    footer: (page, pages) => ({
      text: `Page ${page} of ${pages}`, alignment: 'right', fontSize: 9, color: '#475569', margin: [36, 12, 36, 0],
    }),
  }).download(`${filename}-round-${round}-leaderboard.pdf`);
}
