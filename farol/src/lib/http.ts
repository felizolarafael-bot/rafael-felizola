const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

export async function getText(url: string, timeoutMs = 9000): Promise<string> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: "application/json, application/xml, text/xml, */*",
      "User-Agent": UA,
    },
  })
  if (!response.ok) {
    throw new Error(`Fonte respondeu ${response.status}`)
  }
  return response.text()
}

export async function getJson<T>(url: string, timeoutMs = 9000): Promise<T> {
  const text = await getText(url, timeoutMs)
  return JSON.parse(text) as T
}
