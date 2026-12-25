# CodeClash public design

## Intent and scope

Participants need to find their rank, compare scores, and see who advances. Spectators need to read results from across the hall. Apply the selected Index design to the homepage, public standings and projector, including their empty and waiting states. Keep sign-in, admin, lab and policy pages visually unchanged. Preserve competition data, publication rules, route parameters, permissions and scoring.

## Approaches

- League used blue panels and pixel avatars. They made participants distinctive but used more space in each row.
- Arena used a dark background and a three-card podium. It highlighted the leaders well, with less room for the table.
- The user selected Index with Arena's podium. Warm paper, bold black type, fine rules and a single orange accent keep the table compact. Three medal cards give first, second and third place more emphasis.

## Approved visual direction

Match the reviewed C preview. Use Archivo with aligned numeric figures, near-black ink (#1b1d1a), warm paper (#f8f7f2), orange (#c43515), square corners and a double-chevron CodeClash mark. Constrain the main desktop content to about 1152px. Use a horizontal navigation bar, active underline, visible keyboard focus and readable text. Preserve the existing system, light and dark themes. Adapt the palette for dark mode and keep the hall display dark. Scope changes to these routes.

### Home

Place “Every lab. One ranking.” in large bold type beside the existing knights in grayscale over an orange circle. Use an orange link to live standings and retain access to contest details, theme selection and admin sign-in. Show the four facts about format, arena, platform and schedule below a rule. Stack the illustration below the copy on mobile. Keep existing footer links.

### Live standings

Lead with live state, the actual competition title, description, date when available and round selector. Below a dark rule, show three equal gold, silver and bronze cards with trophy, place label, name, handle, points, movement and oversized outlined numeral. Keep all entries in the table including the podium. On desktop put participant count, qualifying spots and leading score to the left of a compact standings table. Above the table keep search, status filters and a single Export menu with CSV, PDF and print. Preserve update time, pause, refresh, tiebreakers, draft and boundary notices. Keep scores right aligned and qualification explicit in text. Maintain an accurate cutoff divider in the unfiltered view.

Use approximately 17px names and 21px ranks and scores at desktop size. On phones keep three compact cards with names and scores, move statistics into a row, and stack time under score and status under the participant. Long names and scores must not push other columns offscreen. Retain search by handle.

### Projector

Use the approved dark variant with orange accents, large ranks, names and scores, medal colors for ranks 1–3 and a highlighted leader row. Keep two columns of five on hall screens, with round, qualification target, update time and the news ticker. Keep ten entries per page, rotation, fullscreen and keyboard controls, manual paging, waiting mode and live updates. Use the matching knights illustration on the waiting screen. Use a single column on narrow screens. Avoid duplicating the podium as separate cards on the projector so all ten results fit.

## Implementation choices for review

- Derive the podium from the entire selected round, independent of search and filters. Update it when live standings change. Use official ranks 1–3, group shared ranks in one card and identify ties. Show a representative name and the additional count for large ties, with all names in the table. Omit unoccupied ranks and use the available space. Never invent a missing place or a winner.
- Reuse the local Archivo font and existing artwork. Keep real data and controls, omit preview tooling and sample data. Use shared public components and scoped styles. The builder can settle component boundaries, exact responsive sizing, icons and spacing.
- Retain live fetching, deep links, exports, print format, reduced motion and navigation. No database changes, new external services or new dependencies.

## Verification

Check the three pages at desktop and phone widths, light and dark themes, and a 16:9 hall display. Test podium ties, skipped places and small fields. Check search, filters, exports, round links, projector controls and no-data screens. Verify lint, types, unit tests and a production build where the environment allows.
