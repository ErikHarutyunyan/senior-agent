export async function searchWeb(query: string): Promise<string> {
  return `Search result placeholder for: ${query}`;
}

export async function summarize(text: string): Promise<string> {
  return `Summary placeholder: ${text.slice(0, 120)}...`;
}
