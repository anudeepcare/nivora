/** Optional server-configured fallback; never switch providers or transmit additional user data. */
export async function aiProviderRequest(
  fetcher: typeof fetch,
  key: string,
  model: string,
  body: Record<string, unknown>,
  fallback?: string,
  timeoutMs?: number,
  signal?: AbortSignal,
) {
  const models = [model, ...(fallback && fallback !== model ? [fallback] : [])];
  let response: Response | undefined;
  for (let i = 0; i < models.length; i++) {
    response = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.any([
        AbortSignal.timeout(timeoutMs ?? (i === 0 ? 35000 : 15000)),
        ...(signal ? [signal] : []),
      ]),
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        ...economyBody(body, models[i]),
        model: models[i],
      }),
    });
    if (
      response.ok ||
      ![502, 503, 504].includes(response.status) ||
      i === models.length - 1
    )
      return { response, model: models[i] };
  }
  return { response: response!, model };
}

// Keep every observation, including conflicting facts. Send field names once.
export function economyBody(body: Record<string, unknown>, model: string) {
  if (model !== "gpt-5.4-mini" || typeof body.input !== "string") return body;
  const input = JSON.parse(body.input);
  const rows = input.observations;
  const format = (body.text as { format?: { name?: string } })?.format?.name;
  const limit =
    format === "auryn_question"
      ? 1000
      : format === "auryn_evidence_review"
        ? 500
        : input.format === "snapshot"
          ? 1300
          : 2200;
  const result = {
    ...body,
    reasoning: { effort: "none" },
    max_output_tokens: Math.min(limit, Number(body.max_output_tokens ?? limit)),
  };
  if (!Array.isArray(rows) || rows.length < 2) return result;
  const columns = [
    "id",
    "label",
    "value",
    "unit",
    "period",
    "filed",
    "passage",
  ].filter((k) => rows.some((row) => Object.hasOwn(row, k)));
  if (rows.some((row) => Object.keys(row).some((k) => !columns.includes(k))))
    return result;
  const compact = JSON.stringify({
    ...input,
    observations: {
      columns,
      rows: rows.map((row) => columns.map((k) => row[k] ?? null)),
    },
  });
  return compact.length < body.input.length
    ? { ...result, input: compact }
    : result;
}
