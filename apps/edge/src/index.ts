// Cloudflare Worker entry: static hosting, WebSocket signaling, TURN credential issuer.
// No game state ever lives here. Full implementation lands with the edge milestone.
export default {
  fetch(): Response {
    return new Response('antitrust edge — signaling not implemented yet', { status: 501 })
  },
}
