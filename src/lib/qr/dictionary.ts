import { strToU8 } from "fflate";

/**
 * Preset deflate dictionary for format version 1 ("SK1" codes).
 *
 * Deflate can copy from this text as if it came just before the message, so
 * the JSON keys and common values cost a few bits each instead of their full
 * spelling. It saves about 130 bytes (about 200 QR characters) on every code,
 * which is the difference between a 200-tap report taking one code or two.
 *
 * NEVER EDIT THIS. Both the scout's phone and the head scout's device must use
 * the exact same bytes, and they may run different builds at an event. To
 * change it, add DICTIONARY_V2, bump the header version, and keep decoding v1.
 * codec.test.ts pins its length and checksum.
 *
 * Most common text goes last: deflate prefers short back-references, so
 * reports, which are most of the codes, sit at the end.
 */
const V1 = [
  '{"k":[{"id":"","updatedAt":,"deletedAt":null,"eventKey":"","scoutId":"","present":true}],',
  '"c":[{"id":"","updatedAt":,"deletedAt":null,"eventKey":"","targetId":"","kind":"discard","kind":"shift","kind":"team",',
  '"kind":"field","kind":"flag","value":{"field":"","value":null,"note":null,"byId":"","byName":"","createdAt":}],',
  '"n":[{"id":"","updatedAt":,"deletedAt":null,"eventKey":"","kind":"prescout","kind":"brief","kind":"pick",',
  '"kind":"mistake","kind":"team","team":null,"matchKey":null,"reportId":null,"body":"","authorId":"","authorName":"",',
  '"resolvedAt":null,"createdAt":}],',
  '"p":[{"id":"","updatedAt":,"deletedAt":null,"eventKey":"","team":,"scoutId":"","scoutName":"","fields":{',
  '"drivetrain":"swerve","trench":true,"bump":false,"intake":["floor","outpost","depot"],"shooter":"",',
  '"autoFuelClaim":,"autoClimbClaim":,"teleopFuelClaim":,"climbClaim":,"passClaim":,"issues":"","notes":""},"createdAt":}],',
  '"station":"red1","station":"red2","station":"red3","station":"blue1","station":"blue2","station":"blue3",',
  '{"r":[{"id":"","updatedAt":,"deletedAt":null,"eventKey":"2026","matchKey":"2026_qm","team":,"station":"",',
  '"scoutId":"","scoutName":"","deviceId":"","game":"rebuilt2026","startedAt":,',
  '"taps":{"t":[1,2,3,2,1,],"c":"F1F1F1F1F1F1F5F5FTFMPS","p":[],"n":[],"u":[]},',
  '"fields":{"startPos":{"x":,"y":},"driving":,"notes":""},"noShow":false,"createdAt":,"submittedAt":}]}',
  '{"r":[{"id":"',
].join("");

export const DICTIONARY_V1: Uint8Array = strToU8(V1);
