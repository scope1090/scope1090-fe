export interface SourceCredit {
  name: string
  href: string
  license?: { name: string; href: string }
}

const adsbFi: SourceCredit = { name: 'adsb.fi', href: 'https://adsb.fi' }
const adsbLol: SourceCredit = {
  name: 'adsb.lol',
  href: 'https://adsb.lol',
  license: { name: 'ODbL 1.0', href: 'https://opendatacommons.org/licenses/odbl/1-0/' },
}

const credits: Record<string, SourceCredit> = {
  adsb_fi: adsbFi,
  adsb_lol: adsbLol,
  replay: adsbLol,
}

export function sourceCredits(sources: Iterable<string | undefined>) {
  const found = new Set<SourceCredit>()
  for (const source of sources) {
    const credit = source && Object.hasOwn(credits, source) ? credits[source] : undefined
    if (credit) found.add(credit)
  }
  return [adsbFi, adsbLol].filter((credit) => found.has(credit))
}
