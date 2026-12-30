// Turns an engine failure into one plain sentence that says what to do next.
const { presets } = require('../engine/presets')

function status(error) {
  const info = error?.codexErrorInfo
  if (info && typeof info === 'object') for (const v of Object.values(info)) if (v?.httpStatusCode) return v.httpStatusCode
  return Number(/\b(?:status|HTTP)[^\d]{0,12}([45]\d\d)\b/i.exec(error?.message || '')?.[1]) || 0
}
function explain(error, source) {
  const name = presets[source]?.name || 'The model'
  const info = typeof error?.codexErrorInfo === 'string' ? error.codexErrorInfo : ''
  const text = (error?.message || '') + ' ' + (error?.additionalDetails || '')
  const code = status(error)
  if (code === 401 || code === 403 || info === 'unauthorized') {
    return presets[source]?.key ? { code: 'key', say: name + ' did not accept your key. Paste it again to keep going.' }
      : { code: 'model', say: name + ' refused the request. Sign in again or switch models.' }
  }
  if (code === 402) return { code: 'model', say: name + ' says you are out of credit. Add credit on their site, or switch to a free model.' }
  if (code === 404 || info === 'modelNotFound') return { code: 'model', say: name + ' no longer offers this model, or it cannot use tools. Pick another one.' }
  if (info === 'contextWindowExceeded' || /context (?:window|length)/i.test(text)) return { code: 'new', say: 'This chat is too long for the model. Start a new chat to keep going.' }
  if (code >= 500 || info === 'serverOverloaded' || info === 'internalServerError') return { code: 'model', say: name + ' is overloaded or down right now. Try again, or switch models.' }
  if (/idle timeout|timed? ?out/i.test(text)) return { code: 'model', say: 'The model took too long to answer. Try again, or switch models.' }
  if (/connect|network|dns|error sending request|stream (?:closed|disconnected)/i.test(text)) return { code: 'model', say: 'Could not reach ' + name + '. Check your internet, then try again.' }
  if (code === 400 || info === 'badRequest') return { code: 'model', say: name + ' rejected the request. This model may not support tools. Pick another one.' }
  return { code: 'model', say: 'The model stopped before it finished. Try again, or switch models.' }
}
module.exports = { explain }
