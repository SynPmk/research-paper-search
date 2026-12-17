import { generateResearchBrief } from "../src/assistant.js";
import { allowRequest } from "../src/rate-limit.js";

export async function handleAssistant(request, response, options) {
  response.setHeader("Cache-Control", "no-store");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Only POST requests are supported." });
    return;
  }

  const clientIp = request.ip ?? request.socket?.remoteAddress ?? "unknown";
  if (!allowRequest(clientIp)) {
    response.setHeader("Retry-After", "60");
    response.status(429).json({ error: "Too many AI requests. Please wait a minute and try again." });
    return;
  }

  const result = await generateResearchBrief(request.body, options);
  response.status(result.status).json(result.payload);
}

export default handleAssistant;
