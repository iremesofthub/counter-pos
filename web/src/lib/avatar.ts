/**
 * A flat, faceless portrait for each person: one bold colour, black hair, a pale circle.
 * Drawn here from the person's id, so it needs no connection or storage and never changes.
 */

/** Skin and clothes colour, and the pale circle behind it. */
const COLOURS = [
  ["#ffb703", "#ffebc2"],
  ["#2b25f5", "#c0c2ff"],
  ["#7d6360", "#e2d4d1"],
  ["#ff3b05", "#ffcac7"],
  ["#537a33", "#c0e6a3"],
  ["#a04ecb", "#e6d0f7"],
];

const INK = "#000";
const fill = (d: string, colour = INK) => `<path fill="${colour}" d="${d}"/>`;
const line = (d: string, colour = INK, width = 3.5, more = "") => `<path fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}d="${d}"/>`;

type Look = { behind?: string; front: string; neckline?: string };

const LOOKS: Look[] = [
  // Low bun with diamond earrings.
  {
    behind: `<circle cx="180" cy="154" r="28"/>${line("M196 130Q214 136 216 154", INK, 3)}`,
    front: fill("M82 96C74 40 140 28 166 52C186 70 184 120 170 148C158 142 156 120 156 104C140 100 128 84 124 68C114 84 98 94 82 96Z") + line("M159 124L171 140L159 158L147 140Z", "#fff") + line("M81 120L73 134L81 148", "#fff"),
  },
  // Swept up hair with round glasses.
  {
    front: fill("M80 90C72 72 76 56 68 46C82 54 86 48 90 38L98 50C116 24 176 32 174 92C174 114 168 130 160 136C158 118 154 108 146 104C146 90 140 80 132 76C114 84 94 76 80 90Z")
      + `<g fill="none" stroke="#fff" stroke-width="4"><circle cx="91" cy="108" r="15"/><circle cx="128" cy="108" r="15"/></g>` + line("M106 108H113M143 107L156 105", "#fff", 4),
    neckline: line("M98 200L125 224L156 198"),
  },
  // Short curls with earphones.
  {
    front: `<g>${[[84, 78], [92, 62], [106, 52], [122, 48], [139, 50], [154, 58], [165, 70], [171, 86], [172, 103], [167, 118]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13"/>`).join("")}</g>`
      + fill("M82 84C90 46 176 44 172 100L166 122C158 118 156 104 148 98C142 82 112 72 82 84Z") + line("M159 120C160 170 130 196 106 206M106 206L88 168M106 206V236", "#fff"),
  },
  // Fringe and a long ponytail with ring earrings.
  {
    behind: fill("M160 104C200 132 184 184 218 214C180 222 150 180 148 138Z") + line("M196 170L214 196", INK, 3),
    front: fill("M78 114C68 36 172 26 178 92C180 112 174 126 166 130L158 98L148 84L140 98L132 80L120 96L110 82L98 96L94 84L84 108Z") + `<g fill="none" stroke="#fff" stroke-width="4"><circle cx="158" cy="140" r="9"/></g>` + line("M158 127V131", "#fff", 4),
    neckline: line("M94 200Q108 218 125 204Q142 218 158 200"),
  },
  // Quiff and a full beard.
  {
    front: fill("M82 88C76 62 86 44 104 42L102 32L118 40C148 28 178 52 172 96C170 116 166 128 162 132L150 100C148 82 138 76 128 76C112 82 96 76 82 88Z")
      + fill("M82 122C94 138 108 126 122 128C142 132 146 112 150 100L162 108C168 152 146 184 112 184C90 184 82 158 82 122Z") + line("M90 146Q101 156 114 144", "#fff"),
  },
  // Sleek bob with a bead necklace.
  {
    behind: fill("M66 168C56 92 74 38 128 38C184 38 196 100 188 180C168 192 150 184 146 170L144 120L100 120L102 162C92 176 76 176 66 168Z"),
    front: fill("M80 102C76 46 150 32 170 76C176 90 172 120 162 130C158 100 150 86 138 80C122 96 100 92 80 102Z"),
    neckline: line("M92 202Q125 228 158 202", "#fff", 5, `stroke-dasharray="0 10" `),
  },
];

/** A small, stable mix of the id's characters. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function avatarSvg(user: string): string {
  const n = hash(user);
  const [main, pale] = COLOURS[n % COLOURS.length];
  const look = LOOKS[Math.floor(n / COLOURS.length) % LOOKS.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 250"><clipPath id="c"><circle cx="125" cy="125" r="125"/></clipPath><g clip-path="url(#c)">`
    + `<rect width="250" height="250" fill="${pale}"/>`
    + (look.behind ?? "")
    + fill("M28 250C34 208 70 198 102 188L102 140L150 130L150 188C182 198 216 208 222 250Z", main)
    + fill("M106 164Q132 166 152 146Q146 180 106 170Z")
    + fill("M84 84C88 50 162 46 164 96C166 134 146 168 118 170C98 170 88 156 86 138C76 136 78 130 80 126Z", main)
    + `<ellipse cx="158" cy="116" rx="9" ry="13" fill="${main}"/>`
    + (look.neckline ?? line("M94 200Q125 226 158 200"))
    + look.front
    + `</g></svg>`;
}

/** The picture as an address an <img> can show. */
export const avatarFor = (user: string) => `data:image/svg+xml,${encodeURIComponent(avatarSvg(user))}`;
