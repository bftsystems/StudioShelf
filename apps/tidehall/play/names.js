// Card names are looked up without accents, case or typographic quotes, so a
// pasted "Lim-Dul's Vault" still finds the card.
export const SHARDS = 256
// "Fire // Ice" goes by its first half. Two cards have a slash in the name itself.
export const front = (name) => (/^(?:sp\/\/dr|summon: choco\/mog)/i.test(name) ? String(name).trim() : String(name).split(/\s*\/\/?\s*/)[0].trim())
export const fold = (name) =>
  String(name)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/gi, 'ae')
    .replace(/[’‘ʼ]/g, "'")
    // Forge sometimes spells a printed ellipsis with spaces between dots.
    .replace(/\s*\.\s*\.\s*\./g, '...')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
export function shardOf(name) {
  let h = 0x811c9dc5
  for (const c of fold(name)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0
  return (h ^ (h >>> 13)) & (SHARDS - 1)
}
