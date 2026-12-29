import { listingFeatures, predictListing, type ListingInput } from './longstay'
import { analyzeImage } from './vision'
import { photoLoadMs } from './photoModel'

/** Self-check hook, only installed with ?parity=1, used to compare browser and Python outputs. */
export function installParityHook() {
  ;(window as unknown as Record<string, unknown>).__furpledge = {
    listing: (r: ListingInput) => ({ features: listingFeatures(r), ...predictListing(r) }),
    bench: (r: ListingInput, n: number) => {
      const t = performance.now()
      for (let i = 0; i < n; i++) predictListing(r)
      return (performance.now() - t) / n
    },
    photo: async (src: string) => {
      const m = await analyzeImage(src)
      return {
        out: m.photo.raw,
        ms: m.photo.ms,
        loadMs: photoLoadMs,
        hashes: [m.dhash, m.dhashMirror, m.bhash, m.bhashMirror],
        cropHashes: [m.crop.dhash, m.crop.dhashMirror, m.crop.bhash, m.crop.bhashMirror],
      }
    },
  }
}
