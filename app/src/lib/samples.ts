// Demo samples: CC0 pet photos (see public/samples/CREDITS.md) and degraded copies of them.
// No PetFinder starter-data photos are bundled.

export interface DemoSample {
  id: string
  label: string
  hint: string
  make: () => string
}

const url = (f: string) => () => new URL(`./samples/${f}`, document.baseURI).href

export const DEMO_SAMPLES: DemoSample[] = [
  { id: 'good-cat', label: 'Sharp cat portrait', hint: 'Good photo', make: url('cat.jpg') },
  { id: 'good-dog', label: 'Bright dog portrait', hint: 'Good photo', make: url('dog.jpg') },
  { id: 'blurry', label: 'Blurry cat', hint: 'Low quality', make: url('blurry.jpg') },
  { id: 'dark', label: 'Underexposed dog', hint: 'Low quality', make: url('dark.jpg') },
  { id: 'tiny', label: 'Tiny 150px thumbnail', hint: 'Low resolution', make: url('tiny.jpg') },
]
