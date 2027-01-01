// Forge puts the identity on sourceCard. Older views can have it directly on
// the stack item. Never reconstruct an identity from a hand or a previous view.
export const concealed = (c) => !!(c?.faceDown || c?.isFaceDown || c?.hidden || c?.identity?.faceDown || c?.visibility === 'hidden')
export function stackCard(item, index) {
  if (!item || concealed(item) || concealed(item.sourceCard)) return null
  if (item.sourceCard?.identity?.name) return item.sourceCard
  if (item.identity?.name)
    return { id: item.sourceId, ownerId: item.ownerId, identity: item.identity, types: [], text: item.text }
  const source = index?.get(item.sourceId)
  if (source && ['battlefield', 'graveyard', 'command', 'exile'].includes(source.zone) && !concealed(source.card) && source.card.identity?.name)
    return source.card
  return null
}
