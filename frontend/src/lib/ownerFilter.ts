export function ownerFromParams(params: URLSearchParams): number | undefined {
  const raw = params.get('owner') ?? ''
  const id = Number(raw)
  return /^\d+$/.test(raw) && Number.isSafeInteger(id) ? id : undefined
}
