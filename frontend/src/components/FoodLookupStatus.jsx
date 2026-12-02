import { nt } from '../lib/nutrition-ui.js'
import { detailsOf, searchedOf } from '../lib/food-lookup.js'

// What came of a food database search, in words: nothing found is not the same as could not ask.
// `lookup` is what lib/food-lookup.js lookupFoods answered, or null before anything was asked.
export default function FoodLookupStatus({ lookup, shown }) {
  if (!lookup) return null
  const { status, providers, via } = lookup
  const failure = status === 'failed' || status === 'unreachable' || status === 'throttled' || status === 'partial'
  const text = status === 'offline-build' ? nt('lookupOfflineBuild')
    : status === 'unreachable' ? nt('lookupUnreachable')
    : status === 'failed' ? nt('lookupFailed')
    : status === 'throttled' ? nt('lookupThrottled')
    : status === 'partial' ? nt('someSourcesUnavailable')
    : status === 'empty' && !shown ? nt('noFoodResults')
    : ''
  const details = failure ? detailsOf(providers) : []
  const searched = status === 'ok' || status === 'empty' || status === 'partial' ? searchedOf(providers) : []
  if (!text && !searched.length) return null
  return <div className="muted small" role="status" data-lookup={status} style={{ padding: 8 }}>
    {text && <div>{text}</div>}
    {details.length > 0 && <div>{nt('lookupDetail', details.join('; '))}</div>}
    {searched.length > 0 && <div>{nt('lookupSearched', searched.join(', '))}</div>}
    {via === 'device' && status !== 'offline-build' && <div>{nt('lookupDevice')}</div>}
  </div>
}
