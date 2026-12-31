import { listingFeatures, predictListing, type ListingInput } from './longstay'
import { analyzeImage } from './vision'
import { photoLoadMs, predictPhotoClean } from './photoModel'
import { handcraftedFeatures } from './handcrafted'
import { readRaster } from './pixels'

/** Self-check hook, only installed with ?parity=1, used to compare browser and Python outputs. */
export function installParityHook() {
  ;(window as unknown as Record<string, unknown>).__furpledge = {
    listing: (r: ListingInput) => ({ features: listingFeatures(r), ...predictListing(r) }),
    bench: (r: ListingInput, n: number) => {
      const t = performance.now()
      for (let i = 0; i < n; i++) predictListing(r)
      return (performance.now() - t) / n
    },
    clean: async (src: string) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const raster = readRaster(img)
      const feats = handcraftedFeatures(raster)
      const p = predictPhotoClean(raster)
      return { names: feats.names, features: feats.values, out: p.raw, ms: p.ms, percentile: p.percentile }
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
