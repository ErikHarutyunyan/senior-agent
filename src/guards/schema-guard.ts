import { z } from "zod";
import {
  StructuredAgentResponseSchema,
  StructuredAgentResponse,
} from "../core/types";

export function validateStructuredOutput(raw: string): {
  parsed: StructuredAgentResponse | null;
  errors: string[];
} {
  const errors: string[] = [];
  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(raw);
  } catch (e) {
    errors.push("Invalid JSON output.");
    return { parsed: null, errors };
  }

  const result = StructuredAgentResponseSchema.safeParse(parsedJson);
  if (!result.success) {
    errors.push(
      ...result.error.errors.map(
        (err) => `${err.path.join(".")}: ${err.message}`,
      ),
    );
    return { parsed: null, errors };
  }

  return { parsed: result.data, errors };
}
